import { describe, expect, it } from "vitest";
import type { ServerSupabase } from "@/lib/agent/tools/context";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { readSkillsPage } from "./read";

/**
 * The reads behind "Your skills", against a mocked client: what is asked
 * for, and what comes back. What each person may read is the database's
 * rule (rahat_skills_read, rahat_runs_own), proven in
 * supabase/rls.integration.test.ts.
 */

const SKILL = {
  id: "skill-1",
  name: "Friday absences",
  scope: "personal",
  status: "active",
  current_version: 2,
  created_at: "2026-10-21T04:00:00Z",
  proposed_by: null,
  decided_at: null,
  decided_by: null,
  rulebook_id: null,
};
const SCHOOL_SKILL = { ...SKILL, id: "skill-2", name: "PTM slips", scope: "school", current_version: 1, proposed_by: "user-sharma", decided_at: "2026-10-22T04:00:00Z", decided_by: "user-bose" };

describe("the reads behind Your skills", () => {
  it("reads the skills in use or waiting, their versions, the person's own runs of them and who proposed or approved them", async () => {
    const db = createMockSupabase({
      user: { id: "user-sharma" },
      responses: {
        "rahat_skills.select": { data: [SKILL, SCHOOL_SKILL] },
        "rahat_skill_versions.select": {
          data: [
            { id: "v1", skill_id: "skill-1", n: 1, steps: "One", written_at: "2026-10-21T04:00:00Z" },
            { id: "v2", skill_id: "skill-1", n: 2, steps: "One\nTwo", written_at: "2026-10-30T04:00:00Z" },
            { id: "v3", skill_id: "skill-2", n: 1, steps: "Slips", written_at: "2026-10-21T04:00:00Z" },
          ],
        },
        "rahat_runs.select": { data: [{ skill_version_id: "v2", started_at: "2026-11-06T08:00:00Z" }] },
        "staff.select": { data: [{ user_id: "user-bose", full_name: "Ms Anita Bose" }, { user_id: "user-sharma", full_name: "Mrs Sunita Sharma" }] },
        "rahat_scheduled_tasks.select": { data: [{ skill_id: "skill-1", title: "Friday absences", weekdays: [5], on_date: null, at_time: "15:00:00" }] },
      },
    });
    const page = await readSkillsPage(db as unknown as ServerSupabase, "school-1", "user-sharma");
    expect(page.skills.map((s) => [s.name, s.scope, s.currentVersion])).toEqual([
      ["Friday absences", "personal", 2],
      ["PTM slips", "school", 1],
    ]);
    expect(page.versions.map((v) => v.id)).toEqual(["v1", "v2", "v3"]);
    expect(page.uses).toEqual([{ versionId: "v2", startedAt: "2026-11-06T08:00:00Z" }]);
    expect(page.names.get("user-bose")).toBe("Ms Anita Bose");
    expect(page.schedules).toEqual([{ skillId: "skill-1", title: "Friday absences", weekdays: [5], onDate: null, at: "15:00" }]);
    // The person's own running tasks only, that follow these skills.
    const tasks = db.callsFor("rahat_scheduled_tasks");
    expect(tasks).toContainEqual(expect.objectContaining({ method: "eq", args: ["user_id", "user-sharma"] }));
    expect(tasks).toContainEqual(expect.objectContaining({ method: "is", args: ["stopped_at", null] }));
    expect(tasks).toContainEqual(expect.objectContaining({ method: "in", args: ["skill_id", ["skill-1", "skill-2"]] }));
    // The person's own runs only, of these versions.
    const runs = db.callsFor("rahat_runs");
    expect(runs).toContainEqual(expect.objectContaining({ method: "eq", args: ["user_id", "user-sharma"] }));
    expect(runs).toContainEqual(expect.objectContaining({ method: "in", args: ["skill_version_id", ["v1", "v2", "v3"]] }));
    // Only the runs that did the skill's job, not those that only changed or read it (#599).
    expect(runs).toContainEqual(expect.objectContaining({ method: "eq", args: ["followed_skill", true] }));
    expect(db.callsFor("rahat_skills")).toContainEqual(expect.objectContaining({ method: "in", args: ["status", ["active", "waiting"]] }));
  });

  it("knows a school skill that came from a line in School rules from one the admin approved", async () => {
    const cash = { ...SCHOOL_SKILL, id: "skill-3", name: "Cash counting", proposed_by: null, decided_by: null, rulebook_id: "rule-1" };
    const db = createMockSupabase({ user: { id: "user-das" }, responses: { "rahat_skills.select": { data: [SCHOOL_SKILL, cash] } } });
    const page = await readSkillsPage(db as unknown as ServerSupabase, "school-1", "user-das");
    expect(page.skills.map((s) => [s.name, s.fromRules ?? false])).toEqual([
      ["PTM slips", false],
      ["Cash counting", true],
    ]);
    expect(String(db.callsFor("rahat_skills").find((c) => c.method === "select")?.args[0])).toContain("rulebook_id");
  });

  it("knows, for the admin, a skill whose line in School rules is taken out from one whose line is in use", async () => {
    const cash = { ...SCHOOL_SKILL, id: "skill-3", name: "Cash counting", proposed_by: null, decided_by: null, rulebook_id: "rule-1", school_rulebook: { removed_at: "2026-11-05T04:00:00Z" } };
    const bus = { ...cash, id: "skill-4", name: "Late bus", rulebook_id: "rule-2", school_rulebook: { removed_at: null } };
    const db = createMockSupabase({ user: { id: "user-bose" }, responses: { "rahat_skills.select": { data: [SCHOOL_SKILL, cash, bus] } } });
    const page = await readSkillsPage(db as unknown as ServerSupabase, "school-1", "user-bose");
    expect(page.skills.map((s) => [s.name, s.ruleOut ?? false])).toEqual([
      ["PTM slips", false],
      ["Cash counting", true],
      ["Late bus", false],
    ]);
    expect(String(db.callsFor("rahat_skills").find((c) => c.method === "select")?.args[0])).toContain("school_rulebook(removed_at)");
  });

  it("reads nothing more when the person has no skills", async () => {
    const db = createMockSupabase({ user: { id: "user-sharma" }, responses: { "rahat_skills.select": { data: [] } } });
    expect(await readSkillsPage(db as unknown as ServerSupabase, "school-1", "user-sharma")).toEqual({ skills: [], versions: [], uses: [], names: new Map(), schedules: [] });
    expect(db.callsFor("rahat_skill_versions")).toHaveLength(0);
  });

  it("stops on a failed read rather than show no skills", async () => {
    const db = createMockSupabase({ user: { id: "user-sharma" }, responses: { "rahat_skills.select": { error: { message: "boom" } } } });
    await expect(readSkillsPage(db as unknown as ServerSupabase, "school-1", "user-sharma")).rejects.toThrow();
  });
});
