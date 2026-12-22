import { describe, expect, it } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { cleanRollNo, moveDays, moveProblem, readSectionMove, type PlaceToday } from "./section-move";

/**
 * Moving a child to another Section mid-year (docs/build-plan.md, 4.1): the
 * days a move may start on, what is checked before anything is sent, and
 * what the child's record shows each reader. Who the database lets move a
 * child is proven on a real database (supabase/rls.integration.test.ts, "the
 * tidy-up: placing and moving children").
 */

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const SIX_B = id(4);
const SIX_A = id(5);
const SIX_C = id(6);
const SESSION = id(7);
const SIX = id(8);

describe("the days a move may start on", () => {
  it("runs from today to two months ahead, and starts the form on tomorrow", () => {
    expect(moveDays({ placeFrom: "2026-04-01", sessionEnds: "2027-03-31", today: "2026-11-11" })).toEqual({
      earliest: "2026-11-11",
      latest: "2027-01-10",
      firstDay: "2026-11-12",
    });
  });

  it("starts after the day the place began, for a child who joined today", () => {
    expect(moveDays({ placeFrom: "2026-11-11", sessionEnds: "2027-03-31", today: "2026-11-11" })).toEqual({
      earliest: "2026-11-12",
      latest: "2027-01-10",
      firstDay: "2026-11-12",
    });
  });

  it("ends with the school year, and offers nothing once its last day has come", () => {
    expect(moveDays({ placeFrom: "2026-04-01", sessionEnds: "2027-03-31", today: "2027-03-10" })).toEqual({
      earliest: "2027-03-10",
      latest: "2027-03-31",
      firstDay: "2027-03-11",
    });
    expect(moveDays({ placeFrom: "2026-04-01", sessionEnds: "2027-03-31", today: "2027-03-31" })).toEqual({
      earliest: "2027-03-31",
      latest: "2027-03-31",
      firstDay: "2027-03-31",
    });
    expect(moveDays({ placeFrom: "2027-03-31", sessionEnds: "2027-03-31", today: "2027-03-31" })).toBeNull();
  });
});

describe("what is checked before a move is sent", () => {
  const ok = { firstDay: "2026-11-16", toSectionId: SIX_A, rollNo: "32" };
  it("takes a real day from today to two months ahead, a Section, and a roll number of up to 16 characters", () => {
    expect(moveProblem(ok, "2026-11-11")).toBeNull();
    expect(moveProblem({ ...ok, firstDay: "2026-11-11" }, "2026-11-11")).toBeNull();
    expect(moveProblem({ ...ok, firstDay: "2027-01-10" }, "2026-11-11")).toBeNull();
    expect(moveProblem({ ...ok, rollNo: "" }, "2026-11-11")).toBeNull();
    expect(moveProblem({ ...ok, rollNo: "1234567890123456" }, "2026-11-11")).toBeNull();
  });

  it("names what is wrong", () => {
    expect(moveProblem({ ...ok, firstDay: "2026-02-30" }, "2026-11-11")).toBe("day");
    expect(moveProblem({ ...ok, firstDay: 20261116 }, "2026-11-11")).toBe("day");
    expect(moveProblem({ ...ok, firstDay: "2026-11-10" }, "2026-11-11")).toBe("past");
    expect(moveProblem({ ...ok, firstDay: "2027-01-11" }, "2026-11-11")).toBe("ahead");
    expect(moveProblem({ ...ok, toSectionId: "6-A" }, "2026-11-11")).toBe("section");
    expect(moveProblem({ ...ok, rollNo: "12345678901234567" }, "2026-11-11")).toBe("rollTooLong");
  });

  it("keeps a roll number trimmed, and none when left empty", () => {
    expect(cleanRollNo(" 32 ")).toBe("32");
    expect(cleanRollNo("   ")).toBeNull();
    expect(cleanRollNo(undefined)).toBeNull();
  });
});

const PLACE: PlaceToday = {
  id: id(3),
  admission_id: id(9),
  section_id: SIX_B,
  session_id: SESSION,
  valid_from: "2026-04-01",
  valid_to: null,
  status: "active",
  class_level_id: SIX,
};
const CLASS_6 = { name: "Class 6", short_name: "6" };

