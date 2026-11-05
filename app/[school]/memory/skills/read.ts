/**
 * The reads behind "Your skills" (lib/agent/skills-page.ts shapes them), all
 * under the person's own sign-in, so the database decides what they find
 * (rahat_skills_read, migration 20261104120000): their own skills at the
 * school, the school's once approved, and the school's waiting ones for the
 * admin and for whoever proposed one. "Used 6 times" counts the person's own
 * runs that followed one of the skill's versions (rahat_runs_own), leaving
 * out a run that only talked about a skill: one that read the skills or a
 * skill's versions, or proposed changing, going back on, stopping or
 * answering one (#599). Such a question names the skill, so its run carries
 * the version, but Rahat did not do the skill's job in it.
 */

import { ANSWER_SKILL_TOOL, CHANGE_SKILL_TOOL, STOP_SKILL_TOOL, USE_VERSION_TOOL } from "@/lib/agent/changes/skills";
import type { PageSkill, PageUse, PageVersion } from "@/lib/agent/skills-page";
import type { ServerSupabase } from "@/lib/agent/tools/context";
import { MY_SKILLS_TOOL, SKILL_VERSIONS_TOOL } from "@/lib/agent/tools/skills";
import { readData } from "@/lib/supabase/read-guard";

/** The tools of a run that talked about a skill rather than follow it. */
export const SKILL_TALK_TOOLS = [MY_SKILLS_TOOL, SKILL_VERSIONS_TOOL, CHANGE_SKILL_TOOL, USE_VERSION_TOOL, STOP_SKILL_TOOL, ANSWER_SKILL_TOOL];

export type SkillsPageReads = {
  skills: PageSkill[];
  versions: PageVersion[];
  uses: PageUse[];
  names: Map<string, string>;
};

export async function readSkillsPage(db: ServerSupabase, schoolId: string, userId: string): Promise<SkillsPageReads> {
  const rows =
    readData(
      await db
        .from("rahat_skills")
        .select("id, name, scope, status, current_version, created_at, proposed_by, decided_at, decided_by")
        .eq("school_id", schoolId)
        .eq("side", "staff")
        .in("status", ["active", "waiting"]),
    ) ?? [];
  const skills: PageSkill[] = rows.flatMap((s) =>
    (s.scope === "personal" || s.scope === "school") && (s.status === "active" || s.status === "waiting")
      ? [
          {
            id: s.id,
            name: s.name,
            scope: s.scope,
            status: s.status,
            currentVersion: s.current_version,
            createdAt: s.created_at,
            proposedBy: s.proposed_by,
            decidedAt: s.decided_at,
            decidedBy: s.decided_by,
          },
        ]
      : [],
  );
  if (skills.length === 0) return { skills, versions: [], uses: [], names: new Map() };

  const ids = skills.map((s) => s.id);
  const people = [...new Set(skills.flatMap((s) => [s.proposedBy, s.decidedBy]).filter((p): p is string => p !== null))];
  const [versionRows, staffRes] = await Promise.all([
    db.from("rahat_skill_versions").select("id, skill_id, n, steps, written_at").eq("school_id", schoolId).in("skill_id", ids),
    people.length > 0 ? db.from("staff").select("user_id, full_name").eq("school_id", schoolId).in("user_id", people) : null,
  ]);
  const versions: PageVersion[] = (readData(versionRows) ?? []).map((v) => ({ id: v.id, skillId: v.skill_id, n: v.n, steps: v.steps, writtenAt: v.written_at }));
  const versionIds = versions.map((v) => v.id);
  // The steps are read by tool, not by run, so the read stays short however
  // many runs there are; under the person's sign-in they are their own runs'
  // (rahat_steps_own).
  const [runRes, talkRes] =
    versionIds.length > 0
      ? await Promise.all([
          db.from("rahat_runs").select("id, skill_version_id, started_at").eq("school_id", schoolId).eq("user_id", userId).in("skill_version_id", versionIds),
          db.from("rahat_steps").select("run_id").eq("school_id", schoolId).in("tool", SKILL_TALK_TOOLS),
        ])
      : [null, null];
  const talked = new Set((talkRes ? (readData(talkRes) ?? []) : []).map((t) => t.run_id));
  const useRows = runRes ? (readData(runRes) ?? []) : [];
  const uses: PageUse[] = useRows.flatMap((u) => (u.skill_version_id && !talked.has(u.id) ? [{ versionId: u.skill_version_id, startedAt: u.started_at }] : []));
  const names = new Map((staffRes ? (readData(staffRes) ?? []) : []).flatMap((p) => (p.user_id && p.full_name ? [[p.user_id, p.full_name] as const] : [])));
  return { skills, versions, uses, names };
}
