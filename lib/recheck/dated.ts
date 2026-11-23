/**
 * The re-check for everything dated (docs/recheck.md; docs/groundwork-plan.md,
 * 3.5, C2): whether the school calendar now closes the day something was
 * arranged for, and whether it closed it after the arrangement was made.
 *
 * C1's cards for covers are kept in recheck_cards and worked out by the
 * database. Everything else dated (a meeting, a test, an exam week's "Marks
 * due by", a notice's due day, a reminder) is worked out here, as it is
 * read, from the flow's own records and the calendar, so nothing keeps a
 * second copy: a card stands while what raised it holds, and leaves by
 * itself when the day opens again, the arrangement moves, or the day passes.
 * Keep is a row of cleared_items, under the card's key.
 *
 * WHEN A CLOSURE COUNTS. Only a change made after the arrangement asks
 * anything: a meeting set up on a day the calendar already closed was set up
 * knowingly (the form names the closed day beside it), so it raises no card.
 * A change is the calendar day that closes the date now (a holiday or
 * break) or, for a Saturday, the week that has it off. A day the admin wrote
 * again (renamed, its Classes or dates changed) names the one it replaces,
 * and a week follows the week before it, so the closure dates from the
 * first of an unbroken line of rules that closed the same date: renaming
 * "Diwali break" neither asks again nor forgets a Keep. A Sunday, and a day
 * of a session with no calendar, are closed by no change.
 *
 * Pure: no Supabase, no React.
 */

import { saturdayOfMonth, saturdayOpen, schoolDayIn, type DatedCalendar, type DayKind, type Saturdays } from "@/lib/calendar/days";
import { closedWhy } from "@/lib/calendar/words";

/** Every closed and open day the school ever saved, removed ones included, so a rule written again can be followed back. */
export type HistoryDay = {
  id: string;
  replacesId: string | null;
  kind: DayKind;
  startsOn: string;
  endsOn: string;
  wholeSchool: boolean;
  classLevelIds: readonly string[];
  createdAt: string;
};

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
  days: ReadonlyMap<string, HistoryDay>;
  weeks: readonly HistoryWeek[];
};

export const NO_HISTORY: CalendarHistory = { sessions: [], days: new Map(), weeks: [] };

/** A change of the calendar that closes a date. */
export type Closure = {
  /** The first rule of the line that closes it now: a calendar day's id, or "week:" and a week's id. Part of a card's key. */
  ruleId: string;
  /** When that line began, an ISO time. */
  since: string;
  /** Why, as the calendar says it: "Diwali break", "Second Saturday". */
  why: string;
};

/** Whether a calendar day covers a date for a Class (none: only a whole-school day reaches the school as a whole). */
function covers(d: Pick<HistoryDay, "startsOn" | "endsOn" | "wholeSchool" | "classLevelIds">, day: string, classLevelId: string | null): boolean {
  return d.startsOn <= day && day <= d.endsOn && (d.wholeSchool || (classLevelId !== null && d.classLevelIds.includes(classLevelId)));
}

/** A closed day followed back through the days it replaced while each also closed the date. */
function dayLine(history: CalendarHistory, id: string, createdAt: string, day: string, classLevelId: string | null): { ruleId: string; since: string } {
  let ruleId = id;
  let since = createdAt;
  const seen = new Set<string>([id]);
  for (let prev = history.days.get(id)?.replacesId ?? null; prev !== null && !seen.has(prev); ) {
    seen.add(prev);
    const p = history.days.get(prev);
    if (!p || p.kind !== "closed" || !covers(p, day, classLevelId)) break;
    ruleId = p.id;
    since = p.createdAt;
    prev = p.replacesId;
  }
  return { ruleId, since };
}

/**
 * The week that has a Saturday off now, followed back through the weeks
 * before it of the same session and scope while each also had it off. Null
 * when the history does not hold the week (it was read before it was saved).
 */
