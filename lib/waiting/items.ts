/**
 * The waiting list: everything that needs a person, as one kind of item, so
 * the home page's "Waiting for you" and the bell beside the Rahat name read
 * the same list and never disagree (docs/build-plan.md, step 1, section 4.2;
 * the owner, 26 and 27 October 2026).
 *
 * WHAT IS IN IT: everything that needs the person, their routine work
 * included (today's register), and later what a person or the school sends
 * them. Each source reads its own records and returns these items
 * (app/[school]/waiting.ts for staff), the person's own promises with a date
 * among them (./promise-items.ts); requests and documents add theirs later.
 *
 * THE ORDER (the owner, 26 October 2026): Urgent first, pinned; then Due soon;
 * then the rest; each by its date, the nearest first. Items equally urgent
 * and due the same day go in the order of their words, unless the person's
 * own month has switched the tie-break on (habits, capability 4; Q1 a of the
 * habits brief, 31 October 2026): then the pages they usually open first come
 * first (lib/habits/guesses.ts), and only then the words.
 *
 * THE BELL counts an item once its "start by" day has come: the deadline less
 * the time the job takes. For now that time is the same for every item, so an
 * item counts from two days before its deadline, which is today plus the
 * next two (the owner, 27 October 2026: due Thursday enters on Tuesday). An
 * item with no deadline that a person sent counts from the day it arrived,
 * and its card says how long it has waited ("Asked 3 days ago"), never "Due
 * today". An urgent item always counts. An item Rahat makes for a bigger job
 * may say it starts earlier (the next session's set-up, 30 days ahead; the
 * owner, 29 October 2026). Rahat's own estimate of how long a job takes comes
 * later (#398). Once the school has a calendar for the session, the two days
 * are school days (inSchoolDays): an item due on a Monday enters on the
 * Thursday before when Saturday is off.
 *
 * Pure: no Supabase, no React.
 */

import { addDays } from "@/lib/attendance/register";
import { schoolDaysBefore, type DatedCalendar } from "@/lib/calendar/days";
import { formatDate } from "@/lib/dates";

/** How many days the bell looks ahead, counting today. */
export const BELL_DAYS = 3;

/**
 * What the card says before how long an undated item has waited ("Asked 3
 * days ago"); "Sent back" for a document returned to its sender; "The
 * oldest came in" for one card that stands for several; "Proposed" for a
 * change Rahat proposed in a chat, waiting for Approve (./rahat-card-items.ts);
 * "Handed to you" for a department's message its head or the admin handed on
 * (lib/requests/news.ts); "Reached you" for late work that moved up the line
 * to the person (lib/requests/late.ts).
 */
export type ArrivedVerb =
  | "Asked"
  | "Sent"
  | "Sent back"
  | "Applied"
  | "The oldest came in"
  | "Proposed"
  | "Prepared while you were away"
  | "Handed to you"
  | "Reached you";

