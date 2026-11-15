import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultKind } from "@/lib/permissions/catalogue";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * Taking attendance, with Supabase and "who is asking" mocked. The database's
 * own rules (only a teacher writes, the seven days, who marked it, the child
 * placed that day) are proven in the tenant-isolation suite; here: the checks
 * that come first, what is written (never who marked it, never a note with a
 * tap), the ledger, the refusals in words, and "couldn't reach" for a failed
 * read (#142).
 */

const { mockStaffForAction, mockRevalidatePath, mockRecordEvent, mockToday } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockRecordEvent: vi.fn(),
  mockToday: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/events", () => ({ recordEvent: mockRecordEvent }));
vi.mock("@/lib/attendance/register", async (actual) => ({
  ...(await actual<typeof import("@/lib/attendance/register")>()),
  todayInIndia: mockToday,
}));

import { markAttendance, saveAttendanceNote, takeBackAttendanceMark } from "./attendance";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const SECTION = id(2);
const CHILD = id(3);
const SESSION = id(4);
const STAFF = id(5);
const TODAY = "2026-10-08";
const COULDNT_REACH = "Couldn't reach Rahat just now. Try again.";

/** "Who is asking" on one of Rahat's default kinds, with that kind's codes (#64). */
function setup(responses: MockResponses = {}, role = "teacher") {
  const supabase = createMockSupabase({ user: { id: "user-1" }, responses });
  const codes = defaultKind(role)?.codes ?? [];
  mockStaffForAction.mockResolvedValue({
    ok: true,
    actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: STAFF, role, fullName: "Neeta Teacher", codes },
  });
  return supabase;
}

function callsOf(supabase: ReturnType<typeof setup>, table: string, method: string): CallRecord[] {
  return supabase.callsFor(table).filter((c) => c.method === method);
}

const placed = { "enrollments.select": { data: { session_id: SESSION } } };
const mark = (over: Partial<{ day: string; status: string; studentId: string; sectionId: string }> = {}) =>
  markAttendance("sunrise", { sectionId: SECTION, studentId: CHILD, day: TODAY, status: "present", ...over });

