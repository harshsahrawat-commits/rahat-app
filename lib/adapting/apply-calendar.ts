/**
 * Which days of a school's year planner go into its calendar when its
 * week-two plan is applied (docs/adapting-plan.md, section 5.5). The planner
 * was read into a proposal the Rahat team checked (./proposals.ts,
 * calendarProposal()); ./apply-calendar-db.ts reads what the school's
 * calendar holds and writes what this decides.
 *
 * THE SCHOOL'S OWN CALENDAR STAYS. A day the calendar already has, by the
 * same rule as the admin's Calendar page (alreadyThere(), lib/calendar/planner.ts),
 * is not added a second time; the Saturdays the admin set are kept; and a day
 * an earlier applying put there, which the school then moved or took off, is
 * not put back the way it was. Whatever is left out is named for the Rahat
 * team, never dropped in silence.
 *
 * NO MODEL. Pure: no database.
 */

import type { DayKind, Saturdays } from "@/lib/calendar/days";
import { alreadyThere, type DayThere } from "@/lib/calendar/planner";
import { SATURDAYS_SHORT } from "@/lib/calendar/words";
import { dayInWords, rangeInWords } from "@/lib/school/dates";
import { nameKey, names } from "./apply-lists";
import type { CalendarProposal } from "./proposals";

/** A day of the school's calendar, with the school's own Classes. */
export type DayHeld = DayThere & { kind: DayKind; name: string };

export type CalendarHeld = {
  /** The session's name, as the school has it. */
  session: string;
  /** The whole school's Saturdays; null while the session has no calendar. */
  saturdays: Saturdays | null;
  days: readonly DayHeld[];
  /** The days an earlier applying of the plan added and the school has changed or taken off since. */
  changed: readonly DayHeld[];
  /** The school's Classes in its order. */
  classes: readonly { id: string; name: string }[];
};

const dates = (d: Pick<DayHeld, "startsOn" | "endsOn">) => (d.startsOn === d.endsOn ? (dayInWords(d.startsOn) ?? d.startsOn) : rangeInWords(d.startsOn, d.endsOn));
const named = (d: Pick<DayHeld, "name" | "startsOn" | "endsOn">) => `${d.name} (${dates(d)})`;
const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;

export const CALENDAR_WORDS = {
  notKept: "The reading of the year planner cannot be opened, so nothing was applied. Read the planner again and make a new version of the plan.",
  noSession: (session: string) => `The year planner is for ${session}, a session the school does not have in Rahat, so its calendar waits: the admin adds the session, then put the plan back and apply it again.`,
  noSaturdays: (session: string) =>
    `The year planner does not say which Saturdays are off, and the school has not set them in Rahat, so the calendar of ${session} waits: the admin sets the Saturdays on the Calendar page, then put the plan back and apply it again.`,
  saturdays: (session: string, inRahat: Saturdays, onPlanner: Saturdays) => `The school's calendar of ${session} has ${SATURDAYS_SHORT[inRahat]} and the year planner says ${SATURDAYS_SHORT[onPlanner]}: the calendar stays as it is.`,
  twoSaturdays: (session: string, used: Saturdays, other: Saturdays) =>
    `The school's year planners of ${session} do not agree on the Saturdays: the newest reading says ${SATURDAYS_SHORT[used]}, which is in the calendar, and another says ${SATURDAYS_SHORT[other]}. Ask the school which is right.`,
  untold: (classes: readonly string[] | null) =>
    `The year planner was read before Rahat knew ${classes === null ? "the school's Classes" : names(classes)}, so a day meant for some Classes only may be in the calendar for the whole school: look over its days on the Calendar page.`,
  already: (n: number) => `${many(n, "day", "days")} of the year planner ${n === 1 ? "was" : "were"} already in the school's calendar.`,
  otherName: (there: string, day: string, when: string) => `The calendar already has ${there} on ${when}, so ${day} was not added: if it is a day of its own, the admin adds it on the Calendar page.`,
  noClasses: (days: readonly string[]) => `Not in the calendar, because the year planner names a Class Rahat cannot find in the school: ${names(days)}.`,
  someClasses: (days: readonly string[]) => `In the calendar only for the Classes Rahat found, and the year planner names another: ${names(days)}.`,
  changed: (days: readonly string[]) => `The school has changed or taken off since the plan was last applied, so not added again: ${names(days)}.`,
  left: (n: number) => `${many(n, "line", "lines")} of the year planner ${n === 1 ? "was" : "were"} left out when it was read, with no clear date or name, repeated or outside the session.`,
  // The change lines.
  started: (session: string, saturdays: Saturdays) => `Started the calendar of ${session}, with ${SATURDAYS_SHORT[saturdays]}`,
  added: (d: DayHeld, classes: readonly string[]) => `Added to the calendar: ${d.name}, ${dates(d)}${classes.length > 0 ? `, for ${names(classes)}` : ""}`,
  // Why a put back leaves the calendar standing.
  otherDays: "the calendar has other days in it, or a Class's own Saturdays",
} as const;

