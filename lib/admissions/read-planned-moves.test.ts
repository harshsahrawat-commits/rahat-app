import { describe, expect, it } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { readAdmitContext } from "./read";

/**
 * What the admit page offers while a move to another Section is planned for a
 * later day (migration 20261222215000): the child's seat and roll number in
 * the Section they are planned to join are spoken for, as on the move form
 * (lib/school/section-move.ts).
 */

describe("the admit page's seats and roll numbers", () => {
  it("counts Rohan, planned to join 6-A with roll number 32, so a new child is offered 33", async () => {
    const supabase = createMockSupabase({
      user: { id: "u" },
      responses: {
        "schools.select": { data: { current_session_id: "s1" }, error: null },
        "academic_sessions.select": { data: [{ id: "s1", name: "2026-27", starts_on: "2026-04-01", archived_at: null }], error: null },
        "sections.select": {
          data: [{ id: "6a", name: "A", capacity: 35, class_level_id: "c6", session_id: "s1", class_levels: { name: "Class 6", short_name: "6" } }],
          error: null,
        },
        "enrollments.select": (chain) =>
          chain.some((c) => c.method === "range" && c.args[0] === 0)
            ? { data: [{ section_id: "6a", roll_no: "31" }], error: null }
            : { data: [], error: null },
        "section_move_plans.select": { data: [{ to_section_id: "6a", roll_no: "32" }], error: null },
      },
    });
    const got = await readAdmitContext({ supabase: supabase as never, schoolId: "school" });
    expect(got.sections.map((s) => ({ label: s.label, children: s.children, nextRoll: s.nextRoll }))).toEqual([{ label: "6-A", children: 2, nextRoll: "33" }]);
    expect(supabase.callsFor("section_move_plans")).toContainEqual(expect.objectContaining({ method: "eq", args: ["status", "waiting"] }));
  });
});
