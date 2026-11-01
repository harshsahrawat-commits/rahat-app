// The "About the child" panel beside a remark being written (the owner, 30
// October 2026): plain facts that jog the teacher's memory and compare the
// child only with themselves, never with other children. These are the parts
// worked out from what the database hands back: the child's results grouped
// by year and subject, their attendance this year, and the stretches of
// three or more days away in a row; and the teacher's own notes about the
// child. Ordinary code, read by the pages in app/[school]/remarks; the
// database decides which results, days and notes the teacher may see.

import type { AttendanceStatus } from "@/lib/attendance/register";
import { splitNotes, type NoteRow, type NoteView } from "@/components/memory/note-views";

/** One published test of the child's, as remark_child_results() gives it. */
export type ResultRow = {
  test_id: string;
  test_name: string;
  subject: string;
  conducted_on: string | null;
  max_marks: number;
  obtained_marks: number | null;
  status: string;
  session_name: string;
  term_name: string | null;
};

export type ResultTest = {
  id: string;
  name: string;
  conductedOn: string | null;
  maxMarks: number;
  /** The mark, or null when the child was absent or had none. */
  obtained: number | null;
  absent: boolean;
};

export type ResultYear = {
  session: string;
  subjects: { subject: string; tests: ResultTest[] }[];
};

/**
 * The results by year, newest year first (the order the database gives),
 * then by subject in alphabetical order, each subject's tests oldest first,
 * so a row reads as the year went.
 */
export function resultsByYear(rows: readonly ResultRow[]): ResultYear[] {
  const years: ResultYear[] = [];
  for (const r of rows) {
    let year = years.find((y) => y.session === r.session_name);
    if (!year) {
      year = { session: r.session_name, subjects: [] };
      years.push(year);
    }
    let subject = year.subjects.find((s) => s.subject === r.subject);
    if (!subject) {
      subject = { subject: r.subject, tests: [] };
      year.subjects.push(subject);
    }
    subject.tests.push({
      id: r.test_id,
      name: r.test_name,
      conductedOn: r.conducted_on,
      maxMarks: Number(r.max_marks),
      obtained: r.obtained_marks === null ? null : Number(r.obtained_marks),
      absent: r.status === "absent",
    });
  }
  for (const y of years) {
    y.subjects.sort((a, b) => a.subject.localeCompare(b.subject, "en"));
    for (const s of y.subjects) {
      s.tests.sort((a, b) => (a.conductedOn ?? "").localeCompare(b.conductedOn ?? "") || a.name.localeCompare(b.name, "en", { numeric: true }));
    }
  }
  return years;
}

/** One day of the register for the child. */
export type AttendanceDay = { day: string; status: AttendanceStatus };

export type AttendanceSummary = {
  present: number;
  absent: number;
  onLeave: number;
  /** Runs of three or more marked days away in a row, newest first. */
  stretches: AbsenceStretch[];
};

export type AbsenceStretch = { from: string; to: string; days: number };

/** The fewest days away in a row that the panel names as a stretch (the owner, 30 October 2026). */
export const STRETCH_DAYS = 3;

/**
 * The child's days this year, counted, with the stretches away. A stretch is
 * counted in days the register was taken, so a weekend or a holiday between
 * two days away does not break it, and a day on leave or present does. The
 * school's calendar, when it comes, changes nothing here: a day with no
 * register is never a day away.
 */
export function summariseAttendance(days: readonly AttendanceDay[]): AttendanceSummary {
  const sorted = [...days].sort((a, b) => a.day.localeCompare(b.day));
  let present = 0;
  let absent = 0;
  let onLeave = 0;
  const stretches: AbsenceStretch[] = [];
  let run: AttendanceDay[] = [];
  const close = () => {
    if (run.length >= STRETCH_DAYS) stretches.push({ from: run[0].day, to: run[run.length - 1].day, days: run.length });
    run = [];
  };
  for (const d of sorted) {
    if (d.status === "absent") {
      absent += 1;
      run.push(d);
      continue;
    }
    close();
    if (d.status === "present") present += 1;
    else onLeave += 1;
  }
  close();
  return { present, absent, onLeave, stretches: stretches.reverse() };
}

/**
 * The teacher's own notes about the child (the memory plan's Q4, the owner,
 * 30 October 2026): the teacher's own diary entries about the child that
 * are still true, newest first, as memory_about() gives them. The notes on
 * the child's record are left out, as other teachers' remarks are, so that a
 * colleague's view does not sway the remark.
 */
export function ownNotes(rows: readonly NoteRow[]): NoteView[] {
  return splitNotes(rows).yours;
}
