/**
 * The server's half of keeping a skill (./skills.ts holds the card's pure
 * half): carrying out the version the person approved, and undoing it.
 *
 * A skill has no screen of its own that creates one: skills are born from
 * Rahat, on request or from the habits engine's offer. So, as migration
 * 20261104120000 sets out, Rahat's server writes the skill and its first
 * version with the service role, which may only insert and remove skills,
 * after re-reading who approved the card from their own sign-in: the card is
 * read under that sign-in, so only the person's own waiting card at the
 * school is found, and the skill takes the card's school, person and side,
 * never anything the model wrote. The admin's own card for a school's skill
 * is the admin's approval; anyone else's waits for the admin.
 *
 * Undo removes the skill, unless it was changed since (a new version, the
 * admin's answer, or stopped), when it is left as it is.
 *
 * Changing a skill (new steps, going back, stopping it, the admin's answer)
 * is the person's own tap, carried out under their sign-in through the skill
 * functions of that migration, which decide whose skill it is. A card on a
 * skill that moved on since it was proposed is refused with nothing done.
 *
 * The writes are handed in, so the tests run without a database.
 */

import type { createAdminClient } from "@/lib/supabase/admin";
import { readData } from "@/lib/supabase/read-guard";
import { keptSteps, skillName } from "../skills";
import type { ServerSupabase } from "../tools/context";
import type { ChangeRuntime } from "./carry-out";
import { AnswerSkill, ChangeSkill, KeepSkill, keepSkillSummary, skillChangeSummary, StopSkill, UseVersion } from "./skills";

/** The skill to write: whose, at which school, and its first version's steps. */
export type NewSkill = {
  schoolId: string;
  userId: string;
  scope: "personal" | "school";
  name: string;
  steps: string;
  /** In use at once (the person's own, or the admin's own for the school), or waiting for the admin. */
  status: "active" | "waiting";
  origin: "asked" | "pattern";
};

export type SkillWrites = {
  /** Who is approving, re-read from their own sign-in; null when nobody is signed in. */
  user(db: ServerSupabase): Promise<string | null>;
  /** The card being carried out, read under the person's own sign-in: its school and side. */
  card(db: ServerSupabase, cardId: string): Promise<{ schoolId: string; userId: string; side: string } | null>;
  isAdmin(db: ServerSupabase, schoolId: string): Promise<boolean>;
  /** Writes the skill and its version 1; "taken" when one in use already has that name. */
  keep(skill: NewSkill): Promise<{ ok: true; skillId: string; versionId: string } | { ok: false; reason: "taken" | "error" }>;
  /** The skill as it is now, or null when it is gone. */
  read(skillId: string): Promise<{ status: string; currentVersion: number } | null>;
  remove(skillId: string): Promise<void>;
};

/** The unique violation Postgres raises, as PostgREST passes it on. */
const UNIQUE = "23505";

type Admin = ReturnType<typeof createAdminClient>;

/**
 * The real writes. The service role's client is made on first use, by a
 * dynamic import, so this file loads where server-only modules cannot (the
 * card's pure half shares the list of runtimes' names with the browser's
 * tests).
 */
export function realSkillWrites(): SkillWrites {
  let made: Promise<Admin> | null = null;
  const service = () => (made ??= import("@/lib/supabase/admin").then((m) => m.createAdminClient()));
  return {
    async user(db) {
      const {
        data: { user },
      } = await db.auth.getUser();
      return user?.id ?? null;
    },
    async card(db, cardId) {
      const row = readData(await db.from("rahat_cards").select("school_id, user_id, side").eq("id", cardId).maybeSingle());
      return row ? { schoolId: row.school_id, userId: row.user_id, side: row.side } : null;
    },
    async isAdmin(db, schoolId) {
      return readData(await db.rpc("is_admin", { s: schoolId })) === true;
    },
    async keep(skill) {
      const admin = await service();
      const now = new Date().toISOString();
      const made = await admin
        .from("rahat_skills")
        .insert({
          school_id: skill.schoolId,
          scope: skill.scope,
          owner_user_id: skill.scope === "personal" ? skill.userId : null,
          side: "staff",
          proposed_by: skill.userId,
          name: skill.name,
          origin: skill.origin,
          status: skill.status,
          current_version: 1,
          // The admin's own Approve on a school's skill is the admin's answer.
          ...(skill.scope === "school" && skill.status === "active" ? { decided_at: now, decided_by: skill.userId } : {}),
        })
        .select("id")
        .single();
      if (made.error?.code === UNIQUE) return { ok: false, reason: "taken" };
      if (made.error || !made.data) return { ok: false, reason: "error" };
      const version = await admin
        .from("rahat_skill_versions")
        .insert({ school_id: skill.schoolId, skill_id: made.data.id, n: 1, steps: skill.steps, written_by: skill.userId })
        .select("id")
        .single();
      if (version.error || !version.data) {
        // A skill with no steps is no skill: take it out again.
        await admin.from("rahat_skills").delete().eq("id", made.data.id);
        return { ok: false, reason: "error" };
      }
      return { ok: true, skillId: made.data.id, versionId: version.data.id };
    },
    async read(skillId) {
      const admin = await service();
      const row = readData(await admin.from("rahat_skills").select("status, current_version").eq("id", skillId).maybeSingle());
      return row ? { status: row.status, currentVersion: row.current_version } : null;
    },
    async remove(skillId) {
      const admin = await service();
      const done = await admin.from("rahat_skills").delete().eq("id", skillId);
      if (done.error) throw new Error(`remove skill: ${done.error.message}`);
    },
  };
}

