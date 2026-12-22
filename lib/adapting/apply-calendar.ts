/**
 * Which days of a school's year planner go into its calendar when its
 * week-two plan is applied (docs/adapting-plan.md, section 5.5). The planner
 * was read into a proposal the Rahat team checked (./proposals.ts,
 * calendarProposal()); ./apply-calendar-db.ts reads what the school's
 * calendar holds and writes what this decides.
 *
 * THE SCHOOL'S OWN CALENDAR STAYS, Class by Class. A Class whose calendar has
 * a day, on the planner's dates or under its name on others, is not given it a
 * second time; the Saturdays the admin set are kept; and a day an earlier
 * applying put there, which the school then moved or took off, is not put back
 * the way it was. The Classes that do not have the day get it. Where two of the
 * planners give one day different dates, the newest reading's go in. Whatever
 * is left out is named for the Rahat team, never dropped in silence.
 *
 * NO MODEL. Pure: no database.
 */

import { daysBetween, type DayKind, type Saturdays } from "@/lib/calendar/days";
import { SATURDAYS_SHORT } from "@/lib/calendar/words";
import { dayInWords, rangeInWords, rangesOverlap } from "@/lib/school/dates";
import { nameKey, names } from "./apply-lists";
import type { CalendarProposal, ProposedDay } from "./proposals";

/** A day of the school's calendar, with the school's own Classes. */
export type DayHeld = { kind: DayKind; name: string; startsOn: string; endsOn: string; wholeSchool: boolean; classLevelIds: readonly string[] };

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
  // In these three, `who` is the Classes a line is about where it is not about the whole school, as " for Class IV".
  otherName: (there: string, day: string, when: string, who = "") => `The calendar already has ${there} on ${when}, so ${day} was not added${who}: if it is a day of its own, the admin adds it on the Calendar page.`,
  moved: (day: string, inRahat: string, onPlanner: string, who = "") =>
    `The calendar already has ${day}${who} on ${inRahat}, and the year planner says ${onPlanner}: the calendar stays as it is. If the planner's is a day of its own, the admin adds it on the Calendar page.`,
  twoDates: (session: string, day: string, used: string, other: string, who = "") =>
    `The school's year planners of ${session} do not agree on ${day}${who}: the newest reading says ${used}, which is in the calendar, and another says ${other}. Ask the school which is right.`,
  twoHolidays: (day: string, other: string) => `The calendar has two holidays over some of the same dates, which may be one: ${day} and ${other}. Look them over on the Calendar page.`,
  onlyFor: (days: readonly string[]) => `Added only for the Classes that had no such day: ${names(days)}.`,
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

const sameDates = (a: DayHeld, b: DayHeld) => a.kind === b.kind && a.startsOn === b.startsOn && a.endsOn === b.endsOn;
const sameName = (a: DayHeld, b: DayHeld) => a.kind === b.kind && nameKey(a.name) === nameKey(b.name);
/** Everyone who is in no Class: a day of the whole school is for them too. */
const WHOLE = "";
const isFor = (d: DayHeld, who: string) => d.wholeSchool || d.classLevelIds.includes(who);
const everyoneOf = (d: DayHeld, classes: CalendarHeld["classes"]) => (d.wholeSchool ? [WHOLE, ...classes.map((c) => c.id)] : d.classLevelIds);
/** A day for some of the people it was for, or null where that leaves no Class and not the whole school. */
function onlyThose(d: DayHeld, who: readonly string[], classes: CalendarHeld["classes"]): DayHeld | null {
  if (who.length === everyoneOf(d, classes).length) return d;
  const left = who.filter((w) => w !== WHOLE);
  return left.length > 0 ? { ...d, wholeSchool: false, classLevelIds: left } : null;
}

/** Whether the planner has this very day of the calendar in a line of its own, so that no other line of it is about that day. */
const itself = (h: DayHeld, who: string, onPlanner: readonly DayHeld[]) => onPlanner.some((p) => sameDates(p, h) && sameName(p, h) && isFor(p, who));

/**
 * A name the planner or the calendar has on more than one date (a PTM each
 * term) is a day that comes again, so two dates of it are one day moved only
 * where they are this many days apart or fewer.
 */
const MOVED_WITHIN = 14;

/**
 * The days of a calendar that are a planner's day on other dates, for one
 * Class: every one of its kind and name that shares a date with it, or else
 * the nearest.
 */
