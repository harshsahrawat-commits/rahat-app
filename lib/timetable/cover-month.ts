/**
 * The principal's "Substitutions this month" (docs/timetable.md, "Substitutions this
 * month"; the owner's decision 8a of 15 November 2026: Rahat counts covers
 * per teacher each month for the principal, and pay stays outside Rahat).
 * A count per teacher, never the covers one by one: the principal sees the
 * whole school as numbers and does not watch a teacher's work item by item
 * (the owner's product rule).
 *
 * The covers counted are those that stand and whose lesson the school
 * teaches on the cover's day (lib/timetable/cover-count.ts, #868), confirmed
 * for any day of the month, the days still to come included, as Rahat's
 * "fewest covers this month" counts them.
 *
 * Pure: no Supabase, no React, so it is tested alone; the reads are in
 * app/[school]/cover/month-read.ts.
 */

import type { CoverKind } from "./suggest";

/** A counted cover: who covers, on which day, and how. */
export type MonthCover = { staffId: string; onDate: string; kind: CoverKind };

/** One teacher's covers in the month. */
export type TeacherCovers = {
  staffId: string;
  name: string;
  covers: number;
  /** Of them, the lessons they teach in the absent teacher's place; the rest they sit with the class. */
  substitute: number;
  /** Of them, those on a day after today, still to come. */
  ahead: number;
};

export type CoverMonth = {
  /** The month's first day, "YYYY-MM-01". */
  month: string;
  covers: number;
  /** Of them, those on a day after today. */
  ahead: number;
  /** Each teacher with a cover in the month: the most covers first, then by name, anyone whose name could not be read last. */
  teachers: TeacherCovers[];
};

/** The month's covers counted per teacher. `names` gives each member of staff's name, past staff included. */
export function coverMonth(month: string, covers: readonly MonthCover[], today: string, names: ReadonlyMap<string, string>): CoverMonth {
  const byStaff = new Map<string, TeacherCovers>();
  let ahead = 0;
  for (const c of covers) {
    const later = c.onDate > today;
    if (later) ahead += 1;
    const t = byStaff.get(c.staffId) ?? { staffId: c.staffId, name: names.get(c.staffId) ?? "", covers: 0, substitute: 0, ahead: 0 };
    t.covers += 1;
    if (c.kind === "substitute") t.substitute += 1;
    if (later) t.ahead += 1;
    byStaff.set(c.staffId, t);
  }
  const teachers = [...byStaff.values()].sort(
    (a, b) => b.covers - a.covers || Number(a.name === "") - Number(b.name === "") || a.name.localeCompare(b.name, "en") || a.staffId.localeCompare(b.staffId),
  );
  return { month, covers: covers.length, ahead, teachers };
}

/** The month after, as its first day (lib/pay/salaries.ts has the month before and a month's last day). */
export function nextMonth(month: string): string {
  const y = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
}
