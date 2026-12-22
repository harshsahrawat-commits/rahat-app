/**
 * The rules of a test's mark sheet, kept out of the screens so a test can read
 * them (docs/school-architecture.md, part 9; step 1's marks flow).
 *
 * A mark is a number out of the test's maximum, half marks and quarter marks
 * allowed (the database keeps two decimals), or "absent". A test is ready to
 * publish once every child of its group has one or the other; it may be
 * published with gaps after "N children have no mark. Publish anyway?", the
 * database counting them just before (test_blanks), and those children stay
 * blank, never a zero (Harsh, 22 December 2026, audit F-268, pick b;
 * migration 20261223045000). The day a
 * test's marks are due is the one the principal or another authority gave the
 * teacher, or a week after the test when none was given (the owner, 29 October
 * 2026). Once the school has a calendar, a test held in an exam week with a
 * "Marks due by" takes that date (the owner's answer 4a, 30 October 2026),
 * and a week after the test moves to the next school day when it falls on a
 * holiday.
 *
 * Pure: no Supabase, no React.
 */

import { addDays } from "@/lib/attendance/register";
import { examMarksDue, nextSchoolDay, type DatedCalendar } from "@/lib/calendar/days";

/** What a child has on a test: a number, absent, or nothing yet. */
export type MarkValue = { kind: "marks"; value: number } | { kind: "absent" } | { kind: "none" };

/** How many days after the test its marks are due when nobody gave a date. */
export const DEFAULT_DUE_DAYS = 7;

/** What the calendar says about a test's marks: an exam week's date, and the next school day. */
export type MarksCalendar = {
  /** The "Marks due by" of an exam week that covers the day for the test's Classes, or null. */
  examDue: (day: string) => string | null;
  /** The first school day on or after a day. */
  nextSchoolDay: (day: string) => string;
};

/**
 * The calendar for a test of a group of these Classes: the next school day by
 * the Class's own week when the group is of one Class, by the school's
 * otherwise (lib/calendar/days.ts).
 */
export function marksCalendar(calendars: readonly DatedCalendar[], classLevelIds: readonly string[]): MarksCalendar {
  const only = classLevelIds.length === 1 ? classLevelIds[0]! : null;
  return {
    examDue: (day) => examMarksDue(calendars, day, classLevelIds),
    nextSchoolDay: (day) => nextSchoolDay(calendars, day, only),
  };
}

/**
 * The day a test's marks are due: the date given; else its exam week's date;
 * else a week after the test, moved to the next school day.
 */
export function dueOn(test: { marksDueOn: string | null; conductedOn: string | null }, calendar?: MarksCalendar): string | null {
  if (test.marksDueOn) return test.marksDueOn;
  if (!test.conductedOn) return null;
  const weekAfter = addDays(test.conductedOn, DEFAULT_DUE_DAYS);
  if (!calendar) return weekAfter;
  return calendar.examDue(test.conductedOn) ?? calendar.nextSchoolDay(weekAfter);
}

export type ParsedMark = { ok: true; value: number | null } | { ok: false; why: "not_a_number" | "negative" | "over_max" | "too_precise" };

/**
 * A mark as typed into its box: empty clears it; otherwise a number from 0 to
 * the maximum, with at most two decimals ("21", "21.5", "21.25").
 */
export function parseMark(typed: string, max: number): ParsedMark {
  const text = typed.trim();
  if (text === "") return { ok: true, value: null };
  if (!/^-?\d+(\.\d+)?$/.test(text)) return { ok: false, why: "not_a_number" };
  const value = Number(text);
  if (!Number.isFinite(value)) return { ok: false, why: "not_a_number" };
  if (value < 0) return { ok: false, why: "negative" };
  if ((text.split(".")[1] ?? "").length > 2) return { ok: false, why: "too_precise" };
  if (value > max) return { ok: false, why: "over_max" };
  return { ok: true, value };
}

/** A number of marks as a person writes it: "21", "21.5", "21.25". */
export function formatMarks(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(2)));
}

/** A mark out of the maximum as a whole percentage, for the parent's chart and list. */
export function percentOf(value: number, max: number): number {
  return max > 0 ? Math.round((value / max) * 100) : 0;
}

/** The mark a row of the database holds, as a MarkValue. */
export function markValue(row: { status: string; obtained_marks: number | null } | null | undefined): MarkValue {
  if (!row) return { kind: "none" };
  if (row.status === "absent") return { kind: "absent" };
  return row.obtained_marks === null ? { kind: "none" } : { kind: "marks", value: Number(row.obtained_marks) };
}

export type SheetCounts = {
  /** Children with a number. */
  marked: number;
  absent: number;
  /** Children with neither: what stands between the test and Publish. */
  missing: number;
  total: number;
  /**
   * Children of the class left out of the counts above, because the school has
   * someone else enter (or see) their marks (#1672). Not there when there are none.
   */
  elsewhere?: number;
};

export function countSheet(values: readonly MarkValue[], elsewhere = 0): SheetCounts {
  let marked = 0;
  let absent = 0;
  for (const v of values) {
    if (v.kind === "marks") marked += 1;
    else if (v.kind === "absent") absent += 1;
  }
  const counts = { marked, absent, missing: values.length - marked - absent, total: values.length };
  return elsewhere > 0 ? { ...counts, elsewhere } : counts;
}

/**
 * Whether the sheet is complete enough to publish: every child has a mark or absent.
 * Nothing is known here of a child left out of it (elsewhere, #1672).
 */
export function readyToPublish(counts: SheetCounts): boolean {
  return counts.total > 0 && counts.missing === 0;
}

/**
 * The question "N children have no mark. Publish anyway?" while the teacher keeps typing (Harsh, 22 December 2026,
 * audit F-268, pick b; part 55's review of #1740): the number asked about follows the sheet, so it never names
 * children who now have a mark. At 0 the question stays open with no child blank, and its button reads Publish:
 * leaving a mark's box saves it, so a question that closed then took the button away under the teacher's mouse and
 * the press was lost (#1757). `seen` is the sheet's count when the
 * number was taken, so a number the database gave (Publish found blanks the page did not count) stays until the
 * sheet's own count moves.
 */
export type PublishQuestion<Action> = { action: Action; blanks: number; seen: number };

export function followSheet<Action>(question: PublishQuestion<Action> | null, missing: number): PublishQuestion<Action> | null {
  if (!question || question.seen === missing) return question;
  return { ...question, blanks: missing, seen: missing };
}

/** Where a test stands, from its own columns. */
export type TestState = "working" | "published" | "shared";

export function testState(test: { publishedAt: string | null; sharedAt: string | null }): TestState {
  if (test.sharedAt) return "shared";
  return test.publishedAt ? "published" : "working";
}

/** One step of a test's release history, as the database writes it. */
export type ReleaseStep = "published" | "unpublished" | "shared" | "unshared";

export function isReleaseStep(step: string): step is ReleaseStep {
  return step === "published" || step === "unpublished" || step === "shared" || step === "unshared";
}

/**
 * Whether the test was shared with parents before and has been unpublished
 * since without being shared again: the teacher is correcting a test parents
 * have seen, so the one button after it is "Publish and share again" (the
 * owner, 29 October 2026, Q3).
 */
export function sharedBefore(steps: readonly ReleaseStep[]): boolean {
  return steps.includes("shared");
}
