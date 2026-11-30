// The office's list of families' open notices (docs/leaving-plan.md, Part 1):
// a notice whose child is no longer admitted, such as an admission the office
// ended as entered in error, brings the office nothing to record.

import { describe, expect, it } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { readOpenFamilyNotices } from "./leaving-notice-reads";

const notice = (id: string, studentId: string) => ({
  id,
  student_id: studentId,
  last_day: "2026-12-15",
  reason: "We are moving to Pune.",
  new_school: null,
  told_by_name: "Priya Mehta",
  told_at: "2026-11-10T04:30:00Z",
});

describe("the office's list of families' notices", () => {
  it("Aarav, still admitted, is listed; Meera, whose admission was entered in error, is not", async () => {
    const supabase = createMockSupabase({
      user: { id: "office-1" },
      responses: {
        "child_leaving_notices.select": { data: [notice("n1", "aarav"), notice("n2", "meera")], error: null },
        "student_admissions.select": { data: [{ student_id: "aarav" }], error: null },
        "students.select": { data: [{ id: "aarav", full_name: "Aarav Mehta" }], error: null },
      },
    });
    const list = await readOpenFamilyNotices({ supabase: supabase as never, schoolId: "s1" });
    expect(list.map((n) => n.childName)).toEqual(["Aarav Mehta"]);
    expect(supabase.callsFor("student_admissions")).toContainEqual(expect.objectContaining({ method: "is", args: ["left_on", null] }));
  });

  it("when no child with a notice is still admitted, the list is empty", async () => {
    const supabase = createMockSupabase({
      user: { id: "office-1" },
      responses: {
        "child_leaving_notices.select": { data: [notice("n2", "meera")], error: null },
        "student_admissions.select": { data: [], error: null },
      },
    });
    expect(await readOpenFamilyNotices({ supabase: supabase as never, schoolId: "s1" })).toEqual([]);
  });
});