beforeEach(() => {
  vi.clearAllMocks();
  mockToday.mockReturnValue(TODAY);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("markAttendance", () => {
  it("records the child's mark in the school from the address, and never says who marked it", async () => {
    const supabase = setup({ ...placed, "attendance.upsert": { data: { id: "mark-1" } } });
    expect(await mark({ status: "absent" })).toEqual({ ok: true, markId: "mark-1" });
    expect(mockStaffForAction).toHaveBeenCalledWith("sunrise");
    const upsert = callsOf(supabase, "attendance", "upsert")[0]!;
    expect(upsert.args[0]).toEqual({
      school_id: SCHOOL,
      section_id: SECTION,
      session_id: SESSION,
      student_id: CHILD,
      day: TODAY,
      status: "absent",
    });
    expect(upsert.args[1]).toEqual({ onConflict: "student_id,day,slot" });
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({
      schoolId: SCHOOL,
      actorId: STAFF,
      entityType: "attendance",
      entityId: "mark-1",
      action: "attendance.recorded",
      payload: { section_id: SECTION, student_id: CHILD, day: TODAY },
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("checks the child was in this class on that day, in this school", async () => {
    const supabase = setup(placed);
    await mark({ day: "2026-10-03" });
    const filters = supabase.callsFor("enrollments").map((c) => [c.method, ...c.args]);
    expect(filters).toEqual(
      expect.arrayContaining([
        ["eq", "school_id", SCHOOL],
        ["eq", "section_id", SECTION],
        ["eq", "student_id", CHILD],
        ["lte", "valid_from", "2026-10-03"],
        ["or", "valid_to.is.null,valid_to.gte.2026-10-03"],
      ]),
    );
  });

  it("lets only those who hold the tick take attendance: by default not the principal, office, counsellor or admin", async () => {
    for (const role of ["principal", "office", "counselor", "admin", "custom"]) {
      const supabase = setup(placed, role);
      expect(await mark(), role).toEqual({ ok: false, error: "You don't take this class's attendance." });
      // Only asked whether they cover this register today (#718); nothing read or written.
      expect(supabase.calls.map((c) => c.table), role).toEqual(["rpc.registers_i_cover"]);
      // An earlier day is refused without asking.
      const earlier = setup(placed, role);
      expect(await mark({ day: "2026-10-07" }), role).toEqual({ ok: false, error: "You don't take this class's attendance." });
      expect(earlier.calls, role).toHaveLength(0);
    }
  });

  it("lets whoever said I'll do it on a cover request mark that register today, and only that one (#718)", async () => {
    const covering = { "rpc.registers_i_cover": { data: [{ section_id: SECTION, day: TODAY }] } };
    const supabase = setup({ ...covering, ...placed, "attendance.upsert": { data: { id: "mark-1" } } }, "principal");
    expect(await mark()).toEqual({ ok: true, markId: "mark-1" });
    expect(callsOf(supabase, "attendance", "upsert")).toHaveLength(1);
    setup({ ...covering, ...placed }, "principal");
    expect(await mark({ sectionId: id(9) })).toEqual({ ok: false, error: "You don't take this class's attendance." });
    setup({ "rpc.registers_i_cover": { data: [{ section_id: SECTION, day: "2026-10-07" }] }, ...placed }, "principal");
    expect(await mark()).toEqual({ ok: false, error: "You don't take this class's attendance." });
    setup({ "rpc.registers_i_cover": { error: { message: "down" } } }, "principal");
    expect(await mark()).toEqual({ ok: false, error: COULDNT_REACH });
  });

  it("changes today and the six days before it, nothing older and nothing still to come", async () => {
    setup(placed);
    expect(await mark({ day: "2026-10-02" })).toEqual({ ok: true, markId: null });
    expect(await mark({ day: "2026-10-01" })).toEqual({ ok: false, error: "Attendance older than 7 days can't be changed." });
    expect(await mark({ day: "2026-10-09" })).toEqual({
      ok: false,
      error: "Attendance can't be taken for a day that hasn't come yet.",
    });
  });

  it("checks the form before asking anything", async () => {
    setup(placed);
    expect(await mark({ status: "half_day" })).toMatchObject({ ok: false });
    expect(await mark({ day: "2026-02-30" })).toEqual({ ok: false, error: "That date doesn't look right." });
    expect(await mark({ studentId: "not-an-id" })).toMatchObject({ ok: false });
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });

  it("answers a failed read with try again, and a child not in the class plainly (#142)", async () => {
    let supabase = setup({ "enrollments.select": { error: { code: "08006", message: "connection failure" } } });
    expect(await mark()).toEqual({ ok: false, error: COULDNT_REACH });
    expect(callsOf(supabase, "attendance", "upsert")).toHaveLength(0);
    supabase = setup({ "enrollments.select": { data: null } });
    expect(await mark()).toEqual({ ok: false, error: "That child wasn't in this class on that day." });
    expect(callsOf(supabase, "attendance", "upsert")).toHaveLength(0);
    mockStaffForAction.mockResolvedValueOnce({ ok: false, refusal: "try_again" });
    expect(await mark()).toEqual({ ok: false, error: COULDNT_REACH });
  });

  it("puts the database's refusals into words", async () => {
    const cases: [object, string][] = [
      [{ code: "23514", hint: "attendance_locked" }, "Attendance older than 7 days can't be changed."],
      [{ code: "23514", hint: "attendance_future" }, "Attendance can't be taken for a day that hasn't come yet."],
      [{ code: "23514", hint: "attendance_needs_place" }, "That child wasn't in this class on that day."],
      [{ code: "42501", message: "new row violates row-level security policy" }, "You don't take this class's attendance."],
      [{ code: "XX000", message: "something else" }, "Couldn't save. Try again."],
    ];
    for (const [error, words] of cases) {
      setup({ ...placed, "attendance.upsert": { error } });
      expect(await mark(), JSON.stringify(error)).toEqual({ ok: false, error: words });
    }
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });
});

describe("saveAttendanceNote", () => {
  const note = (text: string, day = TODAY) =>
    saveAttendanceNote("sunrise", { sectionId: SECTION, studentId: CHILD, day, note: text });

  it("saves the note on the child's mark for that day only", async () => {
    const supabase = setup({ "attendance.update": { data: [{ id: "mark-1" }] } });
    expect(await note("  Came   at 10 ")).toEqual({ ok: true });
    const calls = supabase.callsFor("attendance");
    expect(calls[0]).toMatchObject({ method: "update", args: [{ notes: "Came at 10" }] });
    expect(calls.map((c) => [c.method, ...c.args])).toEqual(
      expect.arrayContaining([
        ["eq", "school_id", SCHOOL],
        ["eq", "section_id", SECTION],
        ["eq", "student_id", CHILD],
        ["eq", "day", TODAY],
      ]),
    );
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "attendance.note_saved", entityId: "mark-1" });
  });

  it("removes a note saved empty", async () => {
    const supabase = setup({ "attendance.update": { data: [{ id: "mark-1" }] } });
    expect(await note("   ")).toEqual({ ok: true });
    expect(callsOf(supabase, "attendance", "update")[0]!.args[0]).toEqual({ notes: null });
  });

  it("asks for the mark first, refuses a long note, and keeps to the seven days", async () => {
    setup({ "attendance.update": { data: [] } });
    expect(await note("Came at 10")).toEqual({ ok: false, error: "Mark the child first, then add a note." });
    expect(await note("x".repeat(501))).toEqual({ ok: false, error: "Keep the note under 500 characters." });
    expect(await note("Came at 10", "2026-09-30")).toEqual({ ok: false, error: "Attendance older than 7 days can't be changed." });
  });

  it("lets only a teacher write a note, or someone covering the register today", async () => {
    const supabase = setup({}, "principal");
    expect(await note("Came at 10")).toEqual({ ok: false, error: "You don't take this class's attendance." });
    expect(supabase.calls.map((c) => c.table)).toEqual(["rpc.registers_i_cover"]);
  });
});

describe("takeBackAttendanceMark", () => {
  const MARK = id(9);
  const takeBack = (over: Partial<{ markId: string }> = {}) => takeBackAttendanceMark("sunrise", { markId: MARK, ...over });

  it("asks the database to take back the person's own fresh mark, and keeps it in the ledger", async () => {
    const supabase = setup({
      "rpc.take_back_attendance_mark": { data: { outcome: "taken_back", section_id: SECTION, student_id: CHILD, day: TODAY } },
    });
    expect(await takeBack()).toEqual({ ok: true, outcome: "taken_back" });
    expect(supabase.callsFor("rpc.take_back_attendance_mark")[0]!.args[0]).toEqual({ p_mark: MARK });
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({
      schoolId: SCHOOL,
      actorId: STAFF,
      entityType: "attendance",
      entityId: MARK,
      action: "attendance.taken_back",
      payload: { section_id: SECTION, student_id: CHILD, day: TODAY },
    });
    expect(mockRevalidatePath).toHaveBeenCalled();
  });

  it("answers changed since for a mark the database left as it is, or one already gone, and records nothing", async () => {
    for (const outcome of ["changed_since", "gone"]) {
      vi.clearAllMocks();
      setup({ "rpc.take_back_attendance_mark": { data: { outcome } } });
      expect(await takeBack()).toEqual({ ok: true, outcome: "changed_since" });
      expect(mockRecordEvent).not.toHaveBeenCalled();
    }
  });

  it("checks the form and the tick first, and puts the database's refusals into words", async () => {
    const principal = setup({}, "principal");
    expect(await takeBack()).toEqual({ ok: false, error: "You don't take this class's attendance." });
    expect(principal.calls.map((c) => c.table)).toEqual(["rpc.registers_i_cover"]);
    expect(await takeBack({ markId: "nope" })).toMatchObject({ ok: false });
    const refusals: [string, string][] = [
      ["attendance_take_back_closed", "A mark can be taken back only in the half hour after it was made."],
      ["attendance_locked", "Attendance older than 7 days can't be changed."],
      ["attendance_not_yours", "You don't take this class's attendance."],
    ];
    for (const [hint, words] of refusals) {
      setup({ "rpc.take_back_attendance_mark": { data: null, error: { code: "P0001", hint, message: "x" } } });
      expect(await takeBack(), hint).toEqual({ ok: false, error: words });
    }
  });

  it("lets whoever covers a register today ask the database, which checks the mark is in it (#718)", async () => {
    const covering = setup({
      "rpc.registers_i_cover": { data: [{ section_id: SECTION, day: TODAY }] },
      "rpc.take_back_attendance_mark": { data: { outcome: "taken_back", section_id: SECTION, student_id: CHILD, day: TODAY } },
    }, "principal");
    expect(await takeBack()).toEqual({ ok: true, outcome: "taken_back" });
    expect(covering.callsFor("rpc.take_back_attendance_mark")[0]!.args[0]).toEqual({ p_mark: MARK });
    setup({
      "rpc.registers_i_cover": { data: [{ section_id: SECTION, day: TODAY }] },
      "rpc.take_back_attendance_mark": { data: null, error: { code: "42501", hint: "attendance_not_yours", message: "x" } },
    }, "principal");
    expect(await takeBack()).toEqual({ ok: false, error: "You don't take this class's attendance." });
    const down = setup({ "rpc.registers_i_cover": { error: { message: "down" } } }, "principal");
    expect(await takeBack()).toEqual({ ok: false, error: COULDNT_REACH });
    expect(down.callsFor("rpc.take_back_attendance_mark")).toHaveLength(0);
  });
});
