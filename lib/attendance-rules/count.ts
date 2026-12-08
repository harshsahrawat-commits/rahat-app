/**
 * Where a child stands against an attendance rule of their Class (the
 * owner's answers of 22 November 2026; docs/attendance-rules.md; F4 of
 * docs/school-configuration-model.md). One rule, stated once, here, where a
 * test pins it, so the parent's page, the Class teacher's, the principal's
 * and the Rahat bar never disagree.
 *
 * THE COUNT is the report card's (lib/documents/card-records.ts): present
 * days out of the days the register was taken for the child, in the rule's
 * school year, up to the rule's day or today. A day on leave, approved or
 * medical, is a day away (the owner's answer 3a); the medical days are kept
 * apart because they are the evidence a shortage case needs.
 *
 * THE BANDS. Until EARLY_DAYS days are marked, Rahat gives the count and no
 * verdict ("early"): two absences in the first week are not a child at risk.
 * After that a child under the line is "below"; one who meets it but can miss
 * only `closeDays` school days or fewer before the rule's day, and fewer than
 * the school days left that no leave told covers, is "close"; the rest "meet"
 * it. Once the rule's day has passed the number stops moving and
 * only "met" or "below" remain ("final"), except for a child with no day
 * marked at all, who stays "early": Rahat cannot say (F4, "cannot
 * determine").
 *
 * "CAN STILL MISS" counts the school days still to come for the child's Class
 * up to the rule's day, by the school's calendar, and assumes the register is
 * taken on each: if Aarav has been present on P of M marked days and R school
 * days remain, he can miss k of them and still meet a line of m% while
 * 100 (P + R - k) >= m (M + R), and never more than the R days, less those a
 * leave already told covers. Worked out each time it is read, so a holiday
 * added to the calendar changes it at once.
 *
 * The line is compared with the exact figure, in integers: 74.6% is under
 * 75%. The percentage shown keeps one decimal (the owner, 5 December 2026,
 * audit F-061: Aarav, present on 373 of 500 days, reads 74.6%), and is
 * rounded down, so a child at 74.96% reads 74.9% and never 75.0% while short
 * of a 75% line.
 *
 * Pure: no Supabase, no React.
 */

import { CHANGEABLE_DAYS } from "@/lib/attendance/register";
import { addDays } from "@/lib/calendar/days";
import type { AttendanceDay } from "@/lib/parent/attendance";

/** No verdict before this many days are marked in the school year. */
export const EARLY_DAYS = 10;

export type RuleKind = "board" | "school";

/** An attendance rule as the screens use it. */
export type AttendanceRule = {
  id: string;
  setBy: RuleKind;
  minPercent: number;
  /** The day it is counted up to; the school year's last day when the rule names none. */
  countedUntil: string;
  /** "Close" is this many school days left to miss, or fewer. */
  closeDays: number;
  /** Where it comes from, in words; null when the school gave none. */
  source: string | null;
};

/** A child's days in the register under a rule. */
export type DayCounts = {
  present: number;
  absent: number;
  approvedLeave: number;
  medicalLeave: number;
};

export type Band = "early" | "met" | "close" | "below";

export type Standing = {
  band: Band;
  /** Days marked, and of them present. */
  marked: number;
  present: number;
  /** Days away of each kind: every one counts as away. */
  absent: number;
  approvedLeave: number;
  medicalLeave: number;
  /** Present out of marked, as a percentage rounded down to one decimal; null with nothing marked. */
  percent: number | null;
  /** Whether the line is met today. */
  meets: boolean;
  /** The rule's day has passed: the count no longer moves. */
  final: boolean;
  /** School days still to come before the rule's day (0 once final). */
  toCome: number;
  /**
   * How many of those the child can miss and still meet the line, after the
   * days of a leave already told; negative when even being in school on
   * every other day cannot reach it. Null once final.
   */
  canMiss: number | null;
};

export const NO_DAYS: DayCounts = { present: 0, absent: 0, approvedLeave: 0, medicalLeave: 0 };

/** The days marked. */
export function markedOf(c: DayCounts): number {
  return c.present + c.absent + c.approvedLeave + c.medicalLeave;
}

/**
 * Present out of marked, as a percentage rounded down to one decimal (74.6),
 * so it never reads as meeting a line it is under; null with none. Counted in
 * tenths of a per cent as whole numbers, so a float's 28.999999999999996 never
 * costs a tenth.
 */
export function percentDown(present: number, marked: number): number | null {
  return marked > 0 ? Math.floor((present * 1000) / marked) / 10 : null;
}

/** A child's percentage as the screens, letters and files show it: always one decimal ("74.6%", "80.0%"). */
export function shownPercent(percent: number): string {
  return `${percent.toFixed(1)}%`;
}

/** Whether present out of marked meets a line, exactly. */
export function meetsLine(present: number, marked: number, minPercent: number): boolean {
  return present * 100 >= minPercent * marked;
}

