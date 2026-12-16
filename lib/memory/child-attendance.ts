/**
 * One child's attendance, for the page an attendance line on the child's
 * memory page opens (Harsh, 16 December 2026, answer (a): every line shows
 * its proof, and the class attendance page shows a whole Section one day at
 * a time, so "Absent on 4 of the last 6 Mondays" had nothing to open).
 *
 * It lists the child's marked days of one school year, newest first, month
 * by month, and marks the days the line counts. Both reads go through the
 * reader's own sign-in, so the database decides everything: the marks are
 * those attendance_read hands this reader (the child's Class teacher, the
 * staff whose ways in reach the Section, the admin; nobody else gets any),
 * and the line is there only while child_patterns_read shows it to them
 * (they read every mark behind it and have not hidden it). The line itself
 * is read only for those the child's page shows "What the numbers show" to
 * (readsChildMemory: the details rule for the child, or the admin), so a teacher
 * who reads the school's attendance but does not look after the child sees
 * the days and never the line. A failed read throws (readData; #75).
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { readData } from "@/lib/supabase/read-guard";
import { isAdminRole } from "@/lib/roles";
import { ATTENDANCE_STATUSES, type AttendanceStatus } from "@/lib/attendance/register";
import { dayWithWeekday } from "@/lib/school/dates";
import { CHILD_ATTENDANCE_COPY } from "@/lib/waiting/child-attendance";
import { patternLine, type FoundPattern } from "./patterns";

type Db = SupabaseClient<Database>;

/** The kinds of pattern line whose proof is attendance marks (lib/memory/patterns.ts). */
export const ATTENDANCE_LINE_KINDS = ["weekday_absence", "long_absence", "attendance_below_rule"] as const satisfies readonly FoundPattern["kind"][];

export function isAttendanceLine(kind: string): boolean {
  return (ATTENDANCE_LINE_KINDS as readonly string[]).includes(kind);
}

/** Where an attendance line on the child's page leads. */
export function childAttendanceHref(slug: string, studentId: string, patternId: string): string {
  return `/${encodeURIComponent(slug)}/students/${encodeURIComponent(studentId)}/attendance?line=${encodeURIComponent(patternId)}`;
}

export const CHILD_ATTENDANCE_PAGE_COPY = {
  heading: (first: string) => `${first}'s attendance`,
  back: (name: string) => `← ${name}`,
  backAria: (name: string) => `Back to ${name}`,
  lineIntro: "Rahat's line",
  lineHint: "The days this line counts are marked Counted.",
  counted: "Counted",
  lineGone: "This line is no longer shown on the child's page, so no days are marked.",
  hint: "Every day marked in the attendance register this school year that you can see, newest first.",
  none: (first: string) => `No days of ${first}'s attendance that you can see.`,
} as const;

export type AttendanceDayView = { day: string; words: string; status: string; absent: boolean; counted: boolean };
export type AttendanceMonthView = { key: string; label: string; days: AttendanceDayView[] };
export type ChildAttendanceView = {
  /** Null when the page was opened without a line; shown false when the line is no longer there for this reader. */
  line: { text: string; shown: boolean } | null;
  months: AttendanceMonthView[];
  /** How many days of each mark, only the kinds that happened. */
  totals: { label: string; count: number }[];
  /** The words for an empty list; null when there are days. */
  empty: string | null;
};

const MONTH = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

/** A year of one child's days is far below the API's thousand rows. */
const MOST_DAYS = 800;

/**
 * Whether the reader is shown the child's pattern lines on the child's page
 * (that page's memoryShown): the admin, or whoever the details rule
 * (pupils.details) reaches for this child (codes_for_child). A failed read
 * throws.
 */
export async function readsChildMemory(supabase: Db, schoolId: string, studentId: string, role: string): Promise<boolean> {
  if (isAdminRole(role)) return true;
  const codes = readData(await supabase.rpc("codes_for_child", { s: schoolId, p_student: studentId })) ?? [];
  return codes.includes("pupils.details");
}

export async function readChildAttendance(
  supabase: Db,
  schoolId: string,
  studentId: string,
  first: string,
  patternId: string | null,
  /** The reader's staff role (staff.role), for readsChildMemory. */
  role: string,
): Promise<ChildAttendanceView> {
  const asked = patternId && (await readsChildMemory(supabase, schoolId, studentId, role)) ? patternId : null;
  const [pattern, marks] = await Promise.all([
    asked
      ? supabase
          .from("child_patterns")
          .select("id, kind, facts, attendance_ids")
          .eq("school_id", schoolId)
          .eq("student_id", studentId)
          .eq("id", asked)
          .maybeSingle()
          .then(readData)
      : Promise.resolve(null),
    supabase
      .from("attendance")
      .select("id, day, status, session_id")
      .eq("school_id", schoolId)
      .eq("student_id", studentId)
      .order("day", { ascending: false })
      .limit(MOST_DAYS)
      .then(readData),
  ]);

  const line = pattern && isAttendanceLine(pattern.kind) ? pattern : null;
  const countedIds = new Set<string>(line?.attendance_ids ?? []);
  const rows = [...(marks ?? [])].sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0));

  // One school year: the one the line's newest day is in, or the newest mark's.
  const anchor = rows.find((r) => countedIds.has(r.id)) ?? rows[0];
  const shownRows = anchor ? rows.filter((r) => r.session_id === anchor.session_id || countedIds.has(r.id)) : [];

  const months: AttendanceMonthView[] = [];
  const totals = new Map<AttendanceStatus, number>();
  for (const r of shownRows) {
    const key = r.day.slice(0, 7);
    let month = months[months.length - 1];
    if (!month || month.key !== key) {
      month = { key, label: MONTH.format(new Date(`${key}-01T00:00:00Z`)), days: [] };
      months.push(month);
    }
    const status = (ATTENDANCE_STATUSES as readonly string[]).includes(r.status) ? (r.status as AttendanceStatus) : null;
    if (status) totals.set(status, (totals.get(status) ?? 0) + 1);
    month.days.push({
      day: r.day,
      words: dayWithWeekday(r.day) ?? r.day,
      status: status ? CHILD_ATTENDANCE_COPY.status[status] : r.status,
      absent: status === "absent",
      counted: countedIds.has(r.id),
    });
  }

  return {
    line: asked
      ? line
        ? { text: patternLine({ kind: line.kind as FoundPattern["kind"], facts: (line.facts ?? {}) as Record<string, unknown> }, first), shown: true }
        : { text: CHILD_ATTENDANCE_PAGE_COPY.lineGone, shown: false }
      : null,
    months,
    totals: ATTENDANCE_STATUSES.filter((s) => totals.has(s)).map((s) => ({ label: CHILD_ATTENDANCE_COPY.status[s], count: totals.get(s)! })),
    empty: months.length ? null : CHILD_ATTENDANCE_PAGE_COPY.none(first),
  };
}