const str = (v: unknown) => (typeof v === "string" ? v : null);

export const SKILL_WORDS = {
  notValid: "The name or the steps were not right.",
  gone: "That card is no longer yours to approve.",
  taken: (name: string) => `You already have a skill called "${name}". Give this one another name in Edit.`,
  takenSchool: (name: string) => `The school already has a skill called "${name}". Give this one another name in Edit.`,
  error: "Rahat could not keep the skill. Try again.",
  lost: "Rahat can't find the skill it kept.",
} as const;

export function keepSkillRuntime(writes: SkillWrites = realSkillWrites()): ChangeRuntime {
  return {
    async carryOut(final, ctx) {
      const parsed = KeepSkill.safeParse(final);
      const steps = parsed.success ? keptSteps(parsed.data.steps) : null;
      if (!parsed.success || steps === null) return { ok: false, reason: "not_valid", words: SKILL_WORDS.notValid };
      const name = skillName(parsed.data.name);
      const { scope } = parsed.data;
      const [userId, card] = await Promise.all([writes.user(ctx.db), writes.card(ctx.db, ctx.cardId)]);
      // Only the person's own staff card is carried out, in its own school.
      if (!userId || !card || card.userId !== userId || card.side !== "staff") return { ok: false, reason: "not_yours", words: SKILL_WORDS.gone };
      const admin = scope === "school" ? await writes.isAdmin(ctx.db, card.schoolId) : false;
      const status = scope === "personal" || admin ? "active" : "waiting";
      // Kept from the habits engine's offer, or because the person asked.
      const origin = parsed.data.offer ? "pattern" : "asked";
      const kept = await writes.keep({ schoolId: card.schoolId, userId, scope, name, steps, status, origin });
      if (!kept.ok) {
        if (kept.reason === "taken") return { ok: false, reason: "name_taken", words: scope === "personal" ? SKILL_WORDS.taken(name) : SKILL_WORDS.takenSchool(name) };
        return { ok: false, reason: "refused", words: SKILL_WORDS.error };
      }
      return {
        ok: true,
        summary: keepSkillSummary({ name, scope }, status === "waiting"),
        before: null,
        after: { skillId: kept.skillId, versionId: kept.versionId, name, scope, status },
        undoWith: { remove: kept.skillId },
      };
    },

    async undo(change) {
      const skillId = str(change.undoWith?.remove);
      if (!skillId || !change.after) return { ok: false, words: SKILL_WORDS.lost };
      const now = await writes.read(skillId);
      // Gone already, edited, answered by the admin or stopped: left as it is.
      if (!now || now.currentVersion !== 1 || now.status !== str(change.after.status)) return { ok: true, outcome: "changed_since" };
      await writes.remove(skillId);
      return { ok: true, outcome: "undone" };
    },
  };
}

// ─── Changing a skill, under the person's own sign-in ───────────────────────