/**
 * How many of `toCome` school days a child can miss and still meet the line,
 * with every day marked; negative when it cannot be met even with none
 * missed.
 */
export function canMissOf(present: number, marked: number, toCome: number, minPercent: number): number {
  return Math.floor((100 * (present + toCome) - minPercent * (marked + toCome)) / 100);
}

/**
 * The school days still to come for the child up to the rule's day: from
 * tomorrow, and today too while the child has no mark today. `open` says
 * whether the school is open for the child's Class on a day.
 */
export function schoolDaysToCome(
  open: (day: string) => boolean,
  today: string,
  countedUntil: string,
  markedToday: boolean,
): number {
  let n = 0;
  for (let day = markedToday ? addDays(today, 1) : today; day <= countedUntil; day = addDays(day, 1)) {
    if (open(day)) n += 1;
  }
  return n;
}

/**
 * Where a child stands against a rule, today. `toldAhead` is the school days
 * still to come that a leave already told takes the child away on: they are
 * days away already counted, so "can still miss" is what is left after them.
 */
export function standingOf(
  counts: DayCounts,
  rule: Pick<AttendanceRule, "minPercent" | "countedUntil" | "closeDays">,
  today: string,
  toCome: number,
  toldAhead = 0,
): Standing {
  const marked = markedOf(counts);
  const final = today > rule.countedUntil;
  const meets = meetsLine(counts.present, marked, rule.minPercent);
  const remaining = final ? 0 : Math.max(0, toCome);
  const told = Math.min(Math.max(0, toldAhead), remaining);
  // The school days still to come that no leave already told covers: a child
  // cannot miss more of them than there are, so "can still miss" never says
  // more, and a child who could miss every one of them still meets the line
  // whatever happens, so is never "close".
  const free = remaining - told;
  const margin = final ? null : canMissOf(counts.present, marked, remaining, rule.minPercent) - told;
  const canMiss = margin === null ? null : Math.min(margin, free);
  let band: Band;
  if (marked === 0) band = "early";
  else if (final) band = meets ? "met" : "below";
  else if (marked < EARLY_DAYS) band = "early";
  else if (!meets) band = "below";
  else if ((margin ?? 0) <= rule.closeDays && (margin ?? 0) < free) band = "close";
  else band = "met";
  return {
    band,
    marked,
    present: counts.present,
    absent: counts.absent,
    approvedLeave: counts.approvedLeave,
    medicalLeave: counts.medicalLeave,
    percent: percentDown(counts.present, marked),
    meets: marked > 0 && meets,
    final,
    toCome: remaining,
    canMiss,
  };
}

/**
 * A child's days under a rule from their register as a parent reads it, one
 * answer a day (collapseToDays): the days of the rule's school year up to
 * its day or today.
 */
export function countsFromDays(days: readonly AttendanceDay[], yearStarts: string, until: string): DayCounts {
  const c = { ...NO_DAYS };
  for (const d of days) {
    if (d.day < yearStarts || d.day > until) continue;
    if (d.status === "present") c.present += 1;
    else if (d.status === "absent") c.absent += 1;
    else if (d.status === "approved_leave") c.approvedLeave += 1;
    else if (d.status === "medical_leave") c.medicalLeave += 1;
  }
  return c;
}

/**
 * What a leave does to the days a child can still miss: the leave's school
 * days that fall on or before the rule's day, and still to come, are days
 * away. Today is still to come only while the child has no mark today, as in
 * schoolDaysToCome. Null when none of the leave's days count under this rule.
 */
export function leaveEffect(
  standing: Standing,
  rule: Pick<AttendanceRule, "countedUntil">,
  leaveSchoolDays: readonly string[],
  today: string,
  markedToday: boolean,
): { days: number; canMissAfter: number } | null {
  if (standing.final || standing.canMiss === null) return null;
  const first = markedToday ? addDays(today, 1) : today;
  const days = leaveSchoolDays.filter((d) => d >= first && d <= rule.countedUntil).length;
  if (days === 0) return null;
  return { days, canMissAfter: standing.canMiss - days };
}

/**
 * The last day the register up to a rule's day can still be corrected, once
 * that day has passed and while it can; null before the rule's day and after.
 * The register keeps each day open for CHANGEABLE_DAYS days
 * (lib/attendance/register.ts), so the figure on the rule's day is final only
 * once this day has passed too.
 */
export function correctableUntil(countedUntil: string, today: string): string | null {
  const last = addDays(countedUntil, CHANGEABLE_DAYS - 1);
  return today > countedUntil && today <= last ? last : null;
}

/** The stricter of two bands, for a child under more than one rule. */
export function worseBand(a: Band, b: Band): Band {
  const order: Record<Band, number> = { early: 0, met: 1, close: 2, below: 3 };
  return order[a] >= order[b] ? a : b;
}
