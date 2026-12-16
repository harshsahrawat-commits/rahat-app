import { describe, expect, it } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { CHILD_ATTENDANCE_PAGE_COPY as COPY, childAttendanceHref, readChildAttendance } from "./child-attendance";

// One child's attendance, opened from an attendance line on the child's
// memory page (Harsh, 16 December 2026, answer (a)). Which marks a reader
// gets is the database's rule (attendance_read, and child_patterns_read for
// the line: supabase/rls.integration.test.ts); this lists what it hands back
// and marks the days the line counts.

const SCHOOL = "school-1";
const AARAV = "aarav";
const SESSION = "session-2026";

/** Aarav's marks in 3-A: six Mondays from 9 Nov to 14 Dec, four of them absent, and Tuesday 10 Nov, absent too. */
const MONDAYS = [
  { id: "m1", day: "2026-11-09", status: "absent", session_id: SESSION },
  { id: "t1", day: "2026-11-10", status: "absent", session_id: SESSION },
  { id: "m2", day: "2026-11-16", status: "present", session_id: SESSION },
  { id: "m3", day: "2026-11-23", status: "absent", session_id: SESSION },
  { id: "m4", day: "2026-11-30", status: "present", session_id: SESSION },
  { id: "m5", day: "2026-12-07", status: "absent", session_id: SESSION },
  { id: "m6", day: "2026-12-14", status: "absent", session_id: SESSION },
];
const MONDAYS_LINE = {
  id: "p-mondays",
  kind: "weekday_absence",
  facts: { weekday: 1, absent: 4, of: 6, dates: ["2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30", "2026-12-07", "2026-12-14"] },
  attendance_ids: ["m1", "m2", "m3", "m4", "m5", "m6"],
};

function counted(view: Awaited<ReturnType<typeof readChildAttendance>>) {
  return view.months.flatMap((m) => m.days).filter((d) => d.counted).map((d) => d.day);
}