/** The person's own taps on a skill, through migration 20261104120000's functions. */
export type SkillTaps = {
  /** The skill as the person's own read finds it now, or null when they cannot see it. */
  current(db: ServerSupabase, skillId: string): Promise<{ status: string; currentVersion: number } | null>;
  /** Writes a new version and uses it; answers its number. */
  newVersion(db: ServerSupabase, skillId: string, steps: string): Promise<Tapped<number>>;
  goBack(db: ServerSupabase, skillId: string, n: number): Promise<Tapped<null>>;
  stop(db: ServerSupabase, skillId: string): Promise<Tapped<null>>;
  answer(db: ServerSupabase, skillId: string, approve: boolean): Promise<Tapped<null>>;
};

/** A tap's answer: done, or the database's refusal by its hint. */
export type Tapped<T> = { ok: true; value: T } | { ok: false; hint: string | null };

const tapped = <T>(r: { error: { hint?: string | null } | null }, value: T): Tapped<T> => (r.error ? { ok: false, hint: r.error.hint ?? null } : { ok: true, value });

export const REAL_SKILL_TAPS: SkillTaps = {
  async current(db, skillId) {
    const row = readData(await db.from("rahat_skills").select("status, current_version").eq("id", skillId).maybeSingle());
    return row ? { status: row.status, currentVersion: row.current_version } : null;
  },
  async newVersion(db, skillId, steps) {
    const r = await db.rpc("rahat_skill_new_version", { p_skill: skillId, p_steps: steps });
    return tapped(r, r.data ?? 0);
  },
  async goBack(db, skillId, n) {
    return tapped(await db.rpc("rahat_skill_use_version", { p_skill: skillId, p_n: n }), null);
  },
  async stop(db, skillId) {
    return tapped(await db.rpc("rahat_stop_skill", { p_skill: skillId }), null);
  },
  async answer(db, skillId, approve) {
    return tapped(await db.rpc("rahat_decide_school_skill", { p_skill: skillId, p_approve: approve }), null);
  },
};

export const SKILL_TAP_WORDS = {
  notValid: "That card is not one Rahat can carry out.",
  changed: "The skill changed since Rahat proposed this, so nothing was done. Ask again.",
  notYours: "This skill is not yours to change.",
  notAdmin: "Only the school's admin changes the school's skills.",
  stopped: "This skill was stopped or declined, so it can't be changed.",
  noVersion: "This skill has no such version.",
  error: "Rahat could not change the skill. Try again.",
  cannotUndo: "This can't be undone.",
} as const;

export function refusedTap(hint: string | null): { ok: false; reason: string; words: string } {
  if (hint === "rahat_not_yours") return { ok: false, reason: "not_yours", words: SKILL_TAP_WORDS.notYours };
  if (hint === "rahat_not_admin") return { ok: false, reason: "not_admin", words: SKILL_TAP_WORDS.notAdmin };
  if (hint === "rahat_skill_state") return { ok: false, reason: "skill_state", words: SKILL_TAP_WORDS.stopped };
  if (hint === "rahat_skill_version") return { ok: false, reason: "no_version", words: SKILL_TAP_WORDS.noVersion };
  return { ok: false, reason: "refused", words: SKILL_TAP_WORDS.error };
}

const num = (v: unknown) => (typeof v === "number" && Number.isInteger(v) ? v : null);

/**
 * Undo of a change to the version in use: back to the one before, unless
 * the skill has moved on since (another edit, another go back, stopped).
 */
async function backToVersion(taps: SkillTaps, db: ServerSupabase, change: { after: Record<string, unknown> | null; undoWith: Record<string, unknown> | null }) {
  const skillId = str(change.undoWith?.skillId);
  const back = num(change.undoWith?.useVersion);
  const now = num(change.after?.version);
  if (!skillId || back === null || now === null) return { ok: false as const, words: SKILL_WORDS.lost };
  const current = await taps.current(db, skillId);
  if (!current || (current.status !== "active" && current.status !== "waiting") || current.currentVersion !== now) return { ok: true as const, outcome: "changed_since" as const };
  const done = await taps.goBack(db, skillId, back);
  return done.ok ? { ok: true as const, outcome: "undone" as const } : { ok: false as const, words: refusedTap(done.hint).words };
}

/** A card proposed on a skill that has moved on since is refused, with nothing done. */
async function stillAsProposed(taps: SkillTaps, db: ServerSupabase, skillId: string, fromVersion: number | null) {
  const current = await taps.current(db, skillId);
  if (!current) return { ok: false as const, reason: "not_yours", words: SKILL_TAP_WORDS.notYours };
  if (current.status === "stopped" || current.status === "declined") return { ok: false as const, reason: "skill_state", words: SKILL_TAP_WORDS.stopped };
  if (fromVersion !== null && current.currentVersion !== fromVersion) return { ok: false as const, reason: "changed_since", words: SKILL_TAP_WORDS.changed };
  return { ok: true as const, current };
}

