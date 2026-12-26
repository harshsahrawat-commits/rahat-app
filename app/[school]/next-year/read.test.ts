import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StaffActor } from "@/lib/school/staff-actor";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { readClassList, readIncomingMarks } from "./read";

/**
 * Whose marks show on a Class's list for next year, and where they open, with
 * the database mocked: Mrs Rao (teacher; Section allotment for Class IV) sees
 * the published marks of this year's Class III children through one function
 * of the database, only while it names them (Harsh, 22 December 2026, 14:54Z;
 * the limits, the coordinator, 26 December 2026, 21:29Z). Who it names is
 * proven on a real database in supabase/rls.integration.test.ts.
 */

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const NOW = { id: "cccccccc-0000-4000-8000-000000000001", name: "2026-27", startsOn: "2026-04-01", endsOn: "2027-03-31", archivedAt: null };
const NEXT = { id: "cccccccc-0000-4000-8000-000000000002", name: "2027-28", startsOn: "2027-04-01", endsOn: "2028-03-31", archivedAt: null, started: false };
const THREE = "dddddddd-0000-4000-8000-000000000003";
const FOUR = "dddddddd-0000-4000-8000-000000000004";
const S3A = "bbbbbbbb-0000-4000-8000-000000000001";
const S4A = "bbbbbbbb-0000-4000-8000-000000000002";
const MEERA = "eeeeeeee-0000-4000-8000-000000000001";
const DIYA = "eeeeeeee-0000-4000-8000-000000000002";
const MATHS = "ffffffff-0000-4000-8000-000000000001";

const line = (id: string) => ({ student_id: id, this_year_section_id: S3A, this_year_class_level_id: THREE, outcome: "placed", to_section_id: S4A, filled_by: "kept_together", set_by: null });
const test = (name: string, on: string, more: object) => ({
  student_id: MEERA,
  test_id: `test-${name}`,
  test_name: name,
  teaching_group_id: "g",
  subject_id: MATHS,
  session_id: NOW.id,
  term_id: null,
  conducted_on: on,
  max_marks: 50,
  mark_id: `mark-${name}`,
  status: "submitted",
  obtained_marks: 40,
  ...more,
});
const MEERAS = [
  test("Unit test 1", "2026-07-10", {}),
  test("Unit test 2", "2026-08-10", { status: "absent", obtained_marks: null }),
  test("Unit test 3", "2026-09-10", { mark_id: null, status: null, obtained_marks: null }),
];

function rao(responses: MockResponses) {
  const supabase = createMockSupabase({
    user: { id: "rao" },
    responses: {
      "rpc.next_year_seats": { data: [{ class_level_id: FOUR, section_id: S4A, capacity: 40, already_placed: 0 }] },
      "class_levels.select": { data: [{ id: THREE, name: "Class III", sort_order: 3 }, { id: FOUR, name: "Class IV", sort_order: 4 }] },
      "next_year_lists.select": { data: { id: "list", class_level_id: FOUR, status: "open", filled_at: "2027-03-01T00:00:00Z", saved_by: null, saved_at: null, last_refusal: null } },
      "rpc.sections_in_scope_list": { data: [S4A] },
      "rpc.next_year_list_lines": { data: [line(MEERA), line(DIYA)] },
      "students.select": { data: [{ id: MEERA, full_name: "Meera Nair", archived_at: null }, { id: DIYA, full_name: "Diya Shah", archived_at: null }] },
      "subjects.select": { data: [{ id: MATHS, name: "Mathematics" }] },
      ...responses,
    },
  });
  return { actor: { supabase, schoolId: SCHOOL } as unknown as Pick<StaffActor, "supabase" | "schoolId">, supabase };
}
const childOf = async (actor: Pick<StaffActor, "supabase" | "schoolId">, id: string) => (await readClassList(actor, NEXT, NOW, FOUR))!.children.find((c) => c.studentId === id)!;

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2027-03-10T06:00:00Z"), toFake: ["Date"] });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("the marks beside a Class's list for next year", () => {
  it("Mrs Rao (teacher; Section allotment for Class IV) sees Meera's average of 80% once the list is open, and it opens beside the list, not on Meera's page; Diya, whom the database does not name, stays closed to her", async () => {
    const { actor, supabase } = rao({ "rpc.incoming_children_i_see_published": { data: [MEERA] }, "rpc.incoming_published_marks_i_see": { data: MEERAS } });
    expect(await childOf(actor, MEERA)).toMatchObject({ marksOpen: true, marksHere: true, average: 80, testsClosed: false });
    expect(await childOf(actor, DIYA)).toMatchObject({ marksOpen: false, marksHere: false, average: null, band: "closed" });
    // Only this year's tests, and only of the child she may see.
    const asked = supabase.callsFor("rpc.incoming_published_marks_i_see");
    expect(asked.find((c) => c.method === "rpc")!.args).toEqual([{ p_students: [MEERA] }]);
    expect(asked.find((c) => c.method === "eq")!.args).toEqual(["session_id", NOW.id]);
  });

  it("once placing children into Class IV is taken away from Mrs Rao, the database names nobody and Meera's marks are closed to her again", async () => {
    const { actor, supabase } = rao({ "rpc.incoming_children_i_see_published": { data: [] } });
    expect(await childOf(actor, MEERA)).toMatchObject({ marksOpen: false, marksHere: false, average: null, band: "closed" });
    expect(supabase.callsFor("rpc.incoming_published_marks_i_see")).toEqual([]);
  });

  it("a child whose marks Mrs Rao already sees, because she teaches Meera, opens on Meera's own page as before", async () => {
    const { actor, supabase } = rao({
      "rpc.children_in_scope": { data: [MEERA] },
      "rpc.incoming_children_i_see_published": { data: [MEERA] },
    });
    expect(await childOf(actor, MEERA)).toMatchObject({ marksOpen: true, marksHere: false });
    expect(supabase.callsFor("rpc.incoming_published_marks_i_see")).toEqual([]);
  });

  it("Meera's marks beside the list name each published test, the latest first: no mark yet, absent, and 40 out of 50", async () => {
    const { actor } = rao({ "rpc.incoming_published_marks_i_see": { data: MEERAS } });
    expect(await readIncomingMarks(actor, NOW, MEERA)).toEqual({
      studentId: MEERA,
      subjects: [
        {
          subject: "Mathematics",
          tests: [
            { testId: "test-Unit test 3", name: "Unit test 3", on: "2026-09-10", max: 50, mark: { kind: "none" } },
            { testId: "test-Unit test 2", name: "Unit test 2", on: "2026-08-10", max: 50, mark: { kind: "absent" } },
            { testId: "test-Unit test 1", name: "Unit test 1", on: "2026-07-10", max: 50, mark: { kind: "marks", value: 40 } },
          ],
        },
      ],
    });
  });
});