function movedFrom(day: DayHeld, who: string, calendar: readonly DayHeld[], onPlanner: readonly DayHeld[]): DayHeld[] {
  const [there, again] = [calendar, onPlanner].map((all) => all.filter((h) => sameName(h, day) && isFor(h, who)));
  const others = there!.filter((h) => !itself(h, who, onPlanner));
  const over = others.filter((h) => rangesOverlap(h, day));
  if (over.length > 0) return over;
  const apart = (h: DayHeld) => (h.startsOn > day.endsOn ? daysBetween(day.endsOn, h.startsOn) : daysBetween(h.endsOn, day.startsOn));
  const [nearest] = [...others].sort((a, b) => apart(a) - apart(b));
  const comesAgain = there!.length > 1 || again!.length > 1;
  return nearest && (!comesAgain || apart(nearest) <= MOVED_WITHIN) ? [nearest] : [];
}

/**
 * Who a planner's day still has to be given to, and what the calendar says
 * for the others: `held` is the school's own days, `days` what the older
 * planners add.
 */
function whoHasIt(day: DayHeld, onPlanner: readonly DayHeld[], held: CalendarHeld, days: readonly DayHeld[]) {
  const without: string[] = [];
  // Each with the Classes it is about: other dates the day is on, other names its dates have.
  const [moved, otherNames] = [new Map<string, string[]>(), new Map<string, string[]>()];
  const add = (to: Map<string, string[]>, key: string, who: string) => to.set(key, [...(to.get(key) ?? []), who]);
  const off: string[] = [];
  let calledThen = "";
  let schoolsOwn = false;
  for (const who of everyoneOf(day, held.classes)) {
    const here = [...held.days, ...days].filter((h) => sameDates(h, day) && isFor(h, who));
    // An older planner's day for some Classes gives way to a newer one's for the whole school.
    const same = here.find((h) => sameName(h, day) && (h.wholeSchool || !day.wholeSchool || held.days.includes(h)));
    const takenOff = held.changed.filter((h) => sameDates(h, day) && isFor(h, who));
    const elsewhere = movedFrom(day, who, held.days, onPlanner);
    const others = here.filter((h) => !sameName(h, day) && !itself(h, who, onPlanner)).map((h) => h.name);
    const renamed = takenOff.find((h) => !itself(h, who, onPlanner));
    if (same) schoolsOwn ||= held.days.includes(same);
    else if (takenOff.some((h) => sameName(h, day))) off.push(who);
    else if (elsewhere.length > 0) add(moved, names(elsewhere.map(dates)), who);
    else if (others.length > 0) add(otherNames, names([...new Set(others)]), who);
    else if (renamed) {
      off.push(who);
      calledThen = `, then called ${renamed.name}`;
    } else without.push(who);
  }
  return { without, moved, otherNames, off, calledThen, schoolsOwn };
}

/** A planner's reading, with the school's own Class for each Class the reader was told of (the ids of the student list in use when it was read). */
export type PlannerRead = { planner: CalendarProposal; classOf: ReadonlyMap<string, string> };

/**
 * What the readings of a session's planners, oldest first, add to the
 * school's calendar: the Saturdays, where the session has no calendar yet and
 * any of them gives them, and each day for the Classes that do not have it. A
 * date sheet says nothing about Saturdays and the holiday list read after it
 * does, so the Saturdays are settled over all of them before a day is left
 * waiting.
 */