function db(scope: string[], extra: Record<string, unknown> = {}) {
  return createMockSupabase({
    user: { id: id(10) },
    responses: {
      "rpc.sections_in_scope_list": { data: scope, error: null },
      "sections.select": {
        data: [
          { id: SIX_B, name: "B", capacity: 35, class_levels: CLASS_6 },
          { id: SIX_A, name: "A", capacity: 35, class_levels: CLASS_6 },
          { id: SIX_C, name: "C", capacity: null, class_levels: CLASS_6 },
        ],
        error: null,
      },
      "academic_sessions.select": { data: { ends_on: "2027-03-31" }, error: null },
      // The children in 6-A and 6-C now; a second page comes back empty.
      "enrollments.select": (chain) =>
        chain.some((c) => c.method === "range" && c.args[0] === 0)
          ? {
              data: [
                { section_id: SIX_A, roll_no: "30" },
                { section_id: SIX_A, roll_no: "31" },
                { section_id: SIX_C, roll_no: null },
              ],
              error: null,
            }
          : { data: [], error: null },
      ...extra,
    },
  });
}

describe("what the child's record shows about a move", () => {
  it("offers whoever places children in 6-B the other Sections of Class 6 they reach, with seats and the next roll number", async () => {
    const supabase = db([SIX_A, SIX_B, SIX_C]);
    const got = await readSectionMove(supabase as never, { schoolId: SCHOOL, place: PLACE, today: "2026-11-11", mayPlace: true });
    expect(got.pending).toBeNull();
    expect(got.move).toEqual({
      placeId: PLACE.id,
      fromLabel: "6-B",
      targets: [
        { id: SIX_A, label: "6-A", capacity: 35, children: 2, nextRoll: "32" },
        { id: SIX_C, label: "6-C", capacity: null, children: 1, nextRoll: "1" },
      ],
      preselected: null,
      suggested: SIX_A,
      earliest: "2026-11-11",
      latest: "2027-01-10",
      firstDay: "2026-11-12",
    });
    expect(supabase.callsFor("rpc.sections_in_scope_list").map((c) => c.args)).toEqual([[{ p_code: "pupils.place" }]]);
  });

  it("chooses the only other Section for the person, and leaves out Sections outside their reach", async () => {
    const got = await readSectionMove(db([SIX_A, SIX_B]) as never, { schoolId: SCHOOL, place: PLACE, today: "2026-11-11", mayPlace: true });
    expect(got.move?.targets.map((t) => t.label)).toEqual(["6-A"]);
    expect(got.move?.preselected).toBe(SIX_A);
    expect(got.move?.suggested).toBeNull();
  });

  it("offers nothing to a person whose reach leaves out the child's Section, or who places no children at all", async () => {
    const outside = db([SIX_A, SIX_C]);
    expect(await readSectionMove(outside as never, { schoolId: SCHOOL, place: PLACE, today: "2026-11-11", mayPlace: true })).toEqual({ pending: null, move: null });
    const office = db([SIX_A, SIX_B, SIX_C]);
    expect(await readSectionMove(office as never, { schoolId: SCHOOL, place: PLACE, today: "2026-11-11", mayPlace: false })).toEqual({ pending: null, move: null });
    expect(office.callsFor("rpc.sections_in_scope_list")).toEqual([]);
  });

  it("offers nothing when the Class has no other Section the person reaches", async () => {
    expect(await readSectionMove(db([SIX_B]) as never, { schoolId: SCHOOL, place: PLACE, today: "2026-11-11", mayPlace: true })).toEqual({ pending: null, move: null });
  });

  it("names a move recorded ahead, for everyone who opens the record", async () => {
    const supabase = db([], {
      "enrollments.select": { data: { valid_from: "2026-11-16", sections: { name: "A", class_levels: { name: "Class 6", short_name: "6" } } }, error: null },
    });
    const dated = { ...PLACE, valid_to: "2026-11-15", status: "section_changed" };
    expect(await readSectionMove(supabase as never, { schoolId: SCHOOL, place: dated, today: "2026-11-11", mayPlace: false })).toEqual({
      pending: { toLabel: "6-A", firstDay: "2026-11-16" },
      move: null,
    });
    expect(supabase.callsFor("enrollments")).toContainEqual(expect.objectContaining({ method: "eq", args: ["valid_from", "2026-11-16"] }));
  });

  it("offers no move for a place that ends with the child leaving, and says nothing about it here", async () => {
    const leaving = { ...PLACE, valid_to: "2026-11-30", status: "withdrawn" };
    expect(await readSectionMove(db([SIX_A, SIX_B]) as never, { schoolId: SCHOOL, place: leaving, today: "2026-11-11", mayPlace: true })).toEqual({
      pending: null,
      move: null,
    });
  });

  it("offers nothing for a child with no Section today", async () => {
    expect(await readSectionMove(db([SIX_A, SIX_B]) as never, { schoolId: SCHOOL, place: null, today: "2026-11-11", mayPlace: true })).toEqual({
      pending: null,
      move: null,
    });
  });
});