/** The names of the Classes a day is for, in the school's order. */
export const classNames = (ids: readonly string[], classes: CalendarHeld["classes"]) => classes.filter((c) => ids.includes(c.id)).map((c) => c.name);

/** The same day, by everything the school can change about it. */
const sameDay = (d: DayHeld) => [d.kind, d.startsOn, d.endsOn, nameKey(d.name), d.wholeSchool ? "" : [...d.classLevelIds].sort().join(",")].join("|");

/** A planner's reading, with the school's own Class for each Class the reader was told of (the ids of the student list in use when it was read). */
export type PlannerRead = { planner: CalendarProposal; classOf: ReadonlyMap<string, string> };

/**
 * What the readings of a session's planners, oldest first, add to the
 * school's calendar: the Saturdays, where the session has no calendar yet and
 * any of them gives them, and each day the calendar does not have. A date
 * sheet says nothing about Saturdays and the holiday list read after it does,
 * so the Saturdays are settled over all of them before a day is left waiting.
 */
export function calendarToAdd(readings: readonly PlannerRead[], held: CalendarHeld): { saturdays: Saturdays | null; days: DayHeld[]; notes: string[] } {
  const given = [...new Set(readings.flatMap((r) => r.planner.saturdays ?? []))];
  const newest = readings.flatMap((r) => r.planner.saturdays ?? []).at(-1) ?? null;
  if (held.saturdays === null && newest === null) return { saturdays: null, days: [], notes: [CALENDAR_WORDS.noSaturdays(held.session)] };
  const changed = new Set(held.changed.map(sameDay));
  const days: DayHeld[] = [];
  const [noClasses, someClasses, changedSince, otherNames]: string[][] = [[], [], [], []];
  // The school's Classes a reader that called a day the whole school's had not been told of.
  const untold = new Set<string>();
  let already = 0;
  for (const { planner, classOf } of readings) {
    const told = new Set(classOf.values());
    const onCalendar = [...held.days, ...days];
    const there = alreadyThere(onCalendar);
    for (const d of planner.days) {
      const found = d.wholeSchool ? [] : [...new Set(d.classes.flatMap((c) => classOf.get(c) ?? []))];
      if (!d.wholeSchool && found.length === 0) {
        noClasses!.push(named(d));
        continue;
      }
      const day: DayHeld = { kind: d.kind, name: d.name, startsOn: d.startsOn, endsOn: d.endsOn, wholeSchool: d.wholeSchool, classLevelIds: found };
      if (there(day)) {
        const same = onCalendar.filter((h) => h.kind === d.kind && h.startsOn === d.startsOn && h.endsOn === d.endsOn);
        if (!same.some((h) => nameKey(h.name) === nameKey(d.name))) otherNames!.push(CALENDAR_WORDS.otherName(names([...new Set(same.map((h) => h.name))]), d.name, dates(d)));
        else if (same.some((h) => held.days.includes(h))) already++;
        continue;
      }
      if (changed.has(sameDay(day))) {
        changedSince!.push(named(d));
        continue;
      }
      if (d.wholeSchool) for (const c of held.classes) if (!told.has(c.id)) untold.add(c.id);
      if (!d.wholeSchool && (d.flags.includes("classes") || d.classes.some((c) => !classOf.has(c)))) someClasses!.push(`${named(d)} for ${names(classNames(found, held.classes))}`);
      days.push(day);
    }
  }
  const left = readings.reduce((n, r) => n + r.planner.left, 0);
  return {
    saturdays: held.saturdays === null ? newest : null,
    days,
    notes: [
      ...given.filter((s) => s !== (held.saturdays ?? newest)).map((s) => (held.saturdays !== null ? CALENDAR_WORDS.saturdays(held.session, held.saturdays, s) : CALENDAR_WORDS.twoSaturdays(held.session, newest!, s))),
      ...(already > 0 ? [CALENDAR_WORDS.already(already)] : []),
      ...otherNames!,
      ...(changedSince!.length > 0 ? [CALENDAR_WORDS.changed(changedSince!)] : []),
      ...(noClasses!.length > 0 ? [CALENDAR_WORDS.noClasses(noClasses!)] : []),
      ...(someClasses!.length > 0 ? [CALENDAR_WORDS.someClasses(someClasses!)] : []),
      ...(untold.size > 0 ? [CALENDAR_WORDS.untold(untold.size === held.classes.length ? null : classNames([...untold], held.classes))] : []),
      ...(left > 0 ? [CALENDAR_WORDS.left(left)] : []),
    ],
  };
}