export function calendarToAdd(readings: readonly PlannerRead[], held: CalendarHeld): { saturdays: Saturdays | null; days: DayHeld[]; notes: string[] } {
  const given = [...new Set(readings.flatMap((r) => r.planner.saturdays ?? []))];
  const newest = readings.flatMap((r) => r.planner.saturdays ?? []).at(-1) ?? null;
  if (held.saturdays === null && newest === null) return { saturdays: null, days: [], notes: [CALENDAR_WORDS.noSaturdays(held.session)] };
  const { classes } = held;
  const forWhom = (who: readonly string[]) => (who.includes(WHOLE) ? "" : ` for ${names(classNames(who, classes))}`);
  let days: DayHeld[] = [];
  let already = 0;
  // Sets, because one planner can be in the case twice.
  const lookOver = new Set<string>();
  const changed = new Set<string>();
  const noClasses = new Set<string>();
  const someClasses = new Set<string>();
  const onlyFor = new Set<string>();
  // The school's Classes a reader that called a day the whole school's had not been told of, and whether there were none to tell it of.
  const untold = new Set<string>();
  let noClassesYet = false;

  for (const { planner, classOf } of readings) {
    const told = new Set(classOf.values());
    const read: { d: ProposedDay; day: DayHeld }[] = [];
    for (const d of planner.days) {
      const found = d.wholeSchool ? [] : [...new Set(d.classes.flatMap((c) => classOf.get(c) ?? []))];
      if (!d.wholeSchool && found.length === 0) noClasses.add(named(d));
      else read.push({ d, day: { kind: d.kind, name: d.name, startsOn: d.startsOn, endsOn: d.endsOn, wholeSchool: d.wholeSchool, classLevelIds: found } });
    }
    const onPlanner = read.map((r) => r.day);
    const adding: DayHeld[] = [];
    for (const { d, day } of read) {
      const { without, moved, otherNames, off, calledThen, schoolsOwn } = whoHasIt(day, onPlanner, held, days);
      for (const [when, who] of moved) lookOver.add(CALENDAR_WORDS.moved(d.name, when, dates(d), forWhom(who)));
      for (const [there, who] of otherNames) lookOver.add(CALENDAR_WORDS.otherName(there, d.name, dates(d), forWhom(who)));
      if (off.length > 0) changed.add(`${named(d)}${forWhom(off)}${calledThen}`);
      const mine = onlyThose(day, without, classes);
      if (mine === null) {
        if (schoolsOwn && moved.size + otherNames.size + off.length === 0) already++;
        continue;
      }

      // The newest planner's day takes the place of an older one's, for the people the two share.
      const older = new Map<DayHeld, string[]>();
      for (const who of without) {
        const theirs = [...days.filter((h) => sameName(h, day) && sameDates(h, day) && isFor(h, who)), ...movedFrom(day, who, days, onPlanner)];
        for (const h of theirs) older.set(h, [...(older.get(h) ?? []), who]);
      }
      for (const [h, who] of older) if (!sameDates(h, day)) lookOver.add(CALENDAR_WORDS.twoDates(held.session, d.name, dates(d), dates(h), forWhom(who)));
      days = days.flatMap((h) => onlyThose(h, everyoneOf(h, classes).filter((who) => !older.get(h)?.includes(who)), classes) ?? []);

      if (d.wholeSchool) {
        noClassesYet ||= classes.length === 0;
        for (const c of classes) if (!told.has(c.id)) untold.add(c.id);
      }
      const text = `${named(d)} for ${names(classNames(mine.classLevelIds, classes))}`;
      if (!d.wholeSchool && (d.flags.includes("classes") || d.classes.some((c) => !classOf.has(c)))) someClasses.add(text);
      if (mine !== day) onlyFor.add(text);
      if (day.kind === "closed") {
        const beside = [...held.days, ...days].filter((h) => h.kind === "closed" && !sameName(h, day) && rangesOverlap(h, day) && without.some((who) => isFor(h, who)));
        for (const h of beside) lookOver.add(CALENDAR_WORDS.twoHolidays(named(d), named(h)));
      }
      adding.push(mine);
    }
    days = [...days, ...adding];
  }
  const left = readings.reduce((n, r) => n + r.planner.left, 0);
  return {
    saturdays: held.saturdays === null ? newest : null,
    days,
    notes: [
      ...given.filter((s) => s !== (held.saturdays ?? newest)).map((s) => (held.saturdays !== null ? CALENDAR_WORDS.saturdays(held.session, held.saturdays, s) : CALENDAR_WORDS.twoSaturdays(held.session, newest!, s))),
      ...(already > 0 ? [CALENDAR_WORDS.already(already)] : []),
      ...lookOver,
      ...(changed.size > 0 ? [CALENDAR_WORDS.changed([...changed])] : []),
      ...(noClasses.size > 0 ? [CALENDAR_WORDS.noClasses([...noClasses])] : []),
      ...(someClasses.size > 0 ? [CALENDAR_WORDS.someClasses([...someClasses])] : []),
      ...(onlyFor.size > 0 ? [CALENDAR_WORDS.onlyFor([...onlyFor])] : []),
      ...(noClassesYet || untold.size > 0 ? [CALENDAR_WORDS.untold(untold.size === classes.length ? null : classNames([...untold], classes))] : []),
      ...(left > 0 ? [CALENDAR_WORDS.left(left)] : []),
    ],
  };
}
