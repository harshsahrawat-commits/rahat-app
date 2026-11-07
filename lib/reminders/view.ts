/**
 * Reminders as the person sees them (the owner, 6 November 2026, answering
 * #622): when a member of staff says "remind", Rahat sets a reminder, and at
 * its time it shows on whatever Rahat page is open, or on the next one they
 * open, until they press Done or "In an hour". It shows in the bar across
 * the top of the page (components/app/ReminderBar.tsx), in "Waiting for you"
 * and in the bell. A reminder goes off once, or every day, week or month;
 * with no time named, at 8:00 am. It shows only from its own time, never
 * early, unlike a promise in the diary, which enters the bell two school days
 * before its day.
 *
 * Each of the person's reminders is listed under Reminders on Your chats
 * (?view=reminders), with when it goes off next and Stop.
 *
 * The rows are the person's own (rahat_reminders, migration
 * 20261106210000), read in ./read.ts; the routes under
 * app/api/rahat/reminders/ answer them shaped here, and carry out Done,
 * "In an hour" and Stop under the person's own sign-in.
 *
 * Pure, so the browser shares the words and the shape: no Supabase, no React.
 */

import { addDays, todayInIndia } from "@/lib/attendance/register";
import { clockInIndia, clockWords, dateWords, runWords } from "@/lib/agent/schedule";
import type { WaitingItem } from "@/lib/waiting/items";

export type ReminderRepeats = "daily" | "weekly" | "monthly";

/** One of the person's reminders, as ./read.ts reads it. */
export type FoundReminder = {
  id: string;
  words: string;
  firstAt: string;
  repeats: ReminderRepeats | null;
  /** When it shows next; null once a one-off is done, or any reminder stopped. */
  dueAt: string | null;
  doneAt: string | null;
  stoppedAt: string | null;
};

/** A due reminder, as the bar across the top of the page draws it. */
export type DueReminder = {
  id: string;
  words: string;
  /** When it was for: "4 pm today", "8 am yesterday", "8 am on Tuesday, 3 November 2026". */
  at: string;
};

/** A reminder as the Reminders list on Your chats draws it. */
export type ShownReminder = {
  id: string;
  words: string;
  /** "Every Friday at 4 pm", or "Friday, 13 November 2026 at 8 am" for one that goes off once. */
  when: string;
  /** "Friday, 13 November 2026 at 8 am"; null once it is done or stopped. */
  next: string | null;
  /** It is showing now, waiting for Done. */
  due: boolean;
  /** The day a one-off was done; null otherwise. */
  doneOn: string | null;
  /** The day it was stopped; null while it is set. */
  stoppedOn: string | null;
};

export const REMINDER_WORDS = {
  tag: "Reminder",
  title: "Reminders",
  barLabel: "Your reminders",
  intro:
    "What Rahat reminds you of, at the times you asked. At its time a reminder shows across the top of whatever Rahat page is open, and in Waiting for you, until you press Done. To set one, ask Rahat: remind me to call Aarav's mother on Friday at 4 pm.",
  loading: "Reading your reminders…",
  none: "You have no reminders yet. Ask Rahat for one from the box at the top of any page: remind me to …",
  next: "Next:",
  showing: "Showing now.",
  doneOn: (day: string) => `Done on ${day}.`,
  stoppedOn: (day: string) => `Stopped on ${day}.`,
  done: "Done",
  doneLabel: (what: string) => `Done: ${what}`,
  later: "In an hour",
  laterLabel: (what: string) => `Remind me again in an hour: ${what}`,
  saving: "Saving…",
  stop: "Stop",
  stopLabel: (what: string) => `Stop: ${what}`,
  sure: "Stop it for good? Rahat won't remind you of it again; you can ask for a new one.",
  stopIt: "Stop it",
  keep: "Keep it",
  stopping: "Stopping…",
  /** Under a reminder Rahat set, on its card. */
  see: "See your reminders",
  /** The second line of its item in "Waiting for you" and the bell. */
  itemDetail: (at: string) => `Your reminder, for ${at}`,
  /** Under the bar when more are due than it shows. */
  more: (n: number) => (n === 1 ? "1 more reminder in Waiting for you" : `${n} more reminders in Waiting for you`),
  /** The refusals Done, "In an hour" and Stop can meet. */
  notYours: "This reminder is not yours.",
  finished: "This reminder has already finished.",
} as const;

