/**
 * The re-check for everything dated (docs/recheck.md; docs/groundwork-plan.md,
 * 3.5, C2): whether the school calendar now closes the day something was
 * arranged for, and whether it closed it after the arrangement was made.
 *
 * C1's cards for covers are kept in recheck_cards and worked out by the
 * database. Everything else dated (a meeting, a test, an exam week's "Marks
 * due by") is worked out here, as it is read, from the flow's own records and the calendar, so nothing keeps a
 * second copy: a card stands while what raised it holds, and leaves by
 * itself when the day opens again, the arrangement moves, or the day passes.
 * Keep is a row of cleared_items, under the card's key.
 *
 * WHEN A CLOSURE COUNTS. Only a change made after the arrangement asks
 * anything: a day the calendar already closed when the arrangement was made
 * was chosen knowingly (the meeting form names the closed day beside it), so
 * it raises no card, whatever rule closes it later. A calendar row is never
 * changed, only added or marked removed (calendar_row_guard(), migration
 * 20261030140000), so the calendar as it stood at any moment can be read
 * back from its history: the date was open then, for at least one of the
 * Classes, and is closed now for all of them. The closure dates from the
 * moment it last went from open to closed, and its rule is the one that
 * closed it at that moment. A day the admin writes again (renamed, its
 * Classes or dates changed) is removed and replaced in one step, so the date
 * never opens in between: renaming "Diwali break" neither asks again nor
 * forgets a Keep. A Sunday, and a day of no session, are closed by no change.
 *
 * Pure: no Supabase, no React.
 */

import { addDays, schoolDay, schoolDayIn, type CalendarDay, type DatedCalendar, type DayAnswer, type DayKind, type Saturdays, type SessionCalendar } from "@/lib/calendar/days";
import { closedWhy } from "@/lib/calendar/words";

/**
 * Every closed and open day and every exam week the school ever saved,
 * removed ones included. Only a closed or open day changes whether the
 * school is open; an exam week is read for its "Marks due by".
 */
export type HistoryDay = {
  id: string;
  sessionId: string;
  kind: DayKind;
  name: string;
  startsOn: string;
  endsOn: string;
  wholeSchool: boolean;
  classLevelIds: readonly string[];
  /** An exam week's date for its marks. */
  marksDueOn: string | null;
  /** The row this one wrote again (renamed, its dates or its "Marks due by" changed), marked removed in the same step. */
  replacesId: string | null;
  createdAt: string;
  removedAt: string | null;
};

/** Whether a calendar day changes whether the school is open: a holiday or break, or a working day. */
function opensOrCloses(d: Pick<HistoryDay, "kind">): boolean {
  return d.kind === "closed" || d.kind === "open";
}

/** Every week the school ever saved, removed ones included. */
export type HistoryWeek = {
  id: string;
  sessionId: string;
  /** Null for the whole school's week. */
  classLevelId: string | null;
  saturdays: Saturdays;
  createdAt: string;
  removedAt: string | null;
};

export type CalendarHistory = {
  sessions: readonly { id: string; startsOn: string; endsOn: string }[];
  days: readonly HistoryDay[];
  weeks: readonly HistoryWeek[];
};

export const NO_HISTORY: CalendarHistory = { sessions: [], days: [], weeks: [] };

/** A change of the calendar that closes a date. */
export type Closure = {
  /** The rule that closed it when it last went from open to closed: a calendar day's id, or "week:" and a week's id. Part of a card's key. */
  ruleId: string;
  /** When it went from open to closed, an ISO time. */
  since: string;
  /** Why, as the calendar says it now: "Diwali break", "Second Saturday". */
  why: string;
};

/** Whether a row stood at a moment: saved by then and not yet removed. */
function stoodAt(row: { createdAt: string; removedAt: string | null }, at: number): boolean {
  return Date.parse(row.createdAt) <= at && (row.removedAt === null || Date.parse(row.removedAt) > at);
}

/** A session's calendar as it stood at a moment (a time in milliseconds). */
export function calendarAt(history: CalendarHistory, sessionId: string, at: number): SessionCalendar {
  let saturdays: Saturdays | null = null;
  const classSaturdays = new Map<string, Saturdays>();
  for (const w of history.weeks) {
    if (w.sessionId !== sessionId || !stoodAt(w, at)) continue;
    if (w.classLevelId === null) saturdays = w.saturdays;
    else classSaturdays.set(w.classLevelId, w.saturdays);
  }
  const days: CalendarDay[] = history.days
    .filter((d) => d.sessionId === sessionId && opensOrCloses(d) && stoodAt(d, at))
    .map((d) => ({
      id: d.id,
      kind: d.kind,
      name: d.name,
      startsOn: d.startsOn,
      endsOn: d.endsOn,
      wholeSchool: d.wholeSchool,
      classLevelIds: d.classLevelIds,
      marksDueOn: null,
      createdAt: d.createdAt,
    }));
  return { saturdays, classSaturdays, days };
}

/** The rule behind a closed answer, with when it was saved; null for a Sunday or a day of no calendar. */
function ruleOf(history: CalendarHistory, sessionId: string, at: number, answer: DayAnswer, classLevelId: string | null): { ruleId: string; savedAt: number } | null {
  if (answer.open) return null;
  if (answer.why === "day") return { ruleId: answer.day.id, savedAt: Date.parse(answer.day.createdAt) };
  if (answer.why !== "saturday_off") return null;
  // The Class's own week decides while it has one; the school's otherwise.
  const standing = (cls: string | null) => history.weeks.find((w) => w.sessionId === sessionId && w.classLevelId === cls && stoodAt(w, at));
  const week = (classLevelId !== null ? standing(classLevelId) : undefined) ?? standing(null);
  return week ? { ruleId: `week:${week.id}`, savedAt: Date.parse(week.createdAt) } : null;
}

