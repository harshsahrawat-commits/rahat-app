import { describe, expect, it } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { andList, byLabel, calledOffReason, cleanRollNo, groupLabel, moveDays, moveProblem, previewIds, readSectionMove, type MoveOnRecord, type PlaceToday } from "./section-move";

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
const STUDENT = id(2);
const NONE: MoveOnRecord = { pending: null, plan: null, calledOff: null, move: null };

// A move from today is made at once, and one for a later day, up to 60 days ahead, is planned for Rahat to make
// on its day (migration 20261222215000; the coordinator's design of 22 December 2026, after #1541's review).
describe("the day a move may start on", () => {
  it("is from today to 60 days ahead, starting on tomorrow, for a child placed before today", () => {
    expect(moveDays({ placeFrom: "2026-04-01", sessionEnds: "2027-03-31", today: "2026-11-11" })).toEqual({
      earliest: "2026-11-11",
      latest: "2027-01-10",
      firstDay: "2026-11-12",
    });
  });

  it("starts the day after the place began for a child who joined today, and ends with the school year", () => {
    expect(moveDays({ placeFrom: "2026-11-11", sessionEnds: "2027-03-31", today: "2026-11-11" })).toEqual({
      earliest: "2026-11-12",
      latest: "2027-01-10",
      firstDay: "2026-11-12",
    });
    expect(moveDays({ placeFrom: "2026-04-01", sessionEnds: "2027-03-20", today: "2027-03-01" })?.latest).toBe("2027-03-20");
  });

  it("is today on the school year's last day, and offers nothing once the year has ended", () => {
    expect(moveDays({ placeFrom: "2026-04-01", sessionEnds: "2027-03-31", today: "2027-03-31" })).toEqual({
      earliest: "2027-03-31",
      latest: "2027-03-31",
      firstDay: "2027-03-31",
    });
    expect(moveDays({ placeFrom: "2026-04-01", sessionEnds: "2027-03-31", today: "2027-04-01" })).toBeNull();
  });
});