export function changeSkillRuntime(taps: SkillTaps = REAL_SKILL_TAPS): ChangeRuntime {
  return {
    async carryOut(final, ctx) {
      const p = ChangeSkill.safeParse(final);
      const steps = p.success ? keptSteps(p.data.steps) : null;
      if (!p.success || steps === null) return { ok: false, reason: "not_valid", words: SKILL_TAP_WORDS.notValid };
      const still = await stillAsProposed(taps, ctx.db, p.data.skillId, p.data.fromVersion);
      if (!still.ok) return still;
      const made = await taps.newVersion(ctx.db, p.data.skillId, steps);
      if (!made.ok) return refusedTap(made.hint);
      return {
        ok: true,
        summary: skillChangeSummary.changed(p.data.name, made.value),
        before: { version: p.data.fromVersion },
        after: { version: made.value },
        undoWith: { skillId: p.data.skillId, useVersion: p.data.fromVersion },
      };
    },
    undo: (change, ctx) => backToVersion(taps, ctx.db, change),
  };
}

export function goBackRuntime(taps: SkillTaps = REAL_SKILL_TAPS): ChangeRuntime {
  return {
    async carryOut(final, ctx) {
      const p = UseVersion.safeParse(final);
      if (!p.success || p.data.version === p.data.fromVersion) return { ok: false, reason: "not_valid", words: SKILL_TAP_WORDS.notValid };
      const still = await stillAsProposed(taps, ctx.db, p.data.skillId, p.data.fromVersion);
      if (!still.ok) return still;
      const done = await taps.goBack(ctx.db, p.data.skillId, p.data.version);
      if (!done.ok) return refusedTap(done.hint);
      return {
        ok: true,
        summary: skillChangeSummary.wentBack(p.data.name, p.data.version),
        before: { version: p.data.fromVersion },
        after: { version: p.data.version },
        undoWith: { skillId: p.data.skillId, useVersion: p.data.fromVersion },
      };
    },
    undo: (change, ctx) => backToVersion(taps, ctx.db, change),
  };
}

export function stopSkillRuntime(taps: SkillTaps = REAL_SKILL_TAPS): ChangeRuntime {
  return {
    async carryOut(final, ctx) {
      const p = StopSkill.safeParse(final);
      if (!p.success) return { ok: false, reason: "not_valid", words: SKILL_TAP_WORDS.notValid };
      const still = await stillAsProposed(taps, ctx.db, p.data.skillId, null);
      if (!still.ok) return still;
      const done = await taps.stop(ctx.db, p.data.skillId);
      if (!done.ok) return refusedTap(done.hint);
      return { ok: true, summary: skillChangeSummary.stopped(p.data.name), before: { status: still.current.status }, after: { status: "stopped" }, undoWith: {} };
    },
    // A stopped skill stays so (rahat_skills_guard); the card says so before the tap.
    undo: async () => ({ ok: false, words: SKILL_TAP_WORDS.cannotUndo }),
  };
}

export function answerSkillRuntime(taps: SkillTaps = REAL_SKILL_TAPS): ChangeRuntime {
  return {
    async carryOut(final, ctx) {
      const p = AnswerSkill.safeParse(final);
      if (!p.success) return { ok: false, reason: "not_valid", words: SKILL_TAP_WORDS.notValid };
      const still = await stillAsProposed(taps, ctx.db, p.data.skillId, null);
      if (!still.ok) return still;
      if (still.current.status !== "waiting") return { ok: false, reason: "changed_since", words: SKILL_TAP_WORDS.changed };
      const done = await taps.answer(ctx.db, p.data.skillId, p.data.approve);
      if (!done.ok) return refusedTap(done.hint);
      const status = p.data.approve ? "active" : "declined";
      return { ok: true, summary: skillChangeSummary.answered(p.data.name, p.data.approve), before: { status: "waiting" }, after: { status }, undoWith: {} };
    },
    // A declined skill stays so, and an approved one may already be in use across the staff.
    undo: async () => ({ ok: false, words: SKILL_TAP_WORDS.cannotUndo }),
  };
}