/**
 * The change that closed a date for every one of these Classes (none, or an
 * empty list: the school as a whole), when the date was still open for at
 * least one of them at `arrangedAt`, an ISO time; null while any of them is
 * open now, or when the date was closed for all of them already when the
 * arrangement was made. When the Classes' rules differ at the moment it
 * closed, the newest names the change.
 */
export function closedAfter(history: CalendarHistory, day: string, classLevelIds: readonly string[] | null, arrangedAt: string, now: Date): Closure | null {
  const session = history.sessions.find((s) => s.startsOn <= day && day <= s.endsOn);
  if (!session) return null;
  const classes: (string | null)[] = classLevelIds && classLevelIds.length > 0 ? [...new Set(classLevelIds)] : [null];
  const from = Date.parse(arrangedAt);
  const until = now.getTime();
  if (!(from < until)) return null;
  const answersAt = (at: number) => {
    const calendar = calendarAt(history, session.id, at);
    return classes.map((c) => schoolDay(calendar, day, c));
  };
  const closedAt = (at: number) => answersAt(at).every((a) => !a.open);
  if (closedAt(from) || !closedAt(until)) return null;

  // The moments in between when this session's calendar changed for the date.
  const moments = new Set<number>();
  const note = (iso: string | null) => {
    if (iso === null) return;
    const t = Date.parse(iso);
    if (t > from && t <= until) moments.add(t);
  };
  for (const w of history.weeks) {
    if (w.sessionId !== session.id) continue;
    note(w.createdAt);
    note(w.removedAt);
  }
  for (const d of history.days) {
    if (d.sessionId !== session.id || !opensOrCloses(d) || d.startsOn > day || d.endsOn < day) continue;
    note(d.createdAt);
    note(d.removedAt);
  }
  let since: number | null = null;
  let closed = false;
  for (const t of [...moments].sort((a, b) => a - b)) {
    const shut = closedAt(t);
    if (shut && !closed) since = t;
    closed = shut;
  }
  if (since === null) return null;

  const then = answersAt(since);
  let chosen: { ruleId: string; savedAt: number; index: number } | null = null;
  for (let index = 0; index < then.length; index++) {
    const rule = ruleOf(history, session.id, since, then[index]!, classes[index]!);
    if (!rule) continue;
    if (chosen === null || rule.savedAt > chosen.savedAt || (rule.savedAt === chosen.savedAt && rule.ruleId > chosen.ruleId)) chosen = { ...rule, index };
  }
  if (chosen === null) return null;
  return { ruleId: chosen.ruleId, since: new Date(since).toISOString(), why: closedWhy(answersAt(until)[chosen.index]!) ?? "" };
}

/** Whether a date is a school day for at least one of these Classes (none: the school as a whole). */
export function openForAny(calendars: readonly DatedCalendar[], day: string, classLevelIds: readonly string[] | null): boolean {
  const classes: (string | null)[] = classLevelIds && classLevelIds.length > 0 ? [...classLevelIds] : [null];
  return classes.some((c) => schoolDayIn(calendars, day, c).open);
}

/** The first day after `after`, up to `until` itself, that is a school day for at least one of these Classes; null when none comes. */
export function nextOpenDay(calendars: readonly DatedCalendar[], after: string, classLevelIds: readonly string[] | null, until: string): string | null {
  for (let d = addDays(after, 1); d <= until; d = addDays(d, 1)) {
    if (openForAny(calendars, d, classLevelIds)) return d;
  }
  return null;
}

/** The flows whose cards are worked out here. */
export const DATED_FLOWS = ["meeting", "test", "exam"] as const;
export type DatedFlow = (typeof DATED_FLOWS)[number];

/** The flows whose card keys carry the arranged date: a test's day, an exam week's "Marks due by". */
const KEYED_BY_DATE: ReadonlySet<DatedFlow> = new Set(["test", "exam"]);

export function isDatedFlow(value: unknown): value is DatedFlow {
  return typeof value === "string" && (DATED_FLOWS as readonly string[]).includes(value);
}

/**
 * A card's key, in "Waiting for you" and in cleared_items once it is kept:
 * the flow, the arrangement, the closure's rule and the moment it closed the
 * day (in milliseconds), and for a test or an exam week the date it stands
 * on. So a Keep holds only what the card showed: a later closure, even by
 * the same rule (a working day inside a break taken away), or a test moved
 * to another closed day, is a new card; the same closure written again (a
 * holiday renamed) keeps its moment and is the same card.
 */
export function datedKey(flow: DatedFlow, ref: string, closure: Pick<Closure, "ruleId" | "since">, on?: string): string {
  return `recheck:${flow}:${ref}:${closure.ruleId}:${Date.parse(closure.since)}${on !== undefined ? `:${on}` : ""}`;
}

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const KEY = new RegExp(`^recheck:(${DATED_FLOWS.join("|")}):(${UUID}):(?:week:)?${UUID}:\\d{1,15}(?::\\d{4}-\\d{2}-\\d{2})?$`);

/** Whether a value is a card key of this flow and arrangement, as datedKey() writes it. */
export function isDatedKey(value: unknown, flow: DatedFlow, ref: string): value is string {
  if (typeof value !== "string" || value.length > 200) return false;
  const m = KEY.exec(value);
  return m !== null && m[1] === flow && m[2] === ref && KEYED_BY_DATE.has(flow) === /:\d{4}-\d{2}-\d{2}$/.test(value);
}