function weekLine(history: CalendarHistory, day: string, classLevelId: string | null): { ruleId: string; since: string } | null {
  const session = history.sessions.find((s) => s.startsOn <= day && day <= s.endsOn);
  if (!session) return null;
  const n = saturdayOfMonth(day);
  const scoped = (cls: string | null) =>
    history.weeks.filter((w) => w.sessionId === session.id && w.classLevelId === cls).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  // The Class's own week decides while it has one; the school's otherwise.
  const own = classLevelId !== null ? scoped(classLevelId) : [];
  const line = own.length > 0 && own[0]!.removedAt === null ? own : scoped(null);
  if (line.length === 0 || line[0]!.removedAt !== null) return null;
  let first = line[0]!;
  for (const w of line.slice(1)) {
    if (saturdayOpen(w.saturdays, n)) break;
    first = w;
  }
  return { ruleId: `week:${first.id}`, since: first.createdAt };
}

/** Why one Class (none: the school as a whole) is closed on a date, and since when; "open" on a school day. */
function closedFor(calendars: readonly DatedCalendar[], history: CalendarHistory, day: string, classLevelId: string | null): Closure | "open" | "always" {
  const answer = schoolDayIn(calendars, day, classLevelId);
  if (answer.open) return "open";
  const why = closedWhy(answer) ?? "";
  if (answer.why === "day") return { ...dayLine(history, answer.day.id, answer.day.createdAt, day, classLevelId), why };
  if (answer.why === "saturday_off") {
    const line = weekLine(history, day, classLevelId);
    return line ? { ...line, why } : "always";
  }
  return "always";
}

/**
 * The change that closed a date for every one of these Classes (none, or an
 * empty list: the school as a whole), when it came after `arrangedAt`, an
 * ISO time; null while any of them is open that day, or when the date was
 * closed already when the arrangement was made. When the Classes are closed
 * by different rules, the newest names the change.
 */
export function closedAfter(
  calendars: readonly DatedCalendar[],
  history: CalendarHistory,
  day: string,
  classLevelIds: readonly string[] | null,
  arrangedAt: string,
): Closure | null {
  const classes: (string | null)[] = classLevelIds && classLevelIds.length > 0 ? [...new Set(classLevelIds)] : [null];
  let newest: Closure | null = null;
  for (const c of classes) {
    const answer = closedFor(calendars, history, day, c);
    if (answer === "open") return null;
    if (answer === "always") continue;
    if (newest === null || Date.parse(answer.since) > Date.parse(newest.since)) newest = answer;
  }
  if (newest === null || Date.parse(newest.since) <= Date.parse(arrangedAt)) return null;
  return newest;
}

/** Whether a date is a school day for at least one of these Classes (none: the school as a whole). */
export function openForAny(calendars: readonly DatedCalendar[], day: string, classLevelIds: readonly string[] | null): boolean {
  const classes: (string | null)[] = classLevelIds && classLevelIds.length > 0 ? [...classLevelIds] : [null];
  return classes.some((c) => schoolDayIn(calendars, day, c).open);
}

/** How far a search for the next school day goes: a year. */
const SEARCH_DAYS = 366;

/** The first day after a date that is a school day for at least one of these Classes; null when none comes within a year. */
export function nextOpenDay(calendars: readonly DatedCalendar[], after: string, classLevelIds: readonly string[] | null): string | null {
  let d = after;
  for (let i = 0; i < SEARCH_DAYS; i++) {
    d = nextDate(d);
    if (openForAny(calendars, d, classLevelIds)) return d;
  }
  return null;
}

function nextDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** The flows whose cards are worked out here. */
export const DATED_FLOWS = ["meeting", "test"] as const;
export type DatedFlow = (typeof DATED_FLOWS)[number];

export function isDatedFlow(value: unknown): value is DatedFlow {
  return typeof value === "string" && (DATED_FLOWS as readonly string[]).includes(value);
}

/**
 * A card's key, in "Waiting for you" and in cleared_items once it is kept:
 * the flow, the arrangement and the closure. A later closure is a new card;
 * the same closure written again (a holiday renamed) is the same card.
 */
export function datedKey(flow: DatedFlow, ref: string, ruleId: string): string {
  return `recheck:${flow}:${ref}:${ruleId}`;
}