describe("what is checked before a move is sent", () => {
  const ok = { firstDay: "2026-11-11", toSectionId: SIX_A, rollNo: "32" };
  it("takes today or a day up to 60 days ahead as the first day, a Section, and a roll number of up to 16 characters", () => {
    expect(moveProblem(ok, "2026-11-11")).toBeNull();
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
    const got = await readSectionMove(supabase as never, { schoolId: SCHOOL, studentId: STUDENT, place: PLACE, today: "2026-11-11", mayPlace: true });
    expect(got.pending).toBeNull();
    expect(got.plan).toBeNull();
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
    const got = await readSectionMove(db([SIX_A, SIX_B]) as never, { schoolId: SCHOOL, studentId: STUDENT, place: PLACE, today: "2026-11-11", mayPlace: true });
    expect(got.move?.targets.map((t) => t.label)).toEqual(["6-A"]);
    expect(got.move?.preselected).toBe(SIX_A);
    expect(got.move?.suggested).toBeNull();
  });

  it("offers nothing to a person whose reach leaves out the child's Section, or who places no children at all", async () => {
    const outside = db([SIX_A, SIX_C]);
    expect(await readSectionMove(outside as never, { schoolId: SCHOOL, studentId: STUDENT, place: PLACE, today: "2026-11-11", mayPlace: true })).toEqual(NONE);
    const office = db([SIX_A, SIX_B, SIX_C]);
    expect(await readSectionMove(office as never, { schoolId: SCHOOL, studentId: STUDENT, place: PLACE, today: "2026-11-11", mayPlace: false })).toEqual(NONE);
    expect(office.callsFor("rpc.sections_in_scope_list")).toEqual([]);
  });

  // #1541's review: the stand-in holds what a database would, and answers the read's own filters.
  it("offers only Sections of the child's own Class: 7-A, which the admin also reaches, is not offered for a Class 6 child", async () => {
    const SEVEN_A = id(11);
    const supabase = db([SIX_A, SIX_B, SEVEN_A], {
      "sections.select": (chain: { method: string; args: unknown[] }[]) => {
        const all = [
          { id: SIX_B, name: "B", capacity: 35, class_level_id: SIX, class_levels: CLASS_6 },
          { id: SIX_A, name: "A", capacity: 35, class_level_id: SIX, class_levels: CLASS_6 },
          { id: SEVEN_A, name: "A", capacity: 40, class_level_id: id(12), class_levels: { name: "Class 7", short_name: "7" } },
        ];
        const level = chain.find((c) => c.method === "eq" && c.args[0] === "class_level_id")?.args[1];
        return { data: level === undefined ? all : all.filter((s) => s.class_level_id === level), error: null };
      },
    });
    const got = await readSectionMove(supabase as never, { schoolId: SCHOOL, studentId: STUDENT, place: PLACE, today: "2026-11-11", mayPlace: true });
    expect(got.move?.targets.map((t) => t.label)).toEqual(["6-A"]);
  });

  it("counts in each Section's seats only the children with no last day there: Aarav, who left 6-A, is not counted", async () => {
    const supabase = db([SIX_A, SIX_B], {
      "enrollments.select": (chain: { method: string; args: unknown[] }[]) => {
        if (!chain.some((c) => c.method === "range" && c.args[0] === 0)) return { data: [], error: null };
        const all = [
          { section_id: SIX_A, roll_no: "30", valid_to: null },
          { section_id: SIX_A, roll_no: "31", valid_to: "2026-10-31" },
        ];
        const open = chain.some((c) => c.method === "is" && c.args[0] === "valid_to" && c.args[1] === null);
        return { data: open ? all.filter((r) => r.valid_to === null) : all, error: null };
      },
    });
    const got = await readSectionMove(supabase as never, { schoolId: SCHOOL, studentId: STUDENT, place: PLACE, today: "2026-11-11", mayPlace: true });
    expect(got.move?.targets).toEqual([{ id: SIX_A, label: "6-A", capacity: 35, children: 1, nextRoll: "31" }]);
  });

  it("offers nothing when the Class has no other Section the person reaches", async () => {
    expect(await readSectionMove(db([SIX_B]) as never, { schoolId: SCHOOL, studentId: STUDENT, place: PLACE, today: "2026-11-11", mayPlace: true })).toEqual(NONE);
  });

  it("names a move recorded ahead, for everyone who opens the record", async () => {
    const supabase = db([], {
      "enrollments.select": { data: { valid_from: "2026-11-16", sections: { name: "A", class_levels: { name: "Class 6", short_name: "6" } } }, error: null },
    });
    const dated = { ...PLACE, valid_to: "2026-11-15", status: "section_changed" };
    expect(await readSectionMove(supabase as never, { schoolId: SCHOOL, studentId: STUDENT, place: dated, today: "2026-11-11", mayPlace: false })).toEqual({
      ...NONE,
      pending: { toLabel: "6-A", firstDay: "2026-11-16" },
    });
    expect(supabase.callsFor("enrollments")).toContainEqual(expect.objectContaining({ method: "eq", args: ["valid_from", "2026-11-16"] }));
  });

  it("offers no move for a place that ends with the child leaving, and says nothing about it here", async () => {
    const leaving = { ...PLACE, valid_to: "2026-11-30", status: "withdrawn" };
    expect(await readSectionMove(db([SIX_A, SIX_B]) as never, { schoolId: SCHOOL, studentId: STUDENT, place: leaving, today: "2026-11-11", mayPlace: true })).toEqual(NONE);
  });

  // A plan for a later day (migration 20261222215000): the coordinator's conditions of 22 December 2026 say a
  // move Rahat could not make is visible to whoever planned it, never silently lost.
  const PLAN = id(20);
  type Chain = { method: string; args: unknown[] }[];
  const plansDb = (scope: string[], plans: unknown[], joining: unknown[] = []) =>
    db(scope, {
      "section_move_plans.select": (chain: Chain) =>
        chain.some((c) => c.method === "eq" && c.args[0] === "student_id") ? { data: plans, error: null } : { data: joining, error: null },
    });
  const waiting = {
    id: PLAN,
    from_section_id: SIX_B,
    to_section_id: SIX_A,
    first_day: "2026-11-16",
    status: "waiting",
    reason: null,
    last_refusal: null,
    to: { name: "A", class_levels: CLASS_6 },
  };

  it("says a move planned for Monday to everyone who opens the record, offers Call off to whoever places children in both Sections, and no second move", async () => {
    const teacher = await readSectionMove(plansDb([SIX_A, SIX_B], [waiting]) as never, { schoolId: SCHOOL, studentId: STUDENT, place: PLACE, today: "2026-11-11", mayPlace: true });
    expect(teacher).toEqual({ ...NONE, plan: { id: PLAN, toLabel: "6-A", firstDay: "2026-11-16", refusal: null, mayCallOff: true } });
    const office = await readSectionMove(plansDb([], [waiting]) as never, { schoolId: SCHOOL, studentId: STUDENT, place: PLACE, today: "2026-11-11", mayPlace: false });
    expect(office.plan).toEqual({ id: PLAN, toLabel: "6-A", firstDay: "2026-11-16", refusal: null, mayCallOff: false });
    const sixBOnly = await readSectionMove(plansDb([SIX_B, SIX_C], [waiting]) as never, { schoolId: SCHOOL, studentId: STUDENT, place: PLACE, today: "2026-11-11", mayPlace: true });
    expect(sixBOnly.plan?.mayCallOff).toBe(false);
    expect(sixBOnly.move).toBeNull();
  });

  it("says why Rahat could not make the planned move yet, as the database gave it", async () => {
    const refused = { ...waiting, first_day: "2026-11-11", last_refusal: "place_would_strand_attendance" };
    const got = await readSectionMove(plansDb([], [refused]) as never, { schoolId: SCHOOL, studentId: STUDENT, place: PLACE, today: "2026-11-11", mayPlace: false });
    expect(got.plan).toEqual({ id: PLAN, toLabel: "6-A", firstDay: "2026-11-11", refusal: "place_would_strand_attendance", mayCallOff: false });
  });

  it("says, for 30 days, a plan that was called off and why, and offers the move again", async () => {
    const off = { ...waiting, status: "called_off", reason: "section_gone" };
    const supabase = plansDb([SIX_A, SIX_B], [off]);
    const got = await readSectionMove(supabase as never, { schoolId: SCHOOL, studentId: STUDENT, place: PLACE, today: "2026-11-11", mayPlace: true });
    expect(got.calledOff).toEqual({ toLabel: "6-A", firstDay: "2026-11-16", reason: "section_gone" });
    expect(got.plan).toBeNull();
    expect(got.move?.targets.map((t) => t.label)).toEqual(["6-A"]);
    expect(supabase.callsFor("section_move_plans")).toContainEqual(
      expect.objectContaining({ method: "or", args: ["status.eq.waiting,and(status.eq.called_off,settled_at.gte.2026-10-12T00:00:00+05:30)"] }),
    );
  });

  it("still says a plan was called off once the child's leaving is recorded, before and after the last day", async () => {
    const off = { ...waiting, status: "called_off", reason: "left", settled_at: "2026-11-10T10:00:00+05:30" };
    const said = { toLabel: "6-A", firstDay: "2026-11-16", reason: "left" };
    for (const place of [{ ...PLACE, valid_to: "2026-11-30", status: "left" }, null]) {
      const got = await readSectionMove(plansDb([SIX_A, SIX_B], [off]) as never, { schoolId: SCHOOL, studentId: STUDENT, place, today: "2026-11-11", mayPlace: true });
      expect(got).toEqual({ ...NONE, calledOff: said });
    }
  });

  it("drops the called-off note once another plan waits, or the child has been moved since", async () => {
    const off = { ...waiting, id: id(21), status: "called_off", reason: "cancelled", settled_at: "2026-11-08T10:00:00+05:30" };
    const read = async (plans: unknown[], place: PlaceToday) =>
      (await readSectionMove(plansDb([SIX_A, SIX_B], plans) as never, { schoolId: SCHOOL, studentId: STUDENT, place, today: "2026-11-11", mayPlace: true })).calledOff;
    expect(await read([off], PLACE)).not.toBeNull();
    expect(await read([waiting, off], PLACE)).toBeNull();
    expect(await read([off], { ...PLACE, valid_from: "2026-11-10" })).toBeNull();
  });

  it("drops the note when Rohan is moved the same day the plan is called off, and keeps it when a changed Section called it off", async () => {
    const moved = { ...PLACE, section_id: SIX_A, valid_from: "2026-11-11" };
    const read = async (reason: string) => {
      const off = { ...waiting, status: "called_off", reason, settled_at: "2026-11-11T10:00:00+05:30" };
      return (await readSectionMove(plansDb([SIX_A, SIX_B], [off]) as never, { schoolId: SCHOOL, studentId: STUDENT, place: moved, today: "2026-11-11", mayPlace: false }))
        .calledOff;
    };
    expect(await read("cancelled")).toBeNull();
    expect(await read("place_changed")).not.toBeNull();
    // Called off by the year's end, it is still said once the child has a Section in the new year.
    expect(await read("year_ended")).not.toBeNull();
  });

  it("says a child is leaving only to whoever may read the child's admission", () => {
    expect(calledOffReason("left", true)).toBe("left");
    expect(calledOffReason("left", false)).toBe("");
    expect(calledOffReason("section_gone", false)).toBe("section_gone");
  });

  it("offers Call off only to whoever places children in both Sections", async () => {
    for (const scope of [[SIX_A], [SIX_B]]) {
      const got = await readSectionMove(plansDb(scope, [waiting]) as never, { schoolId: SCHOOL, studentId: STUDENT, place: PLACE, today: "2026-11-11", mayPlace: true });
      expect(got.plan?.mayCallOff).toBe(false);
    }
  });

  it("speaks for a seat and roll number only while the plan to join waits", async () => {
    const db = plansDb([SIX_A, SIX_B], []);
    await readSectionMove(db as never, { schoolId: SCHOOL, studentId: STUDENT, place: PLACE, today: "2026-11-11", mayPlace: true });
    const reads = db.callsFor("section_move_plans");
    expect(reads).toContainEqual(expect.objectContaining({ method: "eq", args: ["status", "waiting"] }));
  });

  it("counts a child planned to join 6-A in its seats and roll numbers, so the next roll number is not given twice", async () => {
    const got = await readSectionMove(plansDb([SIX_A, SIX_B], [], [{ to_section_id: SIX_A, roll_no: "32" }]) as never, {
      schoolId: SCHOOL,
      studentId: STUDENT,
      place: PLACE,
      today: "2026-11-11",
      mayPlace: true,
    });
    expect(got.move?.targets).toEqual([{ id: SIX_A, label: "6-A", capacity: 35, children: 3, nextRoll: "33" }]);
  });

  it("offers nothing for a child with no Section today", async () => {
    expect(await readSectionMove(db([SIX_A, SIX_B]) as never, { schoolId: SCHOOL, studentId: STUDENT, place: null, today: "2026-11-11", mayPlace: true })).toEqual(NONE);
  });
});

