/**
 * "Tell staff and families?" (the owner's answer 3 of 30 October 2026): when
 * the admin adds, changes or removes a day of the calendar that falls in the
 * next seven days, Rahat offers to tell every member of staff and the
 * families of the day's Classes, showing the sentence it would send ("School
 * is closed on Tue, 4 Nov 2026: Heavy rain"). If the admin says yes,
 * announce_calendar_change() keeps that sentence and it reaches their "For
 * your information" (lib/waiting/calendar-items.ts). A change further ahead
 * just appears in the calendar, and so does the year planner's first save.
 *
 * Pure: plain calendar days, no Supabase, no React. Tested in announce.test.ts.
 */

import { addDays, type DayKind } from "./days";

/** How many days ahead a change makes Rahat ask: today and the seven after it. */
export const TELL_DAYS = 7;

/** The longest sentence an announcement keeps (calendar_announcements_what_check). */
export const TELL_LIMIT = 200;

/** A day as the sentence needs it; `classes` is null for the whole school, else "Class VII" or "Nursery to UKG". */
export type TellDay = { kind: DayKind; name: string; startsOn: string; endsOn: string; classes: string | null };

export type CalendarChange =
  | { change: "added"; day: TellDay }
  | { change: "changed"; day: TellDay; before: TellDay }
  | { change: "removed"; day: TellDay };

/** Whether a day touches today or the seven days after it. */
export function inTellWindow(day: Pick<TellDay, "startsOn" | "endsOn">, today: string): boolean {
  return day.endsOn >= today && day.startsOn <= addDays(today, TELL_DAYS);
}

/** Whether Rahat asks the admin to tell people: the day, or what it was before, falls in the window. */
export function asksToTell(change: CalendarChange, today: string): boolean {
  return inTellWindow(change.day, today) || (change.change === "changed" && inTellWindow(change.before, today));
}

const PARTS = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** "Tue, 4 Nov 2026". */
export function shortDay(iso: string): string {
  const parts = PARTS.formatToParts(new Date(`${iso}T00:00:00Z`));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("weekday")}, ${get("day")} ${get("month")} ${get("year")}`;
}

/** "on Tue, 4 Nov 2026", or "from Fri, 6 Nov 2026 to Tue, 10 Nov 2026". */
function when(day: Pick<TellDay, "startsOn" | "endsOn">): string {
  return day.startsOn === day.endsOn ? `on ${shortDay(day.startsOn)}` : `from ${shortDay(day.startsOn)} to ${shortDay(day.endsOn)}`;
}

/** " for Class VII", or nothing for the whole school. */
const forWhom = (day: TellDay) => (day.classes ? ` for ${day.classes}` : "");

/** What a day is, in a sentence: "School is closed on Tue, 4 Nov 2026: Heavy rain", "PTM for Class X on Sat, 7 Nov 2026". */
function about(day: TellDay): string {
  switch (day.kind) {
    case "closed":
      return `School is closed${forWhom(day)} ${when(day)}: ${day.name}`;
    case "open":
      return `School is open${forWhom(day)} ${when(day)}: ${day.name}`;
    default:
      return `${day.name}${forWhom(day)} ${when(day)}`;
  }
}

/** The dates alone, for what a changed day was: "Sat, 7 Nov 2026", "Fri, 6 Nov 2026 to Tue, 10 Nov 2026". */
function dates(day: Pick<TellDay, "startsOn" | "endsOn">): string {
  return day.startsOn === day.endsOn ? shortDay(day.startsOn) : `${shortDay(day.startsOn)} to ${shortDay(day.endsOn)}`;
}

/**
 * The sentence Rahat would send, cut to the 200 characters an announcement
 * keeps (a day's name is at most 80, so only a long list of Classes comes
 * near).
 */
export function tellSentence(change: CalendarChange): string {
  let text: string;
  if (change.change === "added") text = about(change.day);
  else if (change.change === "removed") text = `Taken off the calendar: ${change.day.name}${forWhom(change.day)}, ${dates(change.day)}`;
  else {
    const moved = change.before.startsOn !== change.day.startsOn || change.before.endsOn !== change.day.endsOn;
    text = `Changed: ${about(change.day)}${moved ? ` (was ${dates(change.before)})` : ""}`;
  }
  return text.length <= TELL_LIMIT ? text : `${text.slice(0, TELL_LIMIT - 1).trimEnd()}…`;
}
