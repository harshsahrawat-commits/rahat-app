/**
 * The nightly checks behind "What the numbers show" on a child's memory page
 * (docs/memory.md; Harsh, 14 December 2026). Each check is fixed code, never a
 * model: it finds a pattern only with records that prove it, and the line is
 * worded from those numbers and dates alone, never with a reason. A pattern
 * the night's records no longer show is not returned, so the clock ends it and
 * its line disappears (child_patterns_record()).
 */

/** A published mark of the child, with its subject and the test's date. */
export type PatternMark = {
  id: string;
  subjectId: string;
  subjectName: string;
  on: string;
  obtained: number;
  max: number;
};

/** One day's attendance mark of the child. */
export type PatternDay = { id: string; day: string; status: string };

export type FoundPattern = {
  kind: "marks_falling" | "weekday_absence" | "long_absence";
  key: string;
  subject_id: string | null;
  facts: Record<string, unknown>;
  mark_ids: string[];
  attendance_ids: string[];
};

/** Six of the same weekday, four of them absent (the plan's check 8). */
const WEEKDAY_WINDOW = 6;
const WEEKDAY_ABSENT = 4;
/** Five school days in a row, about a school week. */
const LONG_ABSENCE_DAYS = 5;

const WEEKDAYS = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function weekdayOf(isoDay: string): number {
  return new Date(`${isoDay}T00:00:00Z`).getUTCDay();
}

/** Oldest first; rows of one date in a fixed order (by id), so the same records give the same answer every night. */
function byDate<T extends { id: string }>(rows: T[], on: (row: T) => string): T[] {
  const key = (row: T) => `${on(row)}\u0000${row.id}`;
  return [...rows].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
}

function marksFalling(marks: PatternMark[]): FoundPattern[] {
  const bySubject = new Map<string, PatternMark[]>();
  for (const m of marks) {
    if (!(m.max > 0)) continue;
    bySubject.set(m.subjectId, [...(bySubject.get(m.subjectId) ?? []), m]);
  }
  const found: FoundPattern[] = [];
  for (const [subjectId, rows] of [...bySubject].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const last = byDate(rows, (m) => m.on).slice(-3);
    if (last.length < 3) continue;
    const sameMax = last.every((m) => m.max === last[0].max);
    // The numbers the line shows: marks out of one total, or whole percents.
    // The fall is judged on those, so the line never shows two equal numbers.
    const shown = sameMax ? last.map((m) => m.obtained) : last.map((m) => Math.round((m.obtained / m.max) * 100));
    if (!(shown[0] > shown[1] && shown[1] > shown[2])) continue;
    found.push({
      kind: "marks_falling",
      key: `marks_falling:${subjectId}`,
      subject_id: subjectId,
      facts: {
        subject: last[0].subjectName,
        scores: shown,
        max: sameMax ? last[0].max : null,
        dates: last.map((m) => m.on),
      },
      mark_ids: last.map((m) => m.id),
      attendance_ids: [],
    });
  }
  return found;
}

/**
 * A weekday the child keeps missing. Days inside any run of five or more
 * absent days in a row, still going or over, are left out, so four weeks away
 * sick is one long-absence line, and no weekday lines once the child is back.
 */
function weekdayAbsence(days: PatternDay[], inLongRuns: ReadonlySet<string>): FoundPattern[] {
  const found: FoundPattern[] = [];
  const counted = days.filter((d) => !inLongRuns.has(d.id));
  for (let weekday = 0; weekday < 7; weekday += 1) {
    const last = byDate(counted.filter((d) => weekdayOf(d.day) === weekday), (d) => d.day).slice(-WEEKDAY_WINDOW);
    if (last.length < WEEKDAY_WINDOW) continue;
    const absent = last.filter((d) => d.status === "absent").length;
    if (absent < WEEKDAY_ABSENT) continue;
    found.push({
      kind: "weekday_absence",
      key: `weekday_absence:${weekday}`,
      subject_id: null,
      facts: { weekday, absent, of: WEEKDAY_WINDOW, dates: last.map((d) => d.day) },
      mark_ids: [],
      attendance_ids: last.map((d) => d.id),
    });
  }
  return found;
}

/** The days of every run of LONG_ABSENCE_DAYS or more absent days in a row, over or still going. */
function longRunDays(days: PatternDay[]): Set<string> {
  const inRuns = new Set<string>();
  let run: string[] = [];
  const close = () => {
    if (run.length >= LONG_ABSENCE_DAYS) run.forEach((id) => inRuns.add(id));
    run = [];
  };
  for (const d of byDate(days, (x) => x.day)) {
    if (d.status === "absent") run.push(d.id);
    else close();
  }
  close();
  return inRuns;
}

function longAbsence(days: PatternDay[]): FoundPattern[] {
  const run: PatternDay[] = [];
  for (const d of byDate(days, (x) => x.day).reverse()) {
    if (d.status !== "absent") break;
    run.unshift(d);
  }
  if (run.length < LONG_ABSENCE_DAYS) return [];
  return [
    {
      kind: "long_absence",
      key: "long_absence",
      subject_id: null,
      facts: { days: run.length, from: run[0].day, to: run[run.length - 1].day },
      mark_ids: [],
      attendance_ids: run.map((d) => d.id),
    },
  ];
}

/** Every pattern a child's published marks and attendance prove tonight. */
export function findPatterns(input: { marks: PatternMark[]; attendance: PatternDay[] }): FoundPattern[] {
  return [...marksFalling(input.marks), ...weekdayAbsence(input.attendance, longRunDays(input.attendance)), ...longAbsence(input.attendance)];
}

function shortDate(isoDay: string): string {
  const d = new Date(`${isoDay}T00:00:00Z`);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/** The pattern's line, from its numbers and dates alone. */
export function patternLine(pattern: Pick<FoundPattern, "kind" | "facts">, firstName: string): string {
  const f = pattern.facts as Record<string, unknown>;
  if (pattern.kind === "marks_falling") {
    const scores = f.scores as number[];
    const max = f.max as number | null;
    const shown = max === null ? scores.map((s) => `${s}%`).join(", ") : scores.join(", ") + (max === 100 ? "" : ` out of ${max}`);
    return `${f.subject} fell in each of ${firstName}'s last three tests: ${shown}`;
  }
  if (pattern.kind === "weekday_absence") {
    return `Absent on ${f.absent} of the last ${f.of} ${WEEKDAYS[f.weekday as number]}`;
  }
  return `Absent for the last ${f.days} school days, since ${shortDate(f.from as string)}`;
}