export type WaitingItem = {
  /** Stable for the same piece of work, so a person's clearing can name it. */
  key: string;
  /** What it is, in a line: "Your class: 8-B". */
  what: string;
  /** A second line, when there is more to say: "12 of 35 marked". */
  detail: string | null;
  /** The deadline, YYYY-MM-DD in India, or null. */
  dueOn: string | null;
  /** When it reached the person, YYYY-MM-DD in India: for an undated item's card and the order. */
  arrivedOn: string;
  /** An undated item a person sent counts in the bell from arrival; Rahat's own reminders don't. */
  arrived: ArrivedVerb | null;
  /** Marked urgent by whoever sent it: pinned on top. */
  urgent: boolean;
  /**
   * How many days before its deadline the item enters the bell, for a job
   * bigger than most; otherwise the bell's window (BELL_DAYS less today).
   */
  startsBefore?: number;
  /** The day it enters the bell, when its list counted the window in school days (inSchoolDays). */
  startsOn?: string;
  /**
   * A request sent to this member of staff, or one of a department's they are handling: what passes to a colleague
   * after their last day, as staff_leaving_stands() counts 'request' and 'handling' (#988 item 1). Unset otherwise.
   */
  passesOn?: boolean;
  /** Where it is done. */
  href: string;
  /** The button's words: "Take attendance". */
  action: string;
  /**
   * The button clears the item (Clear, or a board circular's Done) instead
   * of opening `href`: news that asks nothing more, such as a child marked
   * absent today (./child-attendance.ts) or a notice with no deadline
   * (lib/notices/parent-items.ts, staff-items.ts).
   */
  clears?: boolean;
  /** With `clears`: Clear all beside the heading takes it too (./clear-all.ts), as it does a piece of homework and a family's notice with no deadline. */
  clearsWithAll?: boolean;
  /**
   * With `clears`: the words of a second, plainer link to `href`, so the card
   * that answers in place still opens the thing (a board circular's "Read it").
   */
  alsoOpens?: string;
  /**
   * One of the person's own promises (its diary entry's id): the button,
   * "Done", marks the promise done instead of opening `href`
   * (./promise-items.ts; the memory plan, Q1). The side drawing it
   * hands that button in, as it does Clear.
   */
  promise?: string;
  /**
   * The promise is one Rahat picked up from the person's note (the memory
   * plan, pull request 9): beside Done it carries "Not promised".
   */
  promiseByRahat?: boolean;
  /**
   * One of the person's own reminders (its id), due now: the button, "Done",
   * finishes it instead of opening `href`, and "In 1 hour" sits beside it
   * (lib/reminders/view.ts; the owner, 6 November 2026). The side drawing it
   * hands those buttons in, as it does a promise's.
   */
  reminder?: string;
  /**
   * A card Rahat raised because the calendar changed under a cover (its id
   * and the step it proposes; docs/recheck.md): the buttons, Call off or Put
   * back with Keep beside it, answer it instead of opening `href`. The side
   * drawing it hands those buttons in, as it does a reminder's.
   */
  recheck?: { card: string; step: "call_off" | "put_back" };
  /**
   * A card Rahat worked out because the calendar closed a day something else
   * dated was arranged for (lib/recheck/dated-items.ts; docs/recheck.md):
   * the meeting, test or exam week, the closure that raised it, and the step it
   * proposes. Its buttons, the step and Keep, answer it in place; "open"
   * proposes no step, so its main button opens `href`. The side drawing it
   * hands those buttons in, as it does a cover's card.
   */
  datedRecheck?: { flow: "meeting" | "test" | "exam"; ref: string; key: string; step: "cancel_days" | "move" | "open"; many: boolean };
  /**
   * Rahat's own work, such as a card it proposed, waiting for Approve: the
   * card carries the "From Rahat" tag (docs/rahat-bar.md, decision 17).
   */
  fromRahat?: boolean;
};

/** Whether the item carries buttons of its own (Clear, Done, a card's answers) in place of the link to `href`. */
export function answersInPlace(item: Pick<WaitingItem, "clears" | "promise" | "reminder" | "recheck" | "datedRecheck">): boolean {
  return Boolean(item.clears || item.promise || item.reminder || item.recheck || item.datedRecheck);
}

/** The day the work should start: the deadline less the bell's window, or less the item's own lead. */
export function startBy(item: Pick<WaitingItem, "dueOn" | "startsBefore" | "startsOn">): string | null {
  if (!item.dueOn) return null;
  if (item.startsOn) return item.startsOn;
  return addDays(item.dueOn, -(item.startsBefore ?? BELL_DAYS - 1));
}

/**
 * The list with the bell's window counted in school days for each dated item
 * whose session has a calendar (lib/calendar/days.ts, the whole school's
 * week and days). An item with its own lead, or due in a session with no
 * calendar yet, keeps ordinary days.
 */
export function inSchoolDays<T extends WaitingItem>(items: readonly T[], calendars: readonly DatedCalendar[]): T[] {
  return items.map((item) => {
    const due = item.dueOn;
    if (!due || item.startsBefore !== undefined) return item;
    const session = calendars.find((c) => c.startsOn <= due && due <= c.endsOn);
    if (!session || session.calendar.saturdays === null) return item;
    return { ...item, startsOn: schoolDaysBefore(calendars, due, BELL_DAYS - 1, null) };
  });
}

