import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { moveCopy } from "@/app/[school]/students/[studentId]/copy";
import { DEFAULT_TERMS } from "@/lib/terms";

/**
 * "Move" on a child's record (docs/build-plan.md, 4.1), as a server action
 * with Supabase and "who is asking" mocked: only whoever places children,
 * and only into another Section of the same Class this school year that
 * their reach covers, made from today or planned for a later day up to 60
 * days ahead (migration 20261222215000; the coordinator's design of 22
 * December 2026, after #1541's review); calling a plan off; the database's
 * refusals in words; the child's record refreshed. What move_student() ends
 * and begins, who the table rule on places and the plan's functions let run
 * them, and how Rahat makes a plan on its day, is the database's (migrations
 * 20261001120000 and 20261222215000, the tenant-isolation suite).
 */

const { mockStaffForAction, mockRevalidatePath } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/attendance/register", () => ({ todayInIndia: () => "2026-11-11" }));

import { callOffMove, moveToSection, previewMove } from "./section-move";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const CHILD = id(2);
const PLACE = id(3);
const SIX_B = id(4);
const SIX_A = id(5);
const SEVEN_A = id(6);
const SESSION = id(7);
const SIX = id(8);
const w = moveCopy(DEFAULT_TERMS).errors;
// Rohan Verma (6-B) moves to 6-A from today, Wednesday 11 November.
const INPUT = { studentId: CHILD, toSectionId: SIX_A, firstDay: "2026-11-11", rollNo: " 32 " };

const PLACE_ROW = { id: PLACE, section_id: SIX_B, session_id: SESSION, valid_from: "2026-04-01", valid_to: null, sections: { class_level_id: SIX } };
const SIX_A_ROW = { id: SIX_A, class_level_id: SIX, session_id: SESSION, academic_sessions: { ends_on: "2027-03-31" } };

function setup(responses: MockResponses = {}, codes: string[] = ["pupils.place"]) {
  const supabase = createMockSupabase({
    user: { id: id(9) },
    responses: {
      "students.select": { data: { id: CHILD }, error: null },
      "enrollments.select": { data: PLACE_ROW, error: null },
      "sections.select": { data: SIX_A_ROW, error: null },
      "rpc.sections_in_scope_list": { data: [SIX_A, SIX_B], error: null },
      ...responses,
    },
  });
  mockStaffForAction.mockResolvedValue({
    ok: true,
    actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: id(10), role: "teacher", fullName: "Sunita Rao", codes },
  });
  return supabase;
}

const moves = (db: ReturnType<typeof createMockSupabase>) =>
  db.calls.filter((c) => c.method === "rpc" && c.table === "rpc.move_student").map((c) => c.args[0]);
