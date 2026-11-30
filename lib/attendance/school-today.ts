/**
 * The principal's "Attendance today" tile under "Your school at a glance"
 * (proposal 2 of 27 November 2026): how many children are present across the
 * whole school, and which Sections have not taken today's register although
 * its time has passed.
 *
 * A register still within its time is not shown: the owner said on 3
 * November 2026 that the principal need not watch work that is still within
 * its deadline, and the Class teacher has it in "Waiting for you" first
 * (lib/waiting/register-item.ts). Its time is the end of the Section's first
 * whole-Section lesson of the day, by its timetable, or 10:00 am when it has
 * none that day (the coordinator's reading, accepted 28 November 2026).
 *
 * Pure: no Supabase, no React.
 */

import { clockInWords } from "@/lib/timetable/times";

/** When a register with no lesson that day counts as late, "HH:MM" in India. */
export const REGISTER_LATE_AT = "10:00";

export type SectionToday = {
  sectionId: string;
  /** "8-B". */
  label: string;
  /** Children placed in the Section today. */
  children: number;
  /** How many of them are marked today. */
  marked: number;
  /** How many of them are marked present today. */
  present: number;
  /** Whether the school is open today for the Section's Class, inside its session. */
  open: boolean;
  /** The end of the Section's first lesson today, "HH:MM", or null with no lesson. */
  firstLessonEnds: string | null;
};

export type LateRegister = { sectionId: string; label: string; marked: number; children: number; lateAt: string };

export type SchoolAttendanceToday = {
  /** Sections open today with children placed in them. */
  sections: number;
  children: number;
  marked: number;
  present: number;
  /** Registers not complete although their time has passed, in the Sections' order. */
  late: LateRegister[];
};

/** When a Section's register counts as late today. */
export function registerLateAt(s: Pick<SectionToday, "firstLessonEnds">): string {
  return s.firstLessonEnds ?? REGISTER_LATE_AT;
}

/** The whole school's attendance today, at `now` ("HH:MM" in India). */
export function schoolAttendanceToday(sections: readonly SectionToday[], now: string): SchoolAttendanceToday {
  const open = sections.filter((s) => s.open && s.children > 0);
  const late = open
    .filter((s) => s.marked < s.children && now >= registerLateAt(s))
    .map((s) => ({ sectionId: s.sectionId, label: s.label, marked: s.marked, children: s.children, lateAt: registerLateAt(s) }))
    .sort((a, b) => a.label.localeCompare(b.label, "en", { numeric: true }));
  return {
    sections: open.length,
    children: open.reduce((n, s) => n + s.children, 0),
    marked: open.reduce((n, s) => n + Math.min(s.marked, s.children), 0),
    present: open.reduce((n, s) => n + s.present, 0),
    late,
  };
}

const children = (n: number) => (n === 1 ? "1 child" : `${n} children`);

/** How many late registers the tile names before "and N more". */
export const LATE_NAMED = 6;

export const SCHOOL_ATTENDANCE_WORDS = {
  label: "Attendance today",
  /** Under the count: "present, of 412 children marked so far". */
  line: (marked: number, all: number) =>
    marked >= all ? `present, of all ${children(all)}` : `present, of ${children(marked)} marked so far (${all} in school)`,
  noneMarked: "No attendance register is taken yet today.",
  closed: "No Section has school today.",
  allIn: "Every attendance register is in.",
  lateHeading: (n: number) => (n === 1 ? "1 attendance register is late:" : `${n} attendance registers are late:`),
  late: (r: LateRegister) =>
    r.marked === 0 ? `${r.label}: not taken (due by ${clockInWords(r.lateAt)})` : `${r.label}: ${r.marked} of ${r.children} marked (due by ${clockInWords(r.lateAt)})`,
  more: (n: number) => `and ${n} more`,
  failed: "Couldn't count today's attendance just now. Reload the page to try again.",
} as const;

export type SchoolAttendanceTileWords = {
  label: string;
  count: string | null;
  line: string;
  /** A quieter line: every register in, or how many are late. */
  detail: string | null;
  /** The late registers named, each with its Section, for a link to its register. */
  late: { sectionId: string; words: string }[];
  more: string | null;
  failed: boolean;
};

/** What the tile says. */
export function schoolAttendanceTileWords(tile: SchoolAttendanceToday | { failed: true }): SchoolAttendanceTileWords {
  const w = SCHOOL_ATTENDANCE_WORDS;
  const none = { late: [], more: null };
  if ("failed" in tile) return { label: w.label, count: null, line: w.failed, detail: null, ...none, failed: true };
  if (tile.sections === 0) return { label: w.label, count: null, line: w.closed, detail: null, ...none, failed: false };
  const late = tile.late.slice(0, LATE_NAMED).map((r) => ({ sectionId: r.sectionId, words: w.late(r) }));
  const more = tile.late.length > LATE_NAMED ? w.more(tile.late.length - LATE_NAMED) : null;
  const detail = tile.late.length > 0 ? w.lateHeading(tile.late.length) : tile.marked >= tile.children ? w.allIn : null;
  if (tile.marked === 0) return { label: w.label, count: null, line: w.noneMarked, detail, late, more, failed: false };
  return { label: w.label, count: String(tile.present), line: w.line(tile.marked, tile.children), detail, late, more, failed: false };
}
