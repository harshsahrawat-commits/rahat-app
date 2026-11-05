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
 * The writes are handed in, so the tests run without a database.
 */

import type { createAdminClient } from "@/lib/supabase/admin";
import { readData } from "@/lib/supabase/read-guard";
import { keptSteps, skillName } from "../skills";
import type { ServerSupabase } from "../tools/context";
import type { ChangeRuntime } from "./carry-out";
import { KeepSkill, keepSkillSummary } from "./skills";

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
      const kept = await writes.keep({ schoolId: card.schoolId, userId, scope, name, steps, status, origin: "asked" });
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