const plans = (db: ReturnType<typeof createMockSupabase>) =>
  db.calls.filter((c) => c.method === "rpc" && c.table === "rpc.plan_section_move").map((c) => c.args[0]);

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("moving a child to another Section from their record", () => {
  it("moves Rohan from 6-B to 6-A from today as the person, with the roll number tidied, and refreshes his record", async () => {
    const db = setup();
    expect(await moveToSection("sunrise", INPUT)).toEqual({ ok: true });
    expect(moves(db)).toEqual([{ p_enrollment_id: PLACE, p_to_section_id: SIX_A, p_on: "2026-11-11", p_roll_no: "32" }]);
    expect(db.callsFor("students")).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }));
    expect(db.callsFor("enrollments")).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }));
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/sunrise/students/${CHILD}`);
  });

  it("leaves the roll number to the database when none is given", async () => {
    const db = setup();
    expect(await moveToSection("sunrise", { ...INPUT, rollNo: "  " })).toEqual({ ok: true });
    expect(moves(db)).toEqual([{ p_enrollment_id: PLACE, p_to_section_id: SIX_A, p_on: "2026-11-11" }]);
  });

  it("is only for whoever places children: the office, who admits them, moves no one", async () => {
    const db = setup({}, ["pupils.admit", "pupils.details"]);
    expect(await moveToSection("sunrise", INPUT)).toEqual({ ok: false, error: w.notAllowed });
    expect(moves(db)).toEqual([]);
  });

  it("refuses a Section allotment teacher whose reach does not cover both Sections", async () => {
    const db = setup({ "rpc.sections_in_scope_list": { data: [SIX_B], error: null } });
    expect(await moveToSection("sunrise", INPUT)).toEqual({ ok: false, error: w.notAllowed });
    const fromOnly = setup({ "rpc.sections_in_scope_list": { data: [SIX_A], error: null } });
    expect(await moveToSection("sunrise", INPUT)).toEqual({ ok: false, error: w.notAllowed });
    expect([...moves(db), ...moves(fromOnly)]).toEqual([]);
  });

  it("asks for a first day from today to 60 days ahead, a Section and a short roll number before anything is sent", async () => {
    const db = setup();
    expect(await moveToSection("sunrise", { ...INPUT, firstDay: "16/11/2026" })).toEqual({ ok: false, error: w.day });
    expect(await moveToSection("sunrise", { ...INPUT, firstDay: "2026-11-10" })).toEqual({ ok: false, error: w.past });
    expect(await moveToSection("sunrise", { ...INPUT, firstDay: "2027-01-11" })).toEqual({ ok: false, error: w.ahead });
    expect(await moveToSection("sunrise", { ...INPUT, toSectionId: "" })).toEqual({ ok: false, error: w.section });
    expect(await moveToSection("sunrise", { ...INPUT, rollNo: "12345678901234567" })).toEqual({ ok: false, error: w.rollTooLong });
    expect(await moveToSection("sunrise", { ...INPUT, studentId: "not-a-child" })).toEqual({ ok: false, error: w.notPlaced });
    expect([...moves(db), ...plans(db)]).toEqual([]);
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });

  it("plans Rohan's move to 6-A for Monday 16 November instead of making it, as the person, and refreshes his record", async () => {
    const db = setup();
    expect(await moveToSection("sunrise", { ...INPUT, firstDay: "2026-11-16" })).toEqual({ ok: true });
    expect(plans(db)).toEqual([{ p_enrollment_id: PLACE, p_to_section_id: SIX_A, p_on: "2026-11-16", p_roll_no: "32" }]);
    expect(moves(db)).toEqual([]);
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/sunrise/students/${CHILD}`);
    // The last day it offers, 60 days ahead, is planned too.
    const last = setup();
    expect(await moveToSection("sunrise", { ...INPUT, firstDay: "2027-01-10", rollNo: "" })).toEqual({ ok: true });
    expect(plans(last)).toEqual([{ p_enrollment_id: PLACE, p_to_section_id: SIX_A, p_on: "2027-01-10" }]);
  });

  it("says a plan's own refusals in words, including a day that became today while the form was open", async () => {
    const cases: [object, string][] = [
      [{ code: "23514", hint: "move_same_class" }, w.sameClass],
      [{ code: "23514", hint: "not_admitted" }, w.notPlaced],
      [{ code: "23514", hint: "roll_no_too_long" }, w.rollTooLong],
      [{ code: "23514", hint: "move_plan_day" }, w.dayTurned],
      [{ code: "23514", hint: "place_is_dated" }, w.dated],
      [{ code: "42501" }, w.notAllowed],
    ];
    for (const [error, words] of cases) {
      setup({ "rpc.plan_section_move": { data: null, error } });
      expect(await moveToSection("sunrise", { ...INPUT, firstDay: "2026-11-16" })).toEqual({ ok: false, error: words });
    }
    // A move from a day that became later than today is the database's to refuse as one to plan.
    setup({ "rpc.move_student": { data: null, error: { code: "23514", hint: "move_ahead_is_planned" } } });
    expect(await moveToSection("sunrise", INPUT)).toEqual({ ok: false, error: w.dayTurned });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  // The form was opened at 23:55 on 10 November with 11 November ("tomorrow") chosen, and pressed after midnight.
  it("moves nothing when the screen offered to plan the move and its day has since become today", async () => {
    const db = setup();
    expect(await moveToSection("sunrise", { ...INPUT, plan: true })).toEqual({ ok: false, error: w.dayTurned });
    expect(moves(db)).toEqual([]);
    expect(plans(db)).toEqual([]);
  });

  it("does not replace, from a page left open, a plan a colleague saved in the meantime", async () => {
    const db = setup({ "section_move_plans.select": { data: { id: id(20) }, error: null } });
    expect(await moveToSection("sunrise", { ...INPUT, firstDay: "2026-11-16", plan: true })).toEqual({ ok: false, error: w.planned });
    expect(plans(db)).toEqual([]);
  });

  it("looks only for this child's own waiting plan, so another child's plan or an old one of Rohan's stops nothing", async () => {
    const db = setup();
    expect(await moveToSection("sunrise", { ...INPUT, firstDay: "2026-11-16", plan: true })).toEqual({ ok: true });
    const checked = db.callsFor("section_move_plans").filter((c) => c.method === "eq").map((c) => c.args);
    expect(checked).toEqual(expect.arrayContaining([["school_id", SCHOOL], ["student_id", CHILD], ["status", "waiting"]]));
  });

  it("says that a move was planned for the child while the form was open, and moves nothing", async () => {
    setup({ "rpc.move_student": { data: null, error: { code: "23514", hint: "move_is_planned" } } });
    expect(await moveToSection("sunrise", INPUT)).toEqual({ ok: false, error: w.planned });
    expect(w.planned).toBe("A move for this child was planned while this page was open. Open the record again to see it.");
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("refuses a child of another school, an archived child, or one with no Section today", async () => {
    const db = setup({ "students.select": { data: null, error: null } });
    expect(await moveToSection("sunrise", INPUT)).toEqual({ ok: false, error: w.notPlaced });
    // Kabir's record is archived: the stand-in finds him unless the read leaves archived children out, as the database would.
    const archived = setup({
      "students.select": (chain) =>
        chain.some((c) => c.method === "is" && c.args[0] === "archived_at" && c.args[1] === null) ? { data: null, error: null } : { data: { id: CHILD }, error: null },
    });
    expect(await moveToSection("sunrise", INPUT)).toEqual({ ok: false, error: w.notPlaced });
    expect(moves(archived)).toEqual([]);
    const unplaced = setup({ "enrollments.select": { data: null, error: null } });
    expect(await moveToSection("sunrise", INPUT)).toEqual({ ok: false, error: w.notPlaced });
    expect([...moves(db), ...moves(unplaced)]).toEqual([]);
  });

  it("refuses a place that already has a last day: a move or a leaving recorded ahead", async () => {
    const db = setup({ "enrollments.select": { data: { ...PLACE_ROW, valid_to: "2026-11-20" }, error: null } });
    expect(await moveToSection("sunrise", INPUT)).toEqual({ ok: false, error: w.dated });
    expect(moves(db)).toEqual([]);
  });

  it("moves only to another Section of the same Class this school year", async () => {
    const cases = [
      { data: null, error: null },
      { data: { ...SIX_A_ROW, id: SIX_B }, error: null },
      { data: { ...SIX_A_ROW, id: SEVEN_A, class_level_id: id(11) }, error: null },
      { data: { ...SIX_A_ROW, session_id: id(12) }, error: null },
    ];
    for (const to of cases) {
      const db = setup({ "sections.select": to });
      expect(await moveToSection("sunrise", INPUT)).toEqual({ ok: false, error: w.sameClass });
      expect(moves(db)).toEqual([]);
    }
  });

  it("refuses a move on the day the place began, or after the school year ends", async () => {
    const early = setup({ "enrollments.select": { data: { ...PLACE_ROW, valid_from: "2026-11-11" }, error: null } });
    expect(await moveToSection("sunrise", INPUT)).toEqual({ ok: false, error: w.tooEarly });
    const late = setup({ "sections.select": { data: { ...SIX_A_ROW, academic_sessions: { ends_on: "2026-11-10" } }, error: null } });
    expect(await moveToSection("sunrise", INPUT)).toEqual({ ok: false, error: w.afterSession });
    expect([...moves(early), ...moves(late)]).toEqual([]);
  });

  it("says the database's refusals in words", async () => {
    const cases: [object, string][] = [
      [{ code: "23514", hint: "place_is_dated" }, w.dated],
      [{ code: "23514", hint: "move_same_session" }, w.sameClass],
      [{ code: "23514", hint: "move_date" }, w.tooEarly],
      [{ code: "23514", hint: "place_outside_session" }, w.afterSession],
      [{ code: "23514", hint: "place_would_strand_attendance" }, w.attendanceAfter],
      [{ code: "23514", hint: "membership_would_strand_marks" }, w.marksAfter],
      [{ code: "23514", hint: "membership_has_undated_marks" }, w.marksUndated],
      [{ code: "42501" }, w.notAllowed],
      [{ code: "08006" }, w.tryAgain],
    ];
    for (const [error, words] of cases) {
      setup({ "rpc.move_student": { data: null, error } });
      expect(await moveToSection("sunrise", INPUT)).toEqual({ ok: false, error: words });
    }
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  // The coordinator, 22 December 2026: where the child's attendance is already marked today, say plainly that the move can be made tomorrow morning before attendance.
  it("tells the person to move the child tomorrow morning, before attendance, when attendance is already marked in the old Section today", () => {
    expect(w.attendanceAfter).toBe("Attendance is already marked for this child in the old Section today. Move the child tomorrow morning, before attendance is taken.");
  });

  it("says when the sign-in has ended", async () => {
    setup();
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "sign_in" });
    expect(await moveToSection("sunrise", INPUT)).toEqual({ ok: false, error: w.signIn });
  });
});

describe("calling off a move planned for a later day", () => {
  const PLAN = id(20);
  const callOffs = (db: ReturnType<typeof createMockSupabase>) =>
    db.calls.filter((c) => c.method === "rpc" && c.table === "rpc.call_off_section_move").map((c) => c.args[0]);

  it("calls off Rohan's plan as the person and refreshes his record", async () => {
    const db = setup();
    expect(await callOffMove("sunrise", { studentId: CHILD, planId: PLAN })).toEqual({ ok: true });
    expect(callOffs(db)).toEqual([{ p_plan_id: PLAN }]);
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/sunrise/students/${CHILD}`);
  });

  it("is only for whoever places children: the office calls off nothing", async () => {
    const db = setup({}, ["pupils.admit", "pupils.details"]);
    expect(await callOffMove("sunrise", { studentId: CHILD, planId: PLAN })).toEqual({ ok: false, error: w.notAllowed });
    expect(callOffs(db)).toEqual([]);
  });

  it("says the database's refusals in words: a plan already made or called off, or one outside the person's reach", async () => {
    setup({ "rpc.call_off_section_move": { data: null, error: { code: "23514", hint: "move_plan_settled" } } });
    expect(await callOffMove("sunrise", { studentId: CHILD, planId: PLAN })).toEqual({ ok: false, error: w.settled });
    setup({ "rpc.call_off_section_move": { data: null, error: { code: "42501" } } });
    expect(await callOffMove("sunrise", { studentId: CHILD, planId: PLAN })).toEqual({ ok: false, error: w.notAllowed });
    const db = setup();
    expect(await callOffMove("sunrise", { studentId: CHILD, planId: "plan" })).toEqual({ ok: false, error: w.settled });
    expect(callOffs(db)).toEqual([]);
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });
});

describe("before Confirm move, showing which of the child's groups end and begin", () => {
  const HINDI_B = id(20);
  const OLY_B = id(21);
  const HINDI_A = id(22);
  const OLY_A = id(23);
  const SANSKRIT = id(24);
  const PREVIEW = { studentId: CHILD, toSectionId: SIX_A, firstDay: "2026-11-16" };
  const previews = (db: ReturnType<typeof createMockSupabase>) =>
    db.calls.filter((c) => c.method === "rpc" && c.table === "rpc.move_preview").map((c) => c.args[0]);
  const section = (name: string) => ({ name, class_levels: { name: "Class VI", short_name: "6" } });
  const labels = {
    "rpc.move_preview": {
      data: {
        ends: [HINDI_B, OLY_B],
        // Rohan was ticked into 6-B's Olympiad from 1 December, which the move follows into 6-A's from that day.
        begins: [
          { group: OLY_A, from: "2026-12-01" },
          { group: HINDI_A, from: "2026-11-16" },
        ],
        without_group: [SANSKRIT],
      },
      error: null,
    },
    "teaching_groups.select": {
      data: [
        { id: HINDI_B, kind: "whole_section", name: null, subjects: { name: "Hindi" } },
        { id: OLY_B, kind: "custom", name: "Maths Olympiad 6-B", subjects: { name: "Maths" } },
        { id: HINDI_A, kind: "whole_section", name: null, subjects: { name: "Hindi" } },
        { id: OLY_A, kind: "custom", name: "Maths Olympiad 6-A", subjects: { name: "Maths" } },
      ],
      error: null,
    },
    "teaching_group_sections.select": {
      data: [
        { teaching_group_id: HINDI_B, sections: section("B") },
        { teaching_group_id: OLY_B, sections: section("B") },
        { teaching_group_id: HINDI_A, sections: section("A") },
        { teaching_group_id: OLY_A, sections: section("A") },
      ],
      error: null,
    },
    "subjects.select": { data: [{ id: SANSKRIT, name: "Sanskrit" }], error: null },
  };

  it("names the groups Rohan leaves in 6-B and joins in 6-A, each with its day, and Sanskrit left with no group, as the database works them out, and moves no one", async () => {
    const db = setup(labels);
    expect(await previewMove("sunrise", PREVIEW)).toEqual({
      ok: true,
      preview: {
        ends: ["Hindi, 6-B", "Maths Olympiad 6-B"],
        begins: [
          { label: "Hindi, 6-A", from: "2026-11-16" },
          { label: "Maths Olympiad 6-A", from: "2026-12-01" },
        ],
        withoutGroup: ["Sanskrit"],
      },
    });
    expect(previews(db)).toEqual([{ p_enrollment_id: PLACE, p_to_section_id: SIX_A, p_on: "2026-11-16" }]);
    expect(moves(db)).toEqual([]);
    expect(db.callsFor("teaching_groups")).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }));
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("says the groups stay as they are when nothing changes, without reading any names", async () => {
    const db = setup({ "rpc.move_preview": { data: { ends: [], begins: [], without_group: [] }, error: null } });
    expect(await previewMove("sunrise", PREVIEW)).toEqual({ ok: true, preview: { ends: [], begins: [], withoutGroup: [] } });
    expect(db.callsFor("teaching_groups")).toEqual([]);
    expect(db.callsFor("subjects")).toEqual([]);
  });

  it("shows nothing to anyone who may not move the child: the office, or a teacher whose reach misses a Section", async () => {
    const office = setup(labels, ["pupils.admit", "pupils.details"]);
    expect(await previewMove("sunrise", PREVIEW)).toEqual({ ok: false, error: w.notAllowed });
    const partReach = setup({ ...labels, "rpc.sections_in_scope_list": { data: [SIX_B], error: null } });
    expect(await previewMove("sunrise", PREVIEW)).toEqual({ ok: false, error: w.notAllowed });
    const refused = setup({ "rpc.move_preview": { data: null, error: { code: "42501" } } });
    expect(await previewMove("sunrise", PREVIEW)).toEqual({ ok: false, error: w.notAllowed });
    expect([...previews(office), ...previews(partReach)]).toEqual([]);
    expect(previews(refused)).toHaveLength(1);
  });

  it("asks for the same day, Section and Class as the move itself before anything is sent", async () => {
    const db = setup(labels);
    expect(await previewMove("sunrise", { ...PREVIEW, firstDay: "2026-11-10" })).toEqual({ ok: false, error: w.past });
    expect(await previewMove("sunrise", { ...PREVIEW, toSectionId: "" })).toEqual({ ok: false, error: w.section });
    const otherClass = setup({ ...labels, "sections.select": { data: { ...SIX_A_ROW, class_level_id: id(11) }, error: null } });
    expect(await previewMove("sunrise", PREVIEW)).toEqual({ ok: false, error: w.sameClass });
    expect([...previews(db), ...previews(otherClass)]).toEqual([]);
  });

  it("says the database's refusal before anyone confirms: attendance already marked in 6-B on that day", async () => {
    setup({ "rpc.move_preview": { data: null, error: { code: "23514", hint: "place_would_strand_attendance" } } });
    expect(await previewMove("sunrise", PREVIEW)).toEqual({ ok: false, error: w.attendanceAfter });
  });

  it("says try again, never an empty list, when the answer or the names can't be read", async () => {
    setup({ "rpc.move_preview": { data: null, error: null } });
    expect(await previewMove("sunrise", PREVIEW)).toEqual({ ok: false, error: w.tryAgain });
    setup({ ...labels, "teaching_groups.select": { data: null, error: { code: "08006", message: "lost" } } });
    expect(await previewMove("sunrise", PREVIEW)).toEqual({ ok: false, error: w.tryAgain });
    // A group missing from the read would otherwise drop out of the list, which would then show fewer changes than the move makes.
    setup({ ...labels, "teaching_groups.select": { data: labels["teaching_groups.select"].data.slice(1), error: null } });
    expect(await previewMove("sunrise", PREVIEW)).toEqual({ ok: false, error: w.tryAgain });
    setup({ ...labels, "subjects.select": { data: [], error: null } });
    expect(await previewMove("sunrise", PREVIEW)).toEqual({ ok: false, error: w.tryAgain });
  });
});
