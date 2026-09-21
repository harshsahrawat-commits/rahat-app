import { getAttendanceSummary } from "@/lib/analysis-trajectory";
import { formatDate } from "@/lib/dates";
import type { AttendanceDay, AttendanceStatus } from "@/lib/parent/attendance";
import { PARENT_COPY } from "./copy";

/**
 * Everything the attendance section DECIDES, as plain functions — the same
 * split, for the same reason, as parent-view.ts: a component cannot be imported
 * into a test in this repo, so a rule that lives inside one is a rule nothing
 * checks.
 *
 * THE SECTION IS DRAWN AS A REGISTER, month by month, because that is the
 * object a parent already knows: the page in the class teacher's book with a
 * mark against each day. A percentage answers "how much"; the register also
 * answers "which days", which is the question a parent actually arrives with.
 * The counts are the staff side's own (`getAttendanceSummary`), so the two
 * dashboards can never disagree about a child's year.
 */

/** What GET /api/parent/children/[studentId]/attendance returns. */
export type ChildAttendance = {
  year: string | null;
  years: string[];
  days: AttendanceDay[];
};

export type RegisterCell = {
  /** YYYY-MM-DD. */
  date: string;
  dayOfMonth: number;
  /** Null for a day nobody marked: a Sunday, a holiday, a day not yet reached. */
  status: AttendanceStatus | null;
  /** The whole cell in words, for a screen reader: "3 Sep 2026: Absent". */
  spoken: string;
};

export type RegisterMonth = {
  /** YYYY-MM, unique within a year's register. */
  key: string;
  /** "September 2026". */
  label: string;
  present: number;
  marked: number;
  /** Monday-first weeks of seven; null pads the days outside the month. */
  weeks: Array<Array<RegisterCell | null>>;
};

export type AttendanceView =
  | { kind: "none" }
  | {
      kind: "register";
      marked: number;
      present: number;
      /** The three kinds of day away, and only the ones that happened. */
      away: Array<{ label: string; count: number }>;
      /** Newest month first. */
      months: RegisterMonth[];
      recentAbsences: Array<{ date: string; day: string; reason: string }>;
    };

const STATUS_LABEL: Record<AttendanceStatus, string> = {
  present: PARENT_COPY.attendance.status.present,
  absent: PARENT_COPY.attendance.status.absent,
  approved_leave: PARENT_COPY.attendance.status.approvedLeave,
  medical_leave: PARENT_COPY.attendance.status.medicalLeave,
};

/**
 * How many months open by default; earlier ones wait behind one button.
 *
 * WHOLE ROWS ONLY. The register lays out as many months across as the screen
 * has room for, so a fixed number leaves one month stranded on a row of its own
 * at whichever width does not divide it. The component measures how many fit
 * and asks here: one full row on a wide screen, two rows of two on a laptop or
 * tablet, and three months stacked on a phone, where every extra month is
 * another screen of scrolling before the list of absences.
 */
export function monthsShownFirst(columns: number): number {
  if (columns >= 3) return columns;
  if (columns === 2) return 4;
  return 3;
}

export function statusLabel(status: AttendanceStatus | null): string {
  return status === null ? PARENT_COPY.attendance.status.unmarked : STATUS_LABEL[status];
}

export function attendanceView(days: AttendanceDay[]): AttendanceView {
  if (days.length === 0) return { kind: "none" };

  // The staff rollup keys rows by student; a parent's rows are one child's
  // already, so they all carry the same stand-in id.
  const summary = getAttendanceSummary(
    days.map((d) => ({ day: d.day, status: d.status, student_id: "child" })),
    "child",
  );

  const away = [
    { label: STATUS_LABEL.absent, count: summary.absent },
    { label: STATUS_LABEL.approved_leave, count: summary.approvedLeave },
    { label: STATUS_LABEL.medical_leave, count: summary.medicalLeave },
  ].filter((entry) => entry.count > 0);

  return {
    kind: "register",
    marked: summary.totalDays,
    present: summary.present,
    away,
    months: registerMonths(days),
    recentAbsences: summary.recentAbsences.map((a) => ({
      date: a.day,
      day: formatDate(a.day),
      reason: STATUS_LABEL[a.status],
    })),
  };
}

/**
 * One calendar per month that has a marked day, newest first.
 *
 * All arithmetic is in UTC on purpose. A `day` is a calendar date with no time
 * in it; reading it through the viewer's timezone would slide the first of the
 * month into the previous month for anyone west of Greenwich.
 */
export function registerMonths(days: AttendanceDay[]): RegisterMonth[] {
  const byDate = new Map(days.map((d) => [d.day, d.status]));
  const monthKeys = [...new Set(days.map((d) => d.day.slice(0, 7)))].sort().reverse();

  return monthKeys.map((key) => {
    const year = Number(key.slice(0, 4));
    const month = Number(key.slice(5, 7)) - 1;
    const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    // getUTCDay(): Sunday is 0. A school week starts on Monday.
    const lead = (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7;

    // Built with fill() rather than the Array "from" helper: the data-path
    // guard in parent-view.test.ts scans this folder's source for the query
    // builder's call, comments included, and that helper spells the same way.
    const slots: Array<RegisterCell | null> = new Array<null>(lead).fill(null);
    let present = 0;
    let marked = 0;

    for (let dayOfMonth = 1; dayOfMonth <= daysInMonth; dayOfMonth++) {
      const date = `${key}-${String(dayOfMonth).padStart(2, "0")}`;
      const status = byDate.get(date) ?? null;
      if (status !== null) marked += 1;
      if (status === "present") present += 1;
      slots.push({
        date,
        dayOfMonth,
        status,
        spoken: `${formatDate(date)}: ${statusLabel(status)}`,
      });
    }
    while (slots.length % 7 !== 0) slots.push(null);

    const weeks: Array<Array<RegisterCell | null>> = [];
    for (let i = 0; i < slots.length; i += 7) weeks.push(slots.slice(i, i + 7));

    return {
      key,
      label: new Intl.DateTimeFormat("en-IN", {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      }).format(new Date(Date.UTC(year, month, 1))),
      present,
      marked,
      weeks,
    };
  });
}
