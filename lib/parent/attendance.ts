/**
 * One attendance answer per day, for a parent.
 *
 * Since step 5a attendance is marked once a day on the child's Section, so the
 * database already holds one mark per child per day (migration 20261001120000).
 * The fold stays because a school may later take attendance more than once a
 * day, even period by period (docs/school-architecture.md, part 9), and a
 * parent is asking a different question from the teacher who marked them: was
 * my child in school?
 *
 * THE RULE: present in any mark that day counts as present for the day. After
 * that, a leave outranks a plain absence, because a leave is the school having
 * been told, and medical outranks approved because it is the more specific
 * thing to show a parent who sent the note. It is a product rule, stated once,
 * here, where a test pins it; the database function deliberately returns the
 * rows unfolded (20260921120000_parent_child_attendance.sql).
 */

export type AttendanceStatus =
  | "present"
  | "absent"
  | "approved_leave"
  | "medical_leave";

export type AttendanceDay = { day: string; status: AttendanceStatus };

/** Highest wins. */
const PRECEDENCE: Record<AttendanceStatus, number> = {
  present: 3,
  medical_leave: 2,
  approved_leave: 1,
  absent: 0,
};

function isStatus(value: unknown): value is AttendanceStatus {
  return typeof value === "string" && value in PRECEDENCE;
}

/**
 * Fold the day's rows into one row per day, newest first. A status this module
 * does not know is dropped rather than guessed at: a day the parent cannot be
 * told about truthfully is better absent from the list than mislabelled.
 */
export function collapseToDays(
  rows: ReadonlyArray<{ day: string; status: unknown }>,
): AttendanceDay[] {
  const byDay = new Map<string, AttendanceStatus>();
  for (const row of rows) {
    if (!isStatus(row.status)) continue;
    const held = byDay.get(row.day);
    if (held === undefined || PRECEDENCE[row.status] > PRECEDENCE[held]) {
      byDay.set(row.day, row.status);
    }
  }
  return [...byDay.entries()]
    .map(([day, status]) => ({ day, status }))
    .sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0));
}

/**
 * The academic years a child has attendance in, newest first. The year strings
 * are "2026-27", which sort correctly as text.
 */
export function yearsIn(
  rows: ReadonlyArray<{ academic_year: string | null }>,
): string[] {
  const years = new Set<string>();
  for (const row of rows) {
    if (row.academic_year) years.add(row.academic_year);
  }
  return [...years].sort().reverse();
}

/**
 * Which year to show: the one asked for when the child has it, otherwise the
 * newest. An unknown year is not an error — a bookmarked link from last year
 * should still open on something.
 */
export function pickYear(years: string[], requested: string | null): string | null {
  if (requested && years.includes(requested)) return requested;
  return years[0] ?? null;
}