describe("Aarav's attendance, opened from a line on his page", () => {
  it("Check 1: Mrs Sharma taps 'Absent on 4 of the last 6 Mondays' and sees Aarav's marked days, newest first, with the six Mondays from 9 Nov to 14 Dec marked as the days the line counts", async () => {
    const supabase = createMockSupabase({
      responses: { "rpc.codes_for_child": { data: ["pupils.details", "attendance.see"] }, "child_patterns.select": { data: MONDAYS_LINE }, "attendance.select": { data: [...MONDAYS].reverse() } },
    });

    const view = await readChildAttendance(supabase as never, SCHOOL, AARAV, "Aarav", "p-mondays", "teacher");

    expect(view.line).toEqual({ text: "Absent on 4 of the last 6 Mondays", shown: true });
    expect(view.months.map((m) => m.label)).toEqual(["December 2026", "November 2026"]);
    expect(view.months[0]!.days.map((d) => d.words)).toEqual(["Monday, 14 December 2026", "Monday, 7 December 2026"]);
    expect(view.months[0]!.days[0]!.status).toBe("Absent");
    expect(counted(view)).toEqual(["2026-12-14", "2026-12-07", "2026-11-30", "2026-11-23", "2026-11-16", "2026-11-09"]);
    expect(supabase.callsFor("attendance")).toContainEqual(expect.objectContaining({ method: "eq", args: ["student_id", AARAV] }));
    expect(supabase.callsFor("child_patterns")).toContainEqual(expect.objectContaining({ method: "eq", args: ["id", "p-mondays"] }));
  });

  it("Check 2: Tuesday 10 Nov, when Aarav was also absent, is listed but not marked as counted", async () => {
    const supabase = createMockSupabase({ responses: { "rpc.codes_for_child": { data: ["pupils.details", "attendance.see"] }, "child_patterns.select": { data: MONDAYS_LINE }, "attendance.select": { data: MONDAYS } } });

    const view = await readChildAttendance(supabase as never, SCHOOL, AARAV, "Aarav", "p-mondays", "teacher");

    const tuesday = view.months.flatMap((m) => m.days).find((d) => d.day === "2026-11-10");
    expect(tuesday).toEqual({ day: "2026-11-10", words: "Tuesday, 10 November 2026", status: "Absent", absent: true, counted: false });
  });

  it("Check 3: 'Absent for the last 5 school days' opens the same list with its own five days marked", async () => {
    const days = ["2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12"].map((day, i) => ({ id: `d${i}`, day, status: "absent", session_id: SESSION }));
    const supabase = createMockSupabase({
      responses: {
        "rpc.codes_for_child": { data: ["pupils.details"] },
        "child_patterns.select": { data: { id: "p-long", kind: "long_absence", facts: { days: 5, from: "2026-12-08", to: "2026-12-12" }, attendance_ids: days.map((d) => d.id) } },
        "attendance.select": { data: [{ id: "d-before", day: "2026-12-07", status: "present", session_id: SESSION }, ...days] },
      },
    });

    const view = await readChildAttendance(supabase as never, SCHOOL, AARAV, "Aarav", "p-long", "teacher");

    expect(view.line?.text).toBe("Absent for the last 5 school days, since 8 Dec");
    expect(counted(view)).toEqual(["2026-12-12", "2026-12-11", "2026-12-10", "2026-12-09", "2026-12-08"]);
  });

  it("Check 3: the line under the attendance rule marks every day it counts, and the totals say how many of each", async () => {
    const supabase = createMockSupabase({
      responses: {
        "rpc.codes_for_child": { data: ["pupils.details"] },
        "child_patterns.select": {
          data: { id: "p-rule", kind: "attendance_below_rule", facts: { rule_id: "r", min_percent: 75, percent: 50, present: 2, marked: 4, until: "2026-12-14" }, attendance_ids: ["m3", "m4", "m5", "m6"] },
        },
        "attendance.select": { data: MONDAYS.slice(3) },
      },
    });

    const view = await readChildAttendance(supabase as never, SCHOOL, AARAV, "Aarav", "p-rule", "teacher");

    expect(counted(view)).toEqual(["2026-12-14", "2026-12-07", "2026-11-30", "2026-11-23"]);
    expect(view.totals).toEqual([
      { label: "Present", count: 1 },
      { label: "Absent", count: 3 },
    ]);
  });

  it("Check 4: a member of staff the database hands none of Aarav's marks, Mr Rao who teaches Maths to 5-B only, sees no days and is told so", async () => {
    const supabase = createMockSupabase({ responses: { "rpc.codes_for_child": { data: ["pupils.details", "attendance.see"] }, "child_patterns.select": { data: null }, "attendance.select": { data: [] } } });

    const view = await readChildAttendance(supabase as never, SCHOOL, AARAV, "Aarav", "p-mondays", "teacher");

    expect(view.months).toEqual([]);
    expect(view.empty).toBe(COPY.none("Aarav"));
  });

  it("Check 5: a line that has since ended or that Mrs Sharma hid still opens Aarav's days, says the line is no longer shown, and marks nothing", async () => {
    const supabase = createMockSupabase({ responses: { "rpc.codes_for_child": { data: ["pupils.details", "attendance.see"] }, "child_patterns.select": { data: null }, "attendance.select": { data: MONDAYS } } });

    const view = await readChildAttendance(supabase as never, SCHOOL, AARAV, "Aarav", "p-mondays", "teacher");

    expect(view.line).toEqual({ text: COPY.lineGone, shown: false });
    expect(view.months.flatMap((m) => m.days)).toHaveLength(7);
    expect(counted(view)).toEqual([]);
  });

  it("opened without a line, lists Aarav's days of the school year of his newest mark, and leaves an older year's out", async () => {
    const supabase = createMockSupabase({
      responses: { "attendance.select": { data: [{ id: "old", day: "2026-03-20", status: "absent", session_id: "session-2025" }, ...MONDAYS] } },
    });

    const view = await readChildAttendance(supabase as never, SCHOOL, AARAV, "Aarav", null, "teacher");

    expect(view.line).toBeNull();
    expect(view.months.flatMap((m) => m.days).map((d) => d.day)).not.toContain("2026-03-20");
    expect(supabase.callsFor("child_patterns")).toEqual([]);
  });

  it("Sunita, who reads 3-A's attendance but does not look after Aarav, opening his attendance with the Mondays line in the address sees his days and never the line, as on his page", async () => {
    const supabase = createMockSupabase({ responses: { "rpc.codes_for_child": { data: ["attendance.see"] }, "child_patterns.select": { data: MONDAYS_LINE }, "attendance.select": { data: MONDAYS } } });

    const view = await readChildAttendance(supabase as never, SCHOOL, AARAV, "Aarav", "p-mondays", "teacher");

    expect(view.line).toBeNull();
    expect(counted(view)).toEqual([]);
    expect(view.months.flatMap((m) => m.days)).toHaveLength(7);
    expect(supabase.callsFor("child_patterns")).toEqual([]);
  });

  it("Mrs Iyer, the admin, opening Aarav's attendance from the Mondays line sees the line, without the details rule being asked", async () => {
    const supabase = createMockSupabase({ responses: { "child_patterns.select": { data: MONDAYS_LINE }, "attendance.select": { data: MONDAYS } } });

    const view = await readChildAttendance(supabase as never, SCHOOL, AARAV, "Aarav", "p-mondays", "admin");

    expect(view.line).toEqual({ text: "Absent on 4 of the last 6 Mondays", shown: true });
    expect(supabase.callsFor("rpc.codes_for_child")).toEqual([]);
  });

  it("asks the details rule about Aarav himself in his school", async () => {
    const supabase = createMockSupabase({ responses: { "rpc.codes_for_child": { data: ["pupils.details"] }, "child_patterns.select": { data: MONDAYS_LINE }, "attendance.select": { data: MONDAYS } } });

    await readChildAttendance(supabase as never, SCHOOL, AARAV, "Aarav", "p-mondays", "teacher");

    expect(supabase.callsFor("rpc.codes_for_child").map((c) => c.args[0])).toEqual([{ s: SCHOOL, p_student: AARAV }]);
  });

  it("links an attendance line to Aarav's attendance with the line named", () => {
    expect(childAttendanceHref("nextgen", AARAV, "p-mondays")).toBe("/nextgen/students/aarav/attendance?line=p-mondays");
  });
});
