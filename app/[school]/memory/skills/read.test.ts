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
        "rahat_runs.select": {
          data: [
            { id: "run-1", skill_version_id: "v2", started_at: "2026-11-06T08:00:00Z" },
            // "Change my Friday absences skill so...": it named the skill, so
            // its run carries the version, but it proposed new steps (#599).
            { id: "run-2", skill_version_id: "v2", started_at: "2026-11-06T09:00:00Z" },
          ],
        },
        "rahat_steps.select": { data: [{ run_id: "run-2" }] },
        "staff.select": { data: [{ user_id: "user-bose", full_name: "Ms Anita Bose" }, { user_id: "user-sharma", full_name: "Mrs Sunita Sharma" }] },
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
    // The person's own runs only, of these versions.
    const runs = db.callsFor("rahat_runs");
    expect(runs).toContainEqual(expect.objectContaining({ method: "eq", args: ["user_id", "user-sharma"] }));
    expect(runs).toContainEqual(expect.objectContaining({ method: "in", args: ["skill_version_id", ["v1", "v2", "v3"]] }));
    // A run that only talked about a skill is found by its tools, not run by run.
    const steps = db.callsFor("rahat_steps");
    expect(steps).toContainEqual(
      expect.objectContaining({ method: "in", args: ["tool", ["my_skills", "skill_versions", "change_skill", "use_skill_version", "stop_skill", "answer_school_skill"]] }),
    );
    expect(db.callsFor("rahat_skills")).toContainEqual(expect.objectContaining({ method: "in", args: ["status", ["active", "waiting"]] }));
  });

  it("reads nothing more when the person has no skills", async () => {
    const db = createMockSupabase({ user: { id: "user-sharma" }, responses: { "rahat_skills.select": { data: [] } } });
    expect(await readSkillsPage(db as unknown as ServerSupabase, "school-1", "user-sharma")).toEqual({ skills: [], versions: [], uses: [], names: new Map() });
    expect(db.callsFor("rahat_skill_versions")).toHaveLength(0);
    expect(db.callsFor("rahat_steps")).toHaveLength(0);
  });

  it("stops on a failed read rather than show no skills", async () => {
    const db = createMockSupabase({ user: { id: "user-sharma" }, responses: { "rahat_skills.select": { error: { message: "boom" } } } });
    await expect(readSkillsPage(db as unknown as ServerSupabase, "school-1", "user-sharma")).rejects.toThrow();
  });
});