/** Whether the item counts in the bell today. */
export function inBell(item: WaitingItem, today: string): boolean {
  if (item.urgent) return true;
  const start = startBy(item);
  if (start) return start <= today;
  return item.arrived !== null && item.arrivedOn <= today;
}

/** Where the item falls in the order: Urgent, Due soon, then the rest. */
export type Standing = "urgent" | "soon" | "later";

export function standing(item: WaitingItem, today: string): Standing {
  if (item.urgent) return "urgent";
  return inBell(item, today) ? "soon" : "later";
}

const RANK: Record<Standing, number> = { urgent: 0, soon: 1, later: 2 };

/** An item's date for the order: its deadline, or the day it arrived. */
const dateOf = (item: WaitingItem) => item.dueOn ?? item.arrivedOn;

/**
 * Where habit puts an item among those equally urgent and due the same day:
 * the hour the person usually opens its page, or null for a page they have
 * no habit for. Only the tie-break passes one (lib/habits/guesses.ts).
 */
export type HabitRank = (item: WaitingItem) => number | null;

/** The earlier usual hour first, and a page the person usually opens before one they do not. */
function byHabit(a: WaitingItem, b: WaitingItem, rank: HabitRank | undefined): number {
  if (!rank) return 0;
  const ra = rank(a);
  const rb = rank(b);
  if (ra === null || rb === null) return ra === rb ? 0 : ra === null ? 1 : -1;
  return ra - rb;
}

/** The list in its order, a new array; with a habit rank, it breaks ties before the words do. */
export function inOrder<T extends WaitingItem>(items: readonly T[], today: string, rank?: HabitRank): T[] {
  return [...items].sort(
    (a, b) =>
      RANK[standing(a, today)] - RANK[standing(b, today)] ||
      dateOf(a).localeCompare(dateOf(b)) ||
      byHabit(a, b, rank) ||
      a.what.localeCompare(b.what, "en", { numeric: true }) ||
      a.key.localeCompare(b.key),
  );
}

/** How many count in the bell. */
export function bellCount(items: readonly WaitingItem[], today: string): number {
  return items.filter((i) => inBell(i, today)).length;
}

/** Whole days from one YYYY-MM-DD to another. */
function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/**
 * When, in words, for the card: "Due today", "Due tomorrow", "Due in 2 days",
 * "Due 14 Nov 2026", "Overdue: due 12 Nov 2026"; for an undated item a person
 * sent, how long it has waited ("Asked today", "Asked yesterday", "Asked 3
 * days ago"). Null when there is nothing to say.
 */
export function whenWords(item: WaitingItem, today: string): string | null {
  if (item.dueOn) {
    const days = daysBetween(today, item.dueOn);
    if (days < 0) return `Overdue: due ${formatDate(item.dueOn)}`;
    if (days === 0) return "Due today";
    if (days === 1) return "Due tomorrow";
    if (days < BELL_DAYS) return `Due in ${days} days`;
    return `Due ${formatDate(item.dueOn)}`;
  }
  if (!item.arrived) return null;
  const ago = daysBetween(item.arrivedOn, today);
  if (ago <= 0) return `${item.arrived} today`;
  if (ago === 1) return `${item.arrived} yesterday`;
  return `${item.arrived} ${ago} days ago`;
}

/** The bell's name for a screen reader, and its count in the tab title. */
export const BELL_COPY = {
  heading: "Waiting for you",
  label: (count: number) => (count === 0 ? "Waiting for you: nothing today" : `Waiting for you: ${count}`),
  /** The bell's name when the list could not be read: never "nothing today". */
  labelFailed: "Waiting for you: couldn't load",
  /** A quiet day, for a screen reader; what is seen is the tick and `quiet`. */
  none: "Nothing is waiting for you today.",
  quiet: "All clear",
  later: (count: number) => (count === 1 ? "1 more, not due yet" : `${count} more, not due yet`),
  failed: "Couldn't load what's waiting for you. Reload the page to try again.",
  home: "Home",
  urgent: "Urgent",
  /** The tag on Rahat's own work (docs/rahat-bar.md, decision 17). */
  fromRahat: "From Rahat",
  /** The tab title: "(2) Rahat". */
  title: (count: number, title: string) => (count > 0 ? `(${count}) ${title}` : title),
} as const;
