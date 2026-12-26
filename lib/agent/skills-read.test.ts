import { describe, expect, it } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { readShelf, readSkillInUse, readSkills, readSkillVersion } from "./skills-read";
import type { ServerSupabase } from "./tools/context";

/**
 * The admin still reads a school skill whose line of School rules is taken
 * out (migration 20261224110000), so that she can stop it; Rahat follows it
 * for nobody, her included. What each person may read is the database's rule,
 * proven in supabase/rls.integration.test.ts.
 */

const SCHOOL = "school-1";
const BOSE = "user-bose";
const row = (id: string, name: string, removedAt: string | null) => ({
  id,
  name,
  scope: "school",
  side: "staff",
  status: "active",
  origin: "plan",
  current_version: 1,
  proposed_by: null,
  rulebook_id: `rule-of-${id}`,
  school_rulebook: { removed_at: removedAt },
});
const CASH = row("cash", "Cash counting", "2026-11-05T04:00:00Z");
const BUS = row("bus", "Late bus", null);
const version = (skillId: string) => ({ id: `${skillId}-v1`, skill_id: skillId, n: 1, steps: "Tell the parents" });

describe("a school skill whose line in School rules is taken out", () => {
  it("is still found by the admin, marked, and is left out of the skills Rahat can follow", async () => {
    const db = () =>
      createMockSupabase({
        user: { id: BOSE },
        responses: { "rahat_skills.select": { data: [CASH, BUS] }, "rahat_skill_versions.select": { data: [version("cash"), version("bus")] } },
      }) as unknown as ServerSupabase;
    expect((await readSkills(db(), SCHOOL, BOSE)).map((s) => [s.name, s.ruleOut])).toEqual([
      ["Cash counting", true],
      ["Late bus", false],
    ]);
    expect((await readShelf(db(), SCHOOL, BOSE)).map((s) => s.name)).toEqual(["Late bus"]);
  });

  it("is not followed for the admin by a scheduled task or by a chat that used it before", async () => {
    const one = (skill: typeof CASH) =>
      createMockSupabase({
        user: { id: BOSE },
        responses: { "rahat_skills.select": { data: skill }, "rahat_skill_versions.select": { data: version(skill.id) } },
      }) as unknown as ServerSupabase;
    expect(await readSkillInUse(one(CASH), SCHOOL, "cash")).toBeNull();
    expect(await readSkillVersion(one(CASH), SCHOOL, "cash-v1")).toBeNull();
    expect(await readSkillInUse(one(BUS), SCHOOL, "bus")).toMatchObject({ skillId: "bus", name: "Late bus" });
    expect(await readSkillVersion(one(BUS), SCHOOL, "bus-v1")).toMatchObject({ skillId: "bus", name: "Late bus" });
  });
});
