/**
 * The finders of the re-check for everything dated (docs/recheck.md,
 * "Everything else dated"): from a flow's own records and the calendar, the
 * cards that stand now. Each is worked out the same way when the page is
 * drawn and when its button is pressed (app/actions/recheck-dated.ts), so a
 * press acts only on what still stands.
 *
 *   - meetingCards: a meeting or class the person set up, on days still to
 *     begin that the calendar closed for the whole school after it was set
 *     up or last changed (the day a meeting's card on My calendar names as
 *     closed, lib/my-calendar/build.ts). One card for each closure, with
 *     every day of the meeting it closes; Cancel calls those days off
 *     through cancel_meeting_day(). A day cancelled cannot be put back
 *     (meeting_days_off keeps a mark for good), so a closure taken back
 *     withdraws a card nobody answered and offers nothing back.
 *   - testCards: a test of a group the person keeps the marks of, not yet
 *     held or published, on a day the calendar closed for every Class of the
 *     group after the test was added. Move puts it on the next school day of
 *     the group.
 *
 * A card the person kept (its key in cleared_items) is left out.
 *
 * Pure: no Supabase, no React.
 */

import type { DatedCalendar } from "@/lib/calendar/days";
import { dayCancelled, dayTimes, lastDay, meetingDays, type MeetingSeries } from "@/lib/my-calendar/meetings";
import { closedAfter, datedKey, nextOpenDay, type CalendarHistory, type Closure } from "./dated";

/** How far ahead a test may be moved: past this, the card asks for a date instead of proposing one. */
export const MOVE_WITHIN_DAYS = 30;

export type MeetingCard = {
  key: string;
  meetingId: string;
  ruleId: string;
  title: string;
  /** The days the closure closes that are still to begin, in order. */
  days: string[];
  closure: Closure;
};

/** When the person last set the meeting: set up, or changed since. */
function arrangedAt(m: Pick<MeetingSeries, "invitedAt" | "changedAt">): string {
  return m.changedAt !== null && Date.parse(m.changedAt) > Date.parse(m.invitedAt) ? m.changedAt : m.invitedAt;
}

export function meetingCards(
  meetings: readonly MeetingSeries[],
  calendars: readonly DatedCalendar[],
  history: CalendarHistory,
  today: string,
  now: Date,
  kept: ReadonlySet<string>,
): MeetingCard[] {
  const cards: MeetingCard[] = [];
  for (const m of meetings) {
    if (!m.mine) continue;
    const since = arrangedAt(m);
    const byRule = new Map<string, MeetingCard>();
    for (const day of meetingDays(m, today, lastDay(m))) {
      if (dayTimes(m, day).start.getTime() <= now.getTime() || dayCancelled(m, day) !== null) continue;
      const closure = closedAfter(calendars, history, day, null, since);
      if (!closure) continue;
      const known = byRule.get(closure.ruleId);
      if (known) known.days.push(day);
      else byRule.set(closure.ruleId, { key: datedKey("meeting", m.id, closure.ruleId), meetingId: m.id, ruleId: closure.ruleId, title: m.title, days: [day], closure });
    }
    for (const card of byRule.values()) if (!kept.has(card.key)) cards.push(card);
  }
  return cards;
}

/** A test of the person's groups not yet held or published, as the waiting list's read gives it (app/[school]/recheck-reads.ts). */
export type UpcomingTest = {
  testId: string;
  name: string;
  /** "Maths, 4-A". */
  groupLabel: string;
  conductedOn: string;
  marksDueOn: string | null;
  /** The Classes of the group's Sections. */
  classLevelIds: readonly string[];
  /** When it was added, an ISO time. */
  addedAt: string;
};

export type TestCard = {
  key: string;
  testId: string;
  ruleId: string;
  name: string;
  groupLabel: string;
  on: string;
  /** The next school day of the group within MOVE_WITHIN_DAYS; null when none comes, and the card asks for a date. */
  moveTo: string | null;
  /** Its "Marks due by" after the move: kept, or cleared when it would fall before the new day (then a week after the test, as the form reads an empty one). */
  marksDueAfter: string | null;
  closure: Closure;
};

function daysFrom(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

export function testCards(
  tests: readonly UpcomingTest[],
  calendars: readonly DatedCalendar[],
  history: CalendarHistory,
  today: string,
  kept: ReadonlySet<string>,
): TestCard[] {
  const cards: TestCard[] = [];
  for (const t of tests) {
    if (t.conductedOn < today) continue;
    const closure = closedAfter(calendars, history, t.conductedOn, t.classLevelIds, t.addedAt);
    if (!closure) continue;
    const key = datedKey("test", t.testId, closure.ruleId);
    if (kept.has(key)) continue;
    const next = nextOpenDay(calendars, t.conductedOn, t.classLevelIds);
    const moveTo = next !== null && daysFrom(t.conductedOn, next) <= MOVE_WITHIN_DAYS ? next : null;
    const marksDueAfter = moveTo !== null && t.marksDueOn !== null && t.marksDueOn < moveTo ? null : t.marksDueOn;
    cards.push({ key, testId: t.testId, ruleId: closure.ruleId, name: t.name, groupLabel: t.groupLabel, on: t.conductedOn, moveTo, marksDueAfter, closure });
  }
  return cards;
}
