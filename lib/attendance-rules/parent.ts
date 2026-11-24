/**
 * A child's attendance rules as their family reads them (the owner's answer
 * 1a of 22 November 2026; docs/attendance-rules.md): for each rule of this
 * school year, where the child stands against it today, and the school days
 * still to come for the child, so the leave form can say what a leave would
 * do to it.
 *
 * Built from the parent's own reads (parent_child_attendance_rules(),
 * parent_child_attendance() and parent_child_calendar()) by the one counting
 * rule in count.ts, so the family sees the figure the Class teacher and the
 * principal see.
 *
 * Pure: no Supabase, no React.
 */
import { addDays } from "@/lib/calendar/days";
import { childDay, type ChildPlace } from "@/lib/calendar/parent";
import type { AttendanceDay } from "@/lib/parent/attendance";
import { correctableUntil, countsFromDays, schoolDaysToCome, standingOf, type AttendanceRule, type RuleKind, type Standing } from "./count";

/** One row of parent_child_attendance_rules(). */
export type ParentRuleRow = {
  rule_id: string;
  session_id: string;
  session_starts: string;
  session_ends: string;
  class_name: string;
  set_by: string;
  min_percent: number;
  counted_until: string;
  close_days: number;
  source: string | null;
};

/** A rule of the child's Class, with where the child stands against it today. */
export type ChildRule = AttendanceRule & {
  className: string;
  standing: Standing;
  /** The school days still to come before the rule's day that a leave already told takes the child away on. */
  toldAhead: number;
  /**
   * Once the rule's day has passed, the last day the register for those days
   * can still be corrected, while it can: until then the figure can still
   * change. Null otherwise; childRules() always sets it.
   */
  correctableUntil?: string | null;
};

/** A leave of the child's as the family reads it: its days, and whether it was taken back. */
export type ToldLeave = { startsOn: string; endsOn: string; withdrawnAt: string | null };

export type ChildRules = {
  today: string;
  /** Whether the child has a mark today: today is still to come only while they have none. */
  markedToday: boolean;
  /**
   * The school days for the child from today up to the last rule's day, by
   * the school calendar: what a leave's days are counted against.
   */
  openDays: string[];
  /** Those of them, still to come, that a leave already told takes the child away on. */
  toldDays: string[];
  rules: ChildRule[];
};

const isKind = (value: string): value is RuleKind => value === "board" || value === "school";

/**
 * The child's rules of the school year that holds today, the board's first,
 * each with the child's standing. A rule of a year that has ended or not yet
 * begun is left out: the page speaks of this year. The school days a leave
 * already told takes the child away on come off what the child can still
 * miss, since they are days away already (today only while it has no mark).
 */
export function childRules(
  rows: readonly ParentRuleRow[],
  days: readonly AttendanceDay[],
  places: readonly ChildPlace[],
  today: string,
  leaves: readonly ToldLeave[] = [],
): ChildRules {
  const markedToday = days.some((d) => d.day === today);
  const open = (day: string) => childDay(places, day)?.open === true;
  const first = markedToday ? addDays(today, 1) : today;
  const told = (day: string) => day >= first && leaves.some((l) => l.withdrawnAt === null && l.startsOn <= day && day <= l.endsOn);
  const current = rows
    .filter((r) => isKind(r.set_by) && r.session_starts <= today && today <= r.session_ends)
    .sort((a, b) => (a.set_by === b.set_by ? 0 : a.set_by === "board" ? -1 : 1));

  const rules: ChildRule[] = current.map((r) => {
    const rule: AttendanceRule = {
      id: r.rule_id,
      setBy: r.set_by as RuleKind,
      minPercent: r.min_percent,
      countedUntil: r.counted_until,
      closeDays: r.close_days,
      source: r.source,
    };
    const until = today < r.counted_until ? today : r.counted_until;
    const counts = countsFromDays(days, r.session_starts, until);
    const inYear = (day: string) => day >= r.session_starts && open(day);
    const toCome = schoolDaysToCome(inYear, today, r.counted_until, markedToday);
    const toldAhead = schoolDaysToCome((day) => inYear(day) && told(day), today, r.counted_until, markedToday);
    return {
      ...rule,
      className: r.class_name,
      standing: standingOf(counts, rule, today, toCome, toldAhead),
      toldAhead,
      correctableUntil: correctableUntil(r.counted_until, today),
    };
  });

  const last = rules.reduce<string | null>((m, r) => (m === null || r.countedUntil > m ? r.countedUntil : m), null);
  const openDays: string[] = [];
  if (last !== null) {
    for (let day = today; day <= last; day = addDays(day, 1)) {
      if (open(day)) openDays.push(day);
    }
  }
  return { today, markedToday, openDays, toldDays: openDays.filter(told), rules };
}
