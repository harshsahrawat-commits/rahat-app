/**
 * The reads behind "Your skills" (lib/agent/skills-page.ts shapes them), all
 * under the person's own sign-in, so the database decides what they find
 * (rahat_skills_read, migration 20261104120000): their own skills at the
 * school, the school's once approved (one that came with a line of School
 * rules only for whoever that line is for, and for the admin alone while it
 * is taken out, migration 20261224110000), and the school's waiting ones for
 * the admin and for whoever proposed one. "Used 6 times" counts the person's
 * own runs that did one of the skill's versions' job (rahat_runs_own,
 * followed_skill): a question that only changed, stopped or read the skill
 * is not a use (issue #599). "On a
 * schedule" lists the person's own running scheduled tasks that follow a
 * skill (rahat_scheduled_tasks_own).
 */

import type { PageSchedule, PageSkill, PageUse, PageVersion } from "@/lib/agent/skills-page";
import { ruleIsOut } from "@/lib/agent/skills-read";
import type { ServerSupabase } from "@/lib/agent/tools/context";
import { readData } from "@/lib/supabase/read-guard";

export type SkillsPageReads = {
  skills: PageSkill[];
  versions: PageVersion[];
  uses: PageUse[];
  names: Map<string, string>;
  schedules: PageSchedule[];
};

export async function readSkillsPage(db: ServerSupabase, schoolId: string, userId: string): Promise<SkillsPageReads> {
  const rows =
    readData(
      await db
        .from("rahat_skills")
        .select("id, name, scope, status, current_version, created_at, proposed_by, decided_at, decided_by, rulebook_id, school_rulebook(removed_at)")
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
            fromRules: s.rulebook_id !== null,
            ruleOut: ruleIsOut(s),
          },
        ]
      : [],
  );
  if (skills.length === 0) return { skills, versions: [], uses: [], names: new Map(), schedules: [] };

  const ids = skills.map((s) => s.id);
  const people = [...new Set(skills.flatMap((s) => [s.proposedBy, s.decidedBy]).filter((p): p is string => p !== null))];
  const [versionRows, staffRes, taskRows] = await Promise.all([
    db.from("rahat_skill_versions").select("id, skill_id, n, steps, written_at").eq("school_id", schoolId).in("skill_id", ids),
    people.length > 0 ? db.from("staff").select("user_id, full_name").eq("school_id", schoolId).in("user_id", people) : null,
    db
      .from("rahat_scheduled_tasks")
      .select("skill_id, title, weekdays, on_date, at_time")
      .eq("school_id", schoolId)
      .eq("user_id", userId)
      .eq("side", "staff")
      .is("stopped_at", null)
      .in("skill_id", ids),
  ]);
  const versions: PageVersion[] = (readData(versionRows) ?? []).map((v) => ({ id: v.id, skillId: v.skill_id, n: v.n, steps: v.steps, writtenAt: v.written_at }));
  const versionIds = versions.map((v) => v.id);
  const useRows =
    versionIds.length > 0
      ? (readData(
          await db
            .from("rahat_runs")
            .select("skill_version_id, started_at")
            .eq("school_id", schoolId)
            .eq("user_id", userId)
            .eq("followed_skill", true)
            .in("skill_version_id", versionIds),
        ) ?? [])
      : [];
  const uses: PageUse[] = useRows.flatMap((u) => (u.skill_version_id ? [{ versionId: u.skill_version_id, startedAt: u.started_at }] : []));
  const names = new Map((staffRes ? (readData(staffRes) ?? []) : []).flatMap((p) => (p.user_id && p.full_name ? [[p.user_id, p.full_name] as const] : [])));
  const schedules: PageSchedule[] = (readData(taskRows) ?? []).flatMap((t) =>
    t.skill_id ? [{ skillId: t.skill_id, title: t.title, weekdays: [...t.weekdays].sort((a, b) => a - b), onDate: t.on_date, at: t.at_time.slice(0, 5) }] : [],
  );
  return { skills, versions, uses, names, schedules };
}