/** How long "In an hour" puts a reminder off. */
export const LATER_MS = 60 * 60_000;

/** How much of a reminder's words a line shows. */
const SHOWN = 120;

/** A reminder's words as one line, as every list shows them. */
export function reminderLine(words: string): string {
  const line = words.split("\n")[0]!.trim();
  return line.length > SHOWN ? `${line.slice(0, SHOWN - 1).trimEnd()}…` : line;
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

/** 1 as "1st", 22 as "22nd", 13 as "13th". */
function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
}

/** When a reminder goes off, in words: "Every day at 8 am", "Every Friday at 4 pm", "Every month on the 13th at 8 am", or the one time. */
export function reminderWhen(r: Pick<FoundReminder, "firstAt" | "repeats">): string {
  const first = new Date(r.firstAt);
  const at = clockWords(clockInIndia(first));
  const day = todayInIndia(first);
  switch (r.repeats) {
    case "daily":
      return `Every day at ${at}`;
    case "weekly":
      return `Every ${WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()]} at ${at}`;
    case "monthly":
      return `Every month on the ${ordinal(Number(day.slice(8)))} at ${at}`;
    default:
      return runWords(first);
  }
}

/** When a due reminder was for, beside today: "4 pm today", "8 am yesterday", "8 am on Tuesday, 3 November 2026". */
export function dueWords(dueAt: string, today: string): string {
  const at = new Date(dueAt);
  const clock = clockWords(clockInIndia(at));
  const day = todayInIndia(at);
  if (day === today) return `${clock} today`;
  if (day === addDays(today, -1)) return `${clock} yesterday`;
  return `${clock} on ${dateWords(day)}`;
}

export function dueReminder(r: FoundReminder & { dueAt: string }, today: string): DueReminder {
  return { id: r.id, words: reminderLine(r.words), at: dueWords(r.dueAt, today) };
}

export function shownReminder(r: FoundReminder, now: Date): ShownReminder {
  const stopped = r.stoppedAt !== null;
  return {
    id: r.id,
    words: r.words,
    when: reminderWhen(r),
    next: r.dueAt && !stopped ? runWords(new Date(r.dueAt)) : null,
    due: r.dueAt !== null && !stopped && Date.parse(r.dueAt) <= now.getTime(),
    doneOn: !stopped && r.dueAt === null && r.doneAt ? dateWords(todayInIndia(new Date(r.doneAt))) : null,
    stoppedOn: stopped ? dateWords(todayInIndia(new Date(r.stoppedAt!))) : null,
  };
}

/** The Reminders list's address on Your chats. */
export const remindersHref = (school: string) => `/${school}/chats?view=reminders`;

/**
 * A due reminder as an item of "Waiting for you" and the bell: it counts
 * from its own day (only a due one is listed, so from its own time), and its
 * button, Done, carries the reminder out instead of opening a page; "In an
 * hour" sits beside it. The row in the bell opens the Reminders list.
 */
export function reminderItem(slug: string, r: FoundReminder & { dueAt: string }, today: string): WaitingItem {
  const day = todayInIndia(new Date(r.dueAt));
  return {
    key: `reminder:${r.id}`,
    what: reminderLine(r.words),
    detail: REMINDER_WORDS.itemDetail(dueWords(r.dueAt, today)),
    dueOn: day,
    arrivedOn: day,
    // The person's own reminder, not something sent to them.
    arrived: null,
    urgent: false,
    // Never early: it enters the bell on its own day, and only once its time has come.
    startsBefore: 0,
    href: remindersHref(slug),
    action: REMINDER_WORDS.done,
    reminder: r.id,
  };
}