describe("naming the groups a move ends and begins, before Confirm move", () => {
  const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

  it("names a whole-Section group by its subject and Section: Hindi, 6-B", () => {
    expect(groupLabel({ kind: "whole_section", name: null, subject: "Hindi", sections: ["6-B"] })).toBe("Hindi, 6-B");
  });

  it("keeps a group's own name when it already says its Section: Maths Olympiad 6-A", () => {
    expect(groupLabel({ kind: "custom", name: "Maths Olympiad 6-A", subject: "Maths", sections: ["6-A"] })).toBe("Maths Olympiad 6-A");
  });

  it("adds the Sections to a group's own name that says none, so 6-B's Sanskrit and 6-A's read apart", () => {
    expect(groupLabel({ kind: "custom", name: "Sanskrit", subject: "Sanskrit", sections: ["6-B"] })).toBe("Sanskrit, 6-B");
    expect(groupLabel({ kind: "custom", name: "Sanskrit", subject: "Sanskrit", sections: ["6-C", "6-A"] })).toBe("Sanskrit, 6-A and 6-C");
  });

  it("does not take 6-AB for 6-A when it reads a group's name", () => {
    expect(groupLabel({ kind: "custom", name: "Choir 6-AB", subject: "Music", sections: ["6-A"] })).toBe("Choir 6-AB, 6-A");
  });

  it("falls back to the subject alone when the group's Sections can't be read", () => {
    expect(groupLabel({ kind: "whole_section", name: null, subject: "English", sections: [] })).toBe("English");
    expect(groupLabel({ kind: "custom", name: "  ", subject: "English", sections: [] })).toBe("English");
  });

  it("lists labels by name with numbers in their order, and joins them with and", () => {
    expect(byLabel(["Science, 10-A", "English, 9-A", "Science, 9-A"])).toEqual(["English, 9-A", "Science, 9-A", "Science, 10-A"]);
    expect(andList([])).toBe("");
    expect(andList(["Sanskrit"])).toBe("Sanskrit");
    expect(andList(["Sanskrit", "French"])).toBe("Sanskrit and French");
    expect(andList(["Sanskrit", "French", "Urdu"])).toBe("Sanskrit, French and Urdu");
  });

  it("takes the database's answer only as the groups that end, those that begin with their day, and the subjects left with no group", () => {
    const begins = [
      { group: ID(2), from: "2026-11-16" },
      { group: ID(3), from: "2026-12-01" },
    ];
    expect(previewIds({ ends: [ID(1)], begins, without_group: [ID(4)] })).toEqual({ ends: [ID(1)], begins, withoutGroup: [ID(4)] });
    expect(previewIds(null)).toBeNull();
    expect(previewIds("ends")).toBeNull();
    expect(previewIds({ ends: [ID(1)], begins: [] })).toBeNull();
    expect(previewIds({ ends: ["Hindi"], begins: [], without_group: [] })).toBeNull();
    expect(previewIds({ ends: [], begins: [ID(2)], without_group: [] })).toBeNull();
    expect(previewIds({ ends: [], begins: [{ group: ID(2), from: "16/11/2026" }], without_group: [] })).toBeNull();
  });
});
