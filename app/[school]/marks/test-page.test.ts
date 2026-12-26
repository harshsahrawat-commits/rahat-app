import { describe, expect, it } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readTestPage } from "./read";

/**
 * A published test's sheet, read by someone who does not keep its marks: the
 * words for a child with no mark (Harsh, 22 December 2026, audit F-268, pick b:
 * a blank reads "No mark yet", never 0). Only the database can tell a child
 * left blank from one whose marks the reader may not see, so the sheet asks it
 * (blank_marks_i_see), as the Section's results and the child's page do.
 */

function actorWith(responses: MockResponses) {
  const supabase = createMockSupabase({ user: { id: "u1" }, responses });
  const actor = {
    supabase: supabase as unknown as StaffActor["supabase"],
    schoolId: "s1",
    slug: "dev-school",
    staffId: "sharma",
    role: "teacher",
    fullName: "Mrs Sharma",
    codes: [],
  } as unknown as StaffActor;
  return { actor, supabase };
}

const unitTest7 = {
  id: "t7",
  name: "Unit test 7",
  conducted_on: "2026-12-10",
  max_marks: 25,
  marks_due_on: null,
  term_id: null,
  component: null,
  published_at: "2026-12-12T06:00:00Z",
  shared_with_parents_at: null,
  teaching_group_id: "maths-4ab",
  archived_at: null,
};

describe("A published test's sheet, read by Mrs Sharma (teacher; Class teacher of 4-A), who does not keep 4-A and 4-B Mathematics", () => {
  it("names Diya of 4-A as left blank on Unit test 7, as the database does, and not Kabir of 4-B, whose mark she may not read", async () => {
    const { actor, supabase } = actorWith({
      "assessments.select": { data: unitTest7 },
      "teaching_groups.select": { data: [{ id: "maths-4ab", name: null, kind: "subject", subject_id: "maths", session_id: "session-1", closed_on: null }] },
      "subjects.select": { data: [{ id: "maths", name: "Mathematics" }] },
      "rpc.groups_i_may_mark_among": { data: [] },
      "subject_enrollments.select": {
        data: ["aarav", "diya", "kabir"].map((student_id) => ({ student_id, valid_from: "2026-04-01", valid_to: null })),
      },
      // What she may read: Aarav's mark. Diya was left blank; Kabir's mark is out of her reach.
      "marks.select": { data: [{ student_id: "aarav", status: "submitted", obtained_marks: 18, notes: null }] },
      "students.select": {
        data: [
          { id: "aarav", full_name: "Aarav Test" },
          { id: "diya", full_name: "Diya Test" },
          { id: "kabir", full_name: "Kabir Test" },
        ],
      },
      "rpc.blank_marks_i_see": { data: [{ test_id: "t7", student_id: "diya" }] },
      "rpc.test_average": { data: [{ entered: 1, class_average: null }] },
    });

    const page = await readTestPage(actor, "t7");

    expect(page?.rows.map((r) => [r.name, r.mark.kind, r.blank])).toEqual([
      ["Aarav Test", "marks", false],
      ["Diya Test", "none", true],
      ["Kabir Test", "none", false],
    ]);
    expect(supabase.callsFor("rpc.blank_marks_i_see")[0].args).toEqual([{ p_students: ["aarav", "diya", "kabir"] }]);
  });

  it("asks the database nothing about blanks for a test not yet published: no child has been left blank on it", async () => {
    const { actor, supabase } = actorWith({
      "assessments.select": { data: { ...unitTest7, published_at: null } },
      "teaching_groups.select": { data: [{ id: "maths-4ab", name: null, kind: "subject", subject_id: "maths", session_id: "session-1", closed_on: null }] },
      "rpc.groups_i_may_mark_among": { data: [] },
      "subject_enrollments.select": { data: [{ student_id: "diya", valid_from: "2026-04-01", valid_to: null }] },
      "marks.select": { data: [] },
      "students.select": { data: [{ id: "diya", full_name: "Diya Test" }] },
    });

    const page = await readTestPage(actor, "t7");

    expect(page?.rows.map((r) => [r.name, r.blank])).toEqual([["Diya Test", false]]);
    expect(supabase.callsFor("rpc.blank_marks_i_see")).toEqual([]);
  });
});
