import { describe, expect, it } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readPublishedForMyClass, readTestsToMark } from "./waiting-reads";

const TODAY = "2026-11-19";

function actorWith(responses: MockResponses) {
  const supabase = createMockSupabase({ user: { id: "u1" }, responses });
  const actor = {
    supabase: supabase as unknown as StaffActor["supabase"],
    schoolId: "s1",
    slug: "dev",
    staffId: "st9",
    role: "teacher",
    fullName: "Meera Iyer",
    codes: [],
  } as unknown as StaffActor;
  return { actor, supabase };
}

// One group, Mathematics for 8-B, as describeGroups reads it.
const GROUP_8B: MockResponses = {
  "teaching_groups.select": { data: [{ id: "g1", name: null, kind: "standard", subject_id: "sub1", session_id: "ses1", closed_on: null }] },
  "teaching_group_sections.select": { data: [{ teaching_group_id: "g1", section_id: "sec1" }] },
  "class_levels.select": { data: [{ id: "cl8", name: "Class 8", short_name: "8", sort_order: 8 }] },
  "subjects.select": { data: [{ id: "sub1", name: "Mathematics" }] },
  "sections.select": { data: [{ id: "sec1", name: "B", class_level_id: "cl8" }] },
};

describe("the tests a teacher still has to mark", () => {
  it("reads nothing more when the person keeps no group's marks", async () => {
    const { actor, supabase } = actorWith({ "rpc.groups_i_mark": { data: [] } });
    expect(await readTestsToMark(actor, TODAY)).toEqual([]);
    expect(supabase.callsFor("assessments")).toHaveLength(0);
  });

  it("counts each held, unpublished test's marks against the group's children on the test's day, and knows a correction", async () => {
    const { actor, supabase } = actorWith({
      ...GROUP_8B,
      "rpc.groups_i_mark": { data: ["g1"] },
      "assessments.select": { data: [{ id: "t1", name: "Unit test 2", conducted_on: "2026-11-12", marks_due_on: null, teaching_group_id: "g1" }] },
      "subject_enrollments.select": {
        data: [
          { teaching_group_id: "g1", student_id: "a", valid_from: "2026-04-01", valid_to: null },
          { teaching_group_id: "g1", student_id: "b", valid_from: "2026-04-01", valid_to: null },
          { teaching_group_id: "g1", student_id: "c", valid_from: "2026-04-01", valid_to: null },
          // Joined after the test: not on its sheet.
          { teaching_group_id: "g1", student_id: "d", valid_from: "2026-11-15", valid_to: null },
        ],
      },
      "marks.select": {
        data: [
          { assessment_id: "t1", student_id: "a", status: "submitted", obtained_marks: 20 },
          { assessment_id: "t1", student_id: "b", status: "absent", obtained_marks: null },
        ],
      },
      "assessment_releases.select": { data: [{ assessment_id: "t1" }] },
    });

    expect(await readTestsToMark(actor, TODAY)).toEqual([
      {
        testId: "t1",
        name: "Unit test 2",
        groupLabel: "Mathematics, 8-B",
        conductedOn: "2026-11-12",
        marksDueOn: null,
        classLevelIds: ["cl8"],
        counts: { marked: 1, absent: 1, missing: 1, total: 3 },
        correcting: true,
      },
    ]);
    const filters = supabase.callsFor("assessments").map((c) => [c.method, ...c.args]);
    expect(filters).toContainEqual(["is", "published_at", null]);
    expect(filters).toContainEqual(["is", "archived_at", null]);
    expect(filters).toContainEqual(["lte", "conducted_on", TODAY]);
  });

  it("leaves out the children whose marks someone else enters, and asks the database who they are (#1672)", async () => {
    const { actor, supabase } = actorWith({
      ...GROUP_8B,
      "rpc.groups_i_mark": { data: ["g1"] },
      "assessments.select": { data: [{ id: "t1", name: "Unit test 2", conducted_on: "2026-11-12", marks_due_on: null, teaching_group_id: "g1" }] },
      "subject_enrollments.select": {
        data: ["a", "b", "c"].map((c) => ({ teaching_group_id: "g1", student_id: c, valid_from: "2026-04-01", valid_to: null })),
      },
      "marks.select": { data: [{ assessment_id: "t1", student_id: "a", status: "submitted", obtained_marks: 20 }] },
      "assessment_releases.select": { data: [] },
      "rpc.children_closed_to_me_among": { data: ["c"] },
    });
    expect((await readTestsToMark(actor, TODAY))[0]!.counts).toEqual({ marked: 1, absent: 0, missing: 1, total: 2, elsewhere: 1 });
    expect(supabase.callsFor("rpc.children_closed_to_me_among")).toMatchObject([{ args: [{ p_code: "marks.enter", p_children: ["a", "b", "c"] }] }]);
  });

  it("counts each test over its own class alone, with Mathematics, 8-B and Mathematics, 8-C both waiting (#1672)", async () => {
    const { actor } = actorWith({
      ...GROUP_8B,
      "teaching_groups.select": { data: ["g1", "g2"].map((id) => ({ id, name: `Mathematics ${id}`, kind: "custom", subject_id: "s1", session_id: "ses1", closed_on: null })) },
      "rpc.groups_i_mark": { data: ["g1", "g2"] },
      "assessments.select": { data: ["g1", "g2"].map((g) => ({ id: `test of ${g}`, name: "Unit test 2", conducted_on: "2026-11-12", marks_due_on: null, teaching_group_id: g })) },
      "subject_enrollments.select": {
        data: [["g1", "a"], ["g1", "b"], ["g1", "c"], ["g2", "d"], ["g2", "e"]].map(([g, c]) => ({ teaching_group_id: g, student_id: c, valid_from: "2026-04-01", valid_to: null })),
      },
      "marks.select": { data: [{ assessment_id: "test of g1", student_id: "a", status: "submitted", obtained_marks: 20 }] },
      "assessment_releases.select": { data: [] },
      "rpc.children_closed_to_me_among": { data: ["c"] },
    });
    expect((await readTestsToMark(actor, TODAY)).map((t) => [t.testId, t.counts])).toEqual([
      ["test of g1", { marked: 1, absent: 0, missing: 1, total: 2, elsewhere: 1 }],
      ["test of g2", { marked: 0, absent: 0, missing: 2, total: 2 }],
    ]);
  });

  it("throws on a failed read rather than say nothing is waiting", async () => {
    const { actor } = actorWith({ "rpc.groups_i_mark": { data: null, error: { message: "boom" } } });
    await expect(readTestsToMark(actor, TODAY)).rejects.toThrow();
  });
});

