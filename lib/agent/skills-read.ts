/**
 * Reading a member of staff's skills (./skills.ts holds the pure half), under
 * their own sign-in, so the database decides what they find exactly as for
 * their screens (`rahat_skills_read`, migration 20261104120000): their own
 * skills at the school, and the school's once the admin approves them; the
 * admin also finds the school's waiting ones, and whoever proposed one for
 * the school finds it while it waits. The admin alone still finds a skill
 * whose line of School rules is taken out (migration 20261224110000), so that
 * she can stop it; Rahat follows it for nobody, her included, so every read
 * for following one leaves it out (ruleIsOut).
 *
 * The socket reads the shelf (the skills in use) before each question, to
 * match a skill the question names and to hand its version to the run;
 * readSkillVersion gives back the version a chat already uses, and
 * readSkillInUse a skill's version in use now, for a run that starts from a
 * skill rather than from words (a scheduled task's, plan step 16), and
 * readSkillVersions every version, for "Older versions".
 */

import type { createAdminClient } from "@/lib/supabase/admin";
import { readData } from "@/lib/supabase/read-guard";
import type { ServerSupabase } from "./tools/context";
import type { ShelfSkill, SkillScope } from "./skills";

/** A skill as the person's own read finds it, at the version it uses now. */
export type FoundSkill = ShelfSkill & {
  /** In use; waiting for the admin; declined; stopped. */
  status: "active" | "waiting" | "declined" | "stopped";
  /** Kept on request, or offered by the habits engine and accepted. */
  origin: "asked" | "pattern";
  /** The person's own proposal, for a school's skill. */
  proposedByMe: boolean;
  /** Who proposed it, while they have a sign-in. */
  proposedBy: string | null;
  /** It came with a line of School rules that is taken out, so nobody uses it for now; only the admin finds it. */
  ruleOut: boolean;
};

/** One of a skill's versions, as written. */
export type SkillVersion = { n: number; steps: string; writtenAt: string };

const STATUSES = new Set(["active", "waiting", "declined", "stopped"]);

/** Whether a skill came with a line of School rules that is taken out (`school_rulebook(removed_at)`, read beside `rulebook_id`). */
export function ruleIsOut(s: { rulebook_id: string | null; school_rulebook: { removed_at: string | null } | null }): boolean {
  return Boolean(s.rulebook_id) && s.school_rulebook?.removed_at !== null;
}

const byName = (a: { scope: SkillScope; name: string }, b: { scope: SkillScope; name: string }) =>
  (a.scope === b.scope ? 0 : a.scope === "personal" ? -1 : 1) || a.name.localeCompare(b.name, "en-IN");

/** Every staff skill at the school the person's sign-in reads, each at its version in use, the person's own first. */
export async function readSkills(db: ServerSupabase, schoolId: string, userId: string): Promise<FoundSkill[]> {
  const skills =
    readData(
      await db
        .from("rahat_skills")
        .select("id, name, scope, status, origin, current_version, proposed_by, rulebook_id, school_rulebook(removed_at)")
        .eq("school_id", schoolId)
        .eq("side", "staff"),
    ) ?? [];
  if (skills.length === 0) return [];
  const versions =
    readData(
      await db
        .from("rahat_skill_versions")
        .select("id, skill_id, n, steps")
        .in(
          "skill_id",
          skills.map((s) => s.id),
        ),
    ) ?? [];
  const found: FoundSkill[] = [];
  for (const s of skills) {
    const v = versions.find((x) => x.skill_id === s.id && x.n === s.current_version);
    if (!v || !STATUSES.has(s.status) || (s.scope !== "personal" && s.scope !== "school")) continue;
    found.push({
      skillId: s.id,
      versionId: v.id,
      n: v.n,
      name: s.name,
      steps: v.steps,
      scope: s.scope,
      status: s.status as FoundSkill["status"],
      origin: s.origin === "pattern" ? "pattern" : "asked",
      proposedByMe: s.proposed_by === userId,
      proposedBy: s.proposed_by,
      ruleOut: ruleIsOut(s),
    });
  }
  return found.sort(byName);
}

/** The skills the person can use now: their own in use and the school's approved, but for one whose rule is taken out. */
export async function readShelf(db: ServerSupabase, schoolId: string, userId: string): Promise<ShelfSkill[]> {
  return (await readSkills(db, schoolId, userId)).filter((s) => s.status === "active" && !s.ruleOut).map(shelfOnly);
}

function shelfOnly(s: FoundSkill): ShelfSkill {
  return { skillId: s.skillId, versionId: s.versionId, n: s.n, name: s.name, steps: s.steps, scope: s.scope };
}

/** A version the person can still use (its skill in use, its rule not taken out, at this school, on the staff side), or null. */
export async function readSkillVersion(db: ServerSupabase, schoolId: string, versionId: string): Promise<ShelfSkill | null> {
  const v = readData(await db.from("rahat_skill_versions").select("id, skill_id, n, steps").eq("id", versionId).eq("school_id", schoolId).maybeSingle());
  if (!v) return null;
  const s = readData(await db.from("rahat_skills").select("id, name, scope, status, side, rulebook_id, school_rulebook(removed_at)").eq("id", v.skill_id).maybeSingle());
  if (!s || s.status !== "active" || ruleIsOut(s) || s.side !== "staff" || (s.scope !== "personal" && s.scope !== "school")) return null;
  return { skillId: s.id, versionId: v.id, n: v.n, name: s.name, steps: v.steps, scope: s.scope };
}

/** A skill's version in use now, when the person can still use it, or null. */
export async function readSkillInUse(db: ServerSupabase, schoolId: string, skillId: string): Promise<ShelfSkill | null> {
  const s = readData(
    await db.from("rahat_skills").select("id, current_version, status").eq("id", skillId).eq("school_id", schoolId).maybeSingle(),
  );
  if (!s || s.status !== "active") return null;
  const v = readData(await db.from("rahat_skill_versions").select("id").eq("skill_id", skillId).eq("n", s.current_version).maybeSingle());
  return v ? readSkillVersion(db, schoolId, v.id) : null;
}

/**
 * Which of these skills the school still has in use although the person can
 * use none of them now: each came with a line of School rules
 * (`rulebook_id`, migration 20261224110000), and the admin has the line out
 * for now, or has it for other people. Read with the service role, because
 * a member of staff's sign-in cannot tell such a skill from one stopped for
 * good; only ids the caller already holds come back.
 */
export async function readSkillsWaiting(service: ReturnType<typeof createAdminClient>, schoolId: string, skillIds: readonly string[]): Promise<Set<string>> {
  if (skillIds.length === 0) return new Set();
  const rows =
    readData(
      await service.from("rahat_skills").select("id").eq("school_id", schoolId).eq("scope", "school").eq("status", "active").not("rulebook_id", "is", null).in("id", [...skillIds]),
    ) ?? [];
  return new Set(rows.map((r) => r.id));
}

/** Every version of a skill the person reads, the first first. */
export async function readSkillVersions(db: ServerSupabase, schoolId: string, skillId: string): Promise<SkillVersion[]> {
  const rows =
    readData(await db.from("rahat_skill_versions").select("n, steps, written_at").eq("skill_id", skillId).eq("school_id", schoolId).order("n")) ?? [];
  return rows.map((v) => ({ n: v.n, steps: v.steps, writtenAt: v.written_at }));
}
