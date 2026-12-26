import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StaffActor } from "@/lib/school/staff-actor";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { nextYearToArrange, readClassList, readIncomingMarks, readYears } from "./read";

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
/** An answer read a page at a time, as the API gives it. */
const pages = (ids: unknown[]) => (calls: { method: string; args: unknown[] }[]) => {
  const [from, to] = calls.find((c) => c.method === "range")!.args as [number, number];
  return { data: ids.slice(from, to + 1) };
};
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
    const { actor } = rao({
      "rpc.children_in_scope": { data: [MEERA] },
      "rpc.incoming_children_i_see_published": { data: [MEERA] },
    });
    expect(await childOf(actor, MEERA)).toMatchObject({ marksOpen: true, marksHere: false });
  });

  it("Meera moved from 3-A to 3-B in September: Mrs Rao, who teaches 3-B, gets her whole average from both Sections' tests, and opens them beside the list", async () => {
    const { actor } = rao({
      "rpc.children_in_scope": { data: [MEERA] },
      "rpc.incoming_children_i_see_published": { data: [MEERA] },
      "rpc.incoming_published_marks_i_see": { data: [test("3-A's test", "2026-07-10", { obtained_marks: 20 }), test("3-B's test", "2026-10-10", { obtained_marks: 40 })] },
      // The mark of 3-A's test, whose test is closed to her by the everyday rules.
      "marks.select": pages([{ id: "m1", student_id: MEERA, assessments: null }]),
    });
    expect(await childOf(actor, MEERA)).toMatchObject({ average: 60, marksOpen: true, marksHere: true, testsClosed: false, band: "top" });
  });

  it("in a school with more than 1,000 children coming up, Meera's marks still open, on whichever page of the answer she comes", async () => {
    const others = Array.from({ length: 1000 }, (_, i) => `99999999-0000-4000-8000-${String(i).padStart(12, "0")}`);
    const second = rao({ "rpc.incoming_children_i_see_published": pages([...others, MEERA]), "rpc.incoming_published_marks_i_see": { data: MEERAS } });
    expect(await childOf(second.actor, MEERA)).toMatchObject({ marksOpen: true, average: 80 });
    // Missed because the pages shifted between two reads: her tests answer for her.
    const missed = rao({ "rpc.incoming_children_i_see_published": pages([...others, others[0]!]), "rpc.incoming_published_marks_i_see": { data: MEERAS } });
    expect(await childOf(missed.actor, MEERA)).toMatchObject({ marksOpen: true, average: 80 });
    expect(await childOf(missed.actor, DIYA)).toMatchObject({ marksOpen: false });
  });

  it("Diya, absent from every published test, has no average, and her tests still open beside the list; a child with no published test has nothing to open", async () => {
    const { actor } = rao({
      "rpc.incoming_children_i_see_published": { data: [MEERA, DIYA] },
      "rpc.incoming_published_marks_i_see": { data: [test("Unit test 1", "2026-07-10", { student_id: DIYA, status: "absent", obtained_marks: null })] },
    });
    expect(await childOf(actor, DIYA)).toMatchObject({ average: null, marksOpen: true, marksHere: true, band: "none" });
    expect(await childOf(actor, MEERA)).toMatchObject({ average: null, marksOpen: true, marksHere: false, band: "none" });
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

describe("who repeats, on the list of the school's last Class", () => {
  const own = (id: string, more: object) => ({ ...line(id), this_year_class_level_id: FOUR, this_year_section_id: S3A, outcome: null, to_section_id: null, filled_by: "kept_together", ...more });

  it("Rohan, admitted into 12-A after its list was started, is not yet placed and never shown as repeating", async () => {
    const { actor } = rao({ "rpc.next_year_list_lines": { data: [own(MEERA, { filled_by: null })] } });
    expect(await childOf(actor, MEERA)).toMatchObject({ repeating: false, outcome: null });
  });

  it("a child a person marked as repeating is shown so, and one a person marked as leaving is not", async () => {
    const { actor } = rao({ "rpc.next_year_list_lines": { data: [own(MEERA, { filled_by: "by_hand" }), own(DIYA, { filled_by: "by_hand", outcome: "leaves" })] } });
    expect(await childOf(actor, MEERA)).toMatchObject({ repeating: true });
    expect(await childOf(actor, DIYA)).toMatchObject({ repeating: false, outcome: "leaves" });
  });
});

describe("the line on Home for whoever arranges a Class of next year", () => {
  const AFTER = { id: "cccccccc-0000-4000-8000-000000000003", name: "2028-29", starts_on: "2028-04-01", ends_on: "2029-03-31", archived_at: null };
  const row = (y: typeof NOW) => ({ id: y.id, name: y.name, starts_on: y.startsOn, ends_on: y.endsOn, archived_at: null });
  /** 3 April 2027: 2027-28 is current, children are still in 2026-27, and 2028-29 is added with no Sections. */
  const april = (lists: object[], behind = true, extra: MockResponses = {}) => {
    const { actor, supabase } = rao({
      "academic_sessions.select": { data: [row(NOW), row(NEXT as unknown as typeof NOW), AFTER] },
      "schools.select": { data: { current_session_id: NEXT.id } },
      "next_year_lists.select": { data: lists },
      "enrollments.select": { data: behind ? [{ id: "e" }] : [] },
      "rpc.next_year_seats": (calls) => ({ data: (calls[0]!.args[0] as { p_session: string }).p_session === NEXT.id ? [{ class_level_id: FOUR, section_id: S4A, capacity: 40, already_placed: 0 }] : [] }),
      ...extra,
    });
    return { actor: { ...actor, role: "teacher", codes: ["pupils.place"] } as unknown as StaffActor, supabase };
  };

  it("on 3 April Mrs Rao has not started Class IV's list: Home still names 2027-28, although 2028-29 is already added with no Sections", async () => {
    expect(await nextYearToArrange(april([]).actor)).toEqual({ id: NEXT.id, name: "2027-28" });
    expect(await nextYearToArrange(april([{ session_id: NEXT.id, class_level_id: FOUR, status: "saved" }]).actor)).toEqual({ id: NEXT.id, name: "2027-28" });
  });

  it("once the places on Mrs Rao's own list are made, Home stops naming it, although another Class's children are still in 2026-27", async () => {
    expect(await nextYearToArrange(april([{ session_id: NEXT.id, class_level_id: FOUR, status: "done" }]).actor)).toBeNull();
  });

  it("a Class Mrs Rao only reads is not hers to arrange, so Home names nothing", async () => {
    expect(await nextYearToArrange(april([], true, { "rpc.sections_in_scope_list": { data: [] } }).actor)).toBeNull();
  });

  it("an archived child whose place in 2026-27 was never closed does not keep the line there", async () => {
    const { actor, supabase } = april([], false);
    expect(await nextYearToArrange(actor)).toBeNull();
    expect(supabase.callsFor("enrollments").find((c) => c.method === "is" && c.args[0] === "students.archived_at")?.args).toEqual(["students.archived_at", null]);
  });

  it("the page knows a year that has begun, so it says a late list's children move within the hour", async () => {
    expect((await readYears(april([]).actor, NEXT.id)).currentId).toBe(NEXT.id);
  });
});