describe("the tests published for a Class teacher's Section", () => {
  it("names the subject, the Section, who published it and the class average, for the last 30 days", async () => {
    const { actor, supabase } = actorWith({
      "responsibility_assignments.select": {
        data: [{ section_id: "sec1", sections: { id: "sec1", name: "B", class_levels: { name: "Class 8", short_name: "8", sort_order: 8 } } }],
      },
      "teaching_group_sections.select": { data: [{ teaching_group_id: "g1", section_id: "sec1" }] },
      "assessments.select": {
        data: [{ id: "t1", name: "Unit test 2", max_marks: "25.00", published_at: "2026-11-18T10:00:00Z", published_by: "st1", teaching_group_id: "g1" }],
      },
      "teaching_groups.select": { data: [{ id: "g1", subject_id: "sub1" }] },
      "subjects.select": { data: [{ id: "sub1", name: "Mathematics" }] },
      "staff.select": { data: [{ id: "st1", full_name: "Kavita Rao" }] },
      "rpc.test_average": { data: [{ marks_entered: 30, class_average: "17.4" }] },
    });

    expect(await readPublishedForMyClass(actor, TODAY)).toEqual([
      {
        testId: "t1",
        name: "Unit test 2",
        subject: "Mathematics",
        sectionLabel: "8-B",
        publishedAt: "2026-11-18T10:00:00Z",
        publishedBy: "Kavita Rao",
        average: 17.4,
        maxMarks: 25,
      },
    ]);
    // From midnight in India on the first of the 30 days.
    expect(supabase.callsFor("assessments").map((c) => [c.method, ...c.args])).toContainEqual(["gte", "published_at", "2026-10-20T18:30:00.000Z"]);
  });

  it("reads nothing more for someone who is not a Class teacher", async () => {
    const { actor, supabase } = actorWith({ "responsibility_assignments.select": { data: [] } });
    expect(await readPublishedForMyClass(actor, TODAY)).toEqual([]);
    expect(supabase.callsFor("assessments")).toHaveLength(0);
  });
});
