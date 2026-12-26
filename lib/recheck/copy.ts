/**
 * The words of the cards Rahat raises because the school calendar closed a
 * day something was arranged for (docs/recheck.md, "Everything else dated"):
 * a meeting or class on My calendar, a test, and an exam week's "Marks due
 * by"; the note to a notice's sender when its deadline closes; and the note
 * to a meeting's organiser when a teaching group it invites closes. Each card
 * names the change
 * and the step proposed, with Keep beside it, and is tagged "From Rahat".
 * Plain apostrophes, sentence case, no exclamation marks. The cover's own
 * cards keep their words in app/[school]/cover/copy.ts.
 *
 * Pure: no Supabase, no React.
 */

import { addDays } from "@/lib/calendar/days";

const WEEKDAY_DAY = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

/** "Saturday 14 November". */
export function dayNamed(iso: string): string {
  return WEEKDAY_DAY.format(new Date(`${iso}T00:00:00Z`)).replace(",", "");
}

/** "today", "tomorrow" or "on Saturday 14 November". */
export function whenSaid(iso: string, today: string): string {
  if (iso === today) return "today";
  if (iso === addDays(today, 1)) return "tomorrow";
  return `on ${dayNamed(iso)}`;
}

/** The days of one card, in a sentence: "on Saturday 14 November", "on Saturday 7 November and Saturday 14 November", "on 3 days from Saturday 7 November". */
export function daysSaid(days: readonly string[], today: string): string {
  if (days.length === 1) return whenSaid(days[0]!, today);
  if (days.length === 2) return `on ${dayNamed(days[0]!)} and ${dayNamed(days[1]!)}`;
  return `on ${days.length} days from ${dayNamed(days[0]!)}`;
}

/** The steps a worked-out card proposes. */
export type DatedStep = "cancel_days" | "move";

export const DATED_COPY = {
  meeting: {
    what: (title: string, days: readonly string[], today: string) => `Cancel ${title} ${daysSaid(days, today)}?`,
    /** `why` is the calendar's reason: "Diwali break", "Second Saturday". */
    detail: (why: string, many: boolean) =>
      `The calendar now closes the school ${many ? "those days" : "that day"} (${why}). It is held until you cancel it, and everyone invited is told if you do.`,
  },
  test: {
    what: (name: string, group: string, to: string) => `Move ${name}, ${group}, to ${dayNamed(to)}?`,
    /** No school day comes soon enough to propose one. */
    whatNoDay: (name: string, group: string) => `Change the date of ${name}, ${group}?`,
    detail: (on: string, why: string) => `The calendar now closes ${dayNamed(on)} for this group (${why}). The test stays on that day until you move it.`,
  },
  exam: {
    what: (name: string, to: string) => `Make the marks of ${name} due by ${dayNamed(to)}?`,
    /** No school day comes soon enough to propose one: the admin changes it on the school calendar. */
    whatNoDay: (name: string) => `Change the date the marks of ${name} are due?`,
    detail: (due: string, why: string) => `The calendar now closes ${dayNamed(due)}, the day they are due (${why}). Tests of that week with no date of their own stay due that day until it is changed.`,
  },
  /** A note in "For your information" for a meeting's organiser when a teaching group it invites closes (C4). */
  reach: {
    /** A group closed today is open to the end of the day: it closes today, and has closed from tomorrow. */
    what: (group: string, closedOn: string, title: string, today: string) =>
      `${group} ${closedOn < today ? "closed" : "closes"} on ${dayNamed(closedOn)}, and ${title} still invites it`,
    detail: (next: string) => `From ${dayNamed(next)} nobody from that group is invited. Change it on My calendar to invite others, or cancel it.`,
    action: "Open My calendar",
  },
  /** A note in "For your information" for a notice's sender: notices are never changed, so nothing is asked. */
  notice: {
    what: (title: string, due: string) => `The calendar now closes ${dayNamed(due)}, the deadline of ${title}`,
    detail: (audience: string, why: string) => `${why} · ${audience} still see that deadline. To give another, open the notice and use Withdraw & edit while you can still write to them.`,
    action: "Open notice",
  },
  action: { cancel_days: { one: "Cancel day", many: "Cancel days" }, move: "Move it", open: "Change date" },
  keep: { meeting: "Keep it", test: "Keep date", exam: "Keep date" },
  label: (button: string, what: string) => `${button}: ${what}`,
  saving: "Saving…",
  /** The card no longer stands: the calendar or the arrangement changed since the page was drawn. */
  changed: "This has changed since the page was drawn. Reload the page to see where things stand.",
  signIn: "Your sign-in has ended. Sign in again, then answer it.",
  notStaff: "This isn't a school you work at.",
  failed: "Couldn't save that. Try again in a moment.",
} as const;
