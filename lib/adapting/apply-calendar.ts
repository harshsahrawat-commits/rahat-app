/**
 * Which days of a school's year planner go into its calendar when its
 * week-two plan is applied (docs/adapting-plan.md, section 5.5). The planner
 * was read into a proposal the Rahat team checked (./proposals.ts,
 * calendarProposal()); ./apply-calendar-db.ts reads what the school's
 * calendar holds and writes what this decides.
 *
 * First the planners are put together, the newest reading's dates in place of
 * an older one's (planTogether()); only then is what they say set against the
 * school's calendar. In that order a day the newest planner has moved is never
 * put in on its old date, whatever the school has done with it since.
 *
 * THE SCHOOL'S OWN CALENDAR STAYS, Class by Class. A Class whose calendar has
 * a day, on the planner's dates or under its name on others, is not given it a
 * second time; the Saturdays the admin set are kept; and a day an earlier
 * applying put there, which the school then moved or took off, is not put back
 * the way it was. The Classes that do not have the day get it, except that a
 * holiday or a working day of the whole school goes in for all of it where it
 * can, because Rahat asks only those whether the school is open. Whatever is
 * left out is named for the Rahat team, never dropped in silence.
 *
 * NO MODEL. Pure: no database.
 */

import { addDays, daysBetween, type DayKind, type Saturdays } from "@/lib/calendar/days";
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
  olderDate: (session: string, day: string, newest: string, other: string, who = "") =>
    `An older year planner of ${session} says ${other} for ${day}${who}, and the newest reading says ${newest}: neither was added, for the reason given for the newest.`,
  twoHolidays: (day: string, other: string) => `The calendar has two holidays over some of the same dates, which may be one: ${day} and ${other}. Look them over on the Calendar page.`,
  againOn: (day: string, when: readonly string[]) =>
    `${day} is in the calendar on ${names(when)}, as days of their own. If one of them is an old date, the admin takes it off on the Calendar page.`,
  sameDay: (session: string, day: string, other: string, when: string, who = "") =>
    `The calendar has ${other} and ${day} on ${when}${who}, from two year planners of ${session}: ask the school whether ${other} is on another day now.`,
  // A holiday or a working day of the whole school that some Classes have for themselves.
  wholeToo: (day: string, kind: DayKind, own: readonly string[]) =>
    `${day} is in the calendar for the whole school, since Rahat counts the school as ${kind} only then. ${names(own)} ${own.length === 1 ? "stays" : "stay"} beside it: if the two are one, the admin takes that one off on the Calendar page.`,
  notWhole: (day: string, kind: DayKind) =>
    `${day} is a day for the whole school on the year planner, and the calendar does not have it for every Class. Rahat counts the school itself as ${kind === "closed" ? "open" : "closed"} on those dates, for staff leave too, until the admin settles it on the Calendar page.`,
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
/** Whether these days of a calendar are, between them, a day of this kind for someone on every date of it. */
function onEveryDate(day: DayHeld, who: string, calendar: readonly DayHeld[]): boolean {
  const theirs = calendar.filter((h) => h.kind === day.kind && isFor(h, who));
  for (let on = day.startsOn; on <= day.endsOn; on = addDays(on, 1)) if (!theirs.some((h) => h.startsOn <= on && on <= h.endsOn)) return false;
  return true;
}

/**
 * Two dates of one name are the same day moved only where they are this many
 * days apart or fewer: a PTM each term is a day that comes again, also where
 * each term has a planner of its own.
 */
const MOVED_WITHIN = 14;

/** How many days there are from the end of one day to the start of the other; 0 where they share a date. */
const apart = (a: DayHeld, b: DayHeld) => (rangesOverlap(a, b) ? 0 : a.startsOn > b.endsOn ? daysBetween(b.endsOn, a.startsOn) : daysBetween(a.endsOn, b.startsOn));

/**
 * The days of a calendar that may be a planner's day on other dates, for one
 * Class: every one of its kind and name that shares a date with it, or else
 * those within two weeks, the nearest first. A day the planner has itself, on
 * the calendar's own dates, is no other one moved.
 */
function movedFrom(day: DayHeld, calendar: readonly DayHeld[], onPlanner: readonly DayHeld[]): DayHeld[] {
  const others = calendar.filter((h) => sameName(h, day) && !onPlanner.some((p) => sameName(p, h) && sameDates(p, h)));
  const over = others.filter((h) => rangesOverlap(h, day));
  if (over.length > 0) return over;
  return others.filter((h) => apart(h, day) <= MOVED_WITHIN).sort((a, b) => apart(a, day) - apart(b, day));
}

/** A planner's reading, with the school's own Class for each Class the reader was told of (the ids of the student list in use when it was read). */
export type PlannerRead = { planner: CalendarProposal; classOf: ReadonlyMap<string, string> };

/** A day the planners give, put together, for the people it still stands for. */
type Line = {
  /** Which of the readings it is from, oldest first. */
  reading: number;
  d: ProposedDay;
  day: DayHeld;
  who: string[];
  /** The older planners' dates it takes the place of, and for whom. */
  replaces: { day: DayHeld; who: string[] }[];
  /** Those for whom an older planner had a day of this name already, so it is no other day under a new name. */
  known: string[];
};

/** What one reading says, in the school's own Classes, and the days for no Class of the school. */
function linesOf({ planner, classOf }: PlannerRead, reading: number, classes: CalendarHeld["classes"]): { lines: Line[]; noClasses: string[] } {
  const [lines, noClasses]: [Line[], string[]] = [[], []];
  for (const d of planner.days) {
    const found = d.wholeSchool ? [] : [...new Set(d.classes.flatMap((c) => classOf.get(c) ?? []))];
    const day = { kind: d.kind, name: d.name, startsOn: d.startsOn, endsOn: d.endsOn, wholeSchool: d.wholeSchool, classLevelIds: found };
    if (!d.wholeSchool && found.length === 0) noClasses.push(named(d));
    else lines.push({ reading, d, day, who: [...everyoneOf(day, classes)], replaces: [], known: [] });
  }
  return { lines, noClasses };
}

const daysFor = (who: string, lines: readonly Line[]) => lines.filter((l) => l.who.includes(who)).map((l) => l.day);

/**
 * The planners of a session as one: a newer reading's day takes the place of
 * an older one's of its name, on the same dates or on others, for the people
 * the two share. A day of the whole school goes with its last Class: where
 * newer planners give every Class another date, no one is left on the old one.
 */
function planTogether(readings: readonly (readonly Line[])[], classes: CalendarHeld["classes"]): Line[] {
  let together: Line[] = [];
  for (const read of readings) {
    const before = together.map((l) => ({ ...l, who: [...l.who] }));
    const adding: Line[] = [];
    for (const line of read) {
      const { day } = line;
      const itself = (l: Line) => sameName(l.day, day) && sameDates(l.day, day);
      if (together.some((l) => itself(l) && line.who.every((who) => l.who.includes(who)))) continue;
      const replaces = new Map<DayHeld, string[]>();
      const add = (h: DayHeld, who: string) => !sameDates(h, day) && !replaces.get(h)?.includes(who) && replaces.set(h, [...(replaces.get(h) ?? []), who]);
      for (const who of line.who) {
        if (daysFor(who, before).some((h) => sameName(h, day))) line.known.push(who);
        const same = together.filter((l) => itself(l) && l.who.includes(who));
        // One day takes the place of one: where none shares a date with it, that is the nearest.
        const older = same.length > 0 ? same.map((l) => l.day) : movedFrom(day, daysFor(who, together), daysFor(who, read)).filter((h, i) => i === 0 || rangesOverlap(h, day));
        for (const l of together.filter((l) => older.includes(l.day))) {
          add(l.day, who);
          for (const r of l.replaces) if (r.who.includes(who)) add(r.day, who);
          l.who = l.who.filter((w) => w !== who);
          l.replaces = l.replaces.map((r) => ({ ...r, who: r.who.filter((w) => w !== who) }));
        }
      }
      line.replaces = [...replaces].map(([h, who]) => ({ day: h, who }));
      adding.push(line);
    }
    const all = [...together, ...adding];
    const ofNoClass = (l: Line) => classes.length > 0 && !all.some((o) => sameName(o.day, l.day) && sameDates(o.day, l.day) && o.who.some((who) => who !== WHOLE));
    together = all.filter((l) => l.who.length > 0 && !ofNoClass(l));
  }
  return together;
}

/**
 * Whether one of the dates a name has in someone's calendar may be an old one
 * of another. `sources` is where the dates come from: the school's calendar,
 * then the planners, oldest first. Where none of them has the name more than
 * once (dates that share a day are one: a school may have a day for everyone
 * and, longer, for some Classes), any two dates may be one day that moved.
 * Else it is a date that a source leaves out, though it has the name both
 * before and after it: a newer source has moved or dropped it, or it is a new
 * date for one of an older source's, which no source has beside it. So a
 * planner for each half of the year, or a newest planner that has every date
 * itself, raises no question.
 */
function mayBeOld(inCalendar: readonly DayHeld[], sources: readonly (readonly DayHeld[])[]): boolean {
  if (sources.every((s) => s.every((a) => s.every((b) => rangesOverlap(a, b))))) return inCalendar.some((a) => inCalendar.some((b) => !rangesOverlap(a, b)));
  const has = (days: readonly DayHeld[], d: DayHeld) => days.some((h) => sameDates(h, d));
  return sources.some((s, i) =>
    inCalendar.some((d) => {
      // The source's own day on these dates, or one this day has taken the place of.
      const hasIt = s.some((h) => rangesOverlap(h, d) || (apart(h, d) <= MOVED_WITHIN && !has(inCalendar, h)));
      if (hasIt || !s.some((h) => h.endsOn < d.startsOn) || !s.some((h) => h.startsOn > d.endsOn)) return false;
      return !sources.slice(i).some((later) => has(later, d)) || s.some((h) => has(inCalendar, h) && !sources.some((o) => has(o, h) && has(o, d)));
    }),
  );
}

/** What becomes of a line, Class by Class. */
type Fate = {
  /** Those who do not have the day and get it, and those whose calendar has this very day. */
  without: string[];
  has: string[];
  /** Those the school took it off for. */
  off: string[];
  calledThen: string;
  /** Those left as they are, with what the calendar says for them: other dates the day is on, other names its dates have. */
  moved: Map<string, string[]>;
  otherNames: Map<string, string[]>;
};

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
  const forWhom = (who: readonly string[]) => (who.includes(WHOLE) && (who.length === 1 || who.length > classes.length) ? "" : ` for ${names(classNames(who, classes))}`);
  const read = readings.map((r, i) => linesOf(r, i, classes));
  const said = read.map((r) => r.lines.map((l) => ({ ...l, who: [...l.who] })));
  const lines = planTogether(read.map((r) => r.lines), classes);

  /** A planner's days for someone. Everyone in no Class goes by all of them here, since a planner can give a day of the school Class by Class. */
  const givenTo = (who: string, of: readonly Line[]) => (who === WHOLE ? of.map((l) => l.day) : daysFor(who, of));
  /** Whether one planner has both names for someone, so that they are two days and not one under two names. */
  const twoNames = (a: DayHeld, b: DayHeld, who: string) => said.some((of) => [a, b].every((x) => givenTo(who, of).some((p) => sameName(p, x))));
  /** Whether one planner has both days, each on these very dates. */
  const sideBySide = (a: DayHeld, b: DayHeld, who: string) => said.some((of) => [a, b].every((x) => givenTo(who, of).some((p) => sameName(p, x) && sameDates(p, x))));

  /**
   * Whether a note about a day's dates is for these people. Everyone in no
   * Class goes with the Classes, which have notes of their own, except in a
   * school with none in Rahat yet, and for a holiday or a working day, which
   * is the staff's too.
   */
  const speaksFor = (who: readonly string[], { kind }: DayHeld) => who.some((w) => w !== WHOLE || classes.length === 0 || kind === "closed" || kind === "open");

  const fates = new Map<Line, Fate>();
  const stands = (l: Line, who: string) => [...fates.get(l)!.without, ...fates.get(l)!.has].includes(who);
  for (const line of lines) {
    const { day } = line;
    const fate: Fate = { without: [], has: [], off: [], calledThen: "", moved: new Map(), otherNames: new Map() };
    const add = (to: Map<string, string[]>, key: string, who: string) => to.set(key, [...(to.get(key) ?? []), who]);
    for (const who of line.who) {
      const theirs = held.days.filter((h) => isFor(h, who));
      const here = theirs.filter((h) => sameDates(h, day));
      const takenOff = held.changed.filter((h) => sameDates(h, day) && isFor(h, who));
      // The nearest, and any other that is not nearer to another of the planners' days of this name that the calendar does not have.
      const waiting = daysFor(who, lines).filter((p) => sameName(p, day) && !theirs.some((h) => sameName(h, p) && sameDates(h, p)));
      const elsewhere = movedFrom(day, theirs, daysFor(who, lines)).filter((h, i) => i === 0 || !waiting.some((p) => apart(h, p) < apart(h, day)));
      const older = lines.filter((l) => l.reading < line.reading && l.who.includes(who) && sameDates(l.day, day) && !line.known.includes(who) && !twoNames(l.day, day, who) && stands(l, who));
      const others = [...here.filter((h) => !sideBySide(h, day, who)), ...older.map((l) => l.day)].map((h) => h.name);
      const renamed = takenOff.find((h) => !twoNames(h, day, who));
      if (here.some((h) => sameName(h, day))) fate.has.push(who);
      else if (takenOff.some((h) => sameName(h, day))) fate.off.push(who);
      else if (elsewhere.length > 0) add(fate.moved, names(elsewhere.sort((a, b) => a.startsOn.localeCompare(b.startsOn)).map(dates)), who);
      else if (others.length > 0) add(fate.otherNames, names([...new Set(others)]), who);
      else if (renamed) {
        fate.off.push(who);
        fate.calledThen = `, then called ${renamed.name}`;
      } else fate.without.push(who);
    }
    fates.set(line, fate);
  }

  // Sets, because two lines can say the same.
  const [lookOver, changed, someClasses, onlyFor] = [new Set<string>(), new Set<string>(), new Set<string>(), new Set<string>()];
  const noClasses = new Set(read.flatMap((r) => r.noClasses));
  // The school's Classes a reader that called a day the whole school's had not been told of, and whether there were none to tell it of.
  const untold = new Set<string>();
  let noClassesYet = false;
  let already = 0;

  const added = new Map<Line, DayHeld>();
  for (const line of lines) {
    const mine = onlyThose(line.day, fates.get(line)!.without, classes);
    if (mine) added.set(line, mine);
  }
  for (const line of lines) {
    const { d, day } = line;
    const fate = fates.get(line)!;
    const { without, off, calledThen, moved, otherNames } = fate;
    const calendar = [...held.days, ...added.values()];
    // The school itself is open or closed only by a day of the whole school, so one some Classes have for themselves goes in for all of it.
    const others = classes.map((c) => c.id).filter((id) => !without.includes(id));
    const forSchool = day.wholeSchool && (day.kind === "closed" || day.kind === "open") && without.includes(WHOLE) && others.length > 0 && !onEveryDate(day, WHOLE, calendar);
    const whole = forSchool && off.length === 0 && others.every((id) => onEveryDate(day, id, calendar));
    if (whole) {
      const own = calendar.filter((h) => h.kind === day.kind && !h.wholeSchool && rangesOverlap(h, day) && others.some((id) => isFor(h, id)));
      lookOver.add(CALENDAR_WORDS.wholeToo(named(d), day.kind, own.map((h) => `${named(h)}${forWhom(h.classLevelIds)}`)));
      added.set(line, day);
    } else {
      for (const [when, who] of moved) lookOver.add(CALENDAR_WORDS.moved(d.name, when, dates(d), forWhom(who)));
      for (const [there, who] of otherNames) lookOver.add(CALENDAR_WORDS.otherName(there, d.name, dates(d), forWhom(who)));
      if (forSchool) lookOver.add(CALENDAR_WORDS.notWhole(named(d), day.kind));
    }
    if (off.length > 0) changed.add(`${named(d)}${forWhom(off)}${calledThen}`);
    const mine = added.get(line);
    const has = (who: string) => fate.has.includes(who) || (mine !== undefined && isFor(mine, who));
    for (const r of line.replaces.filter((r) => r.who.length > 0)) {
      const inCalendar = r.who.filter(has);
      if (speaksFor(inCalendar, day)) lookOver.add(CALENDAR_WORDS.twoDates(held.session, d.name, dates(d), dates(r.day), forWhom(inCalendar)));
      const nowhere = r.who.filter((who) => !has(who) && !held.days.some((h) => sameName(h, r.day) && sameDates(h, r.day) && isFor(h, who)));
      if (speaksFor(nowhere, day) && (nowhere.some((who) => who !== WHOLE) || nowhere.length === r.who.length)) lookOver.add(CALENDAR_WORDS.olderDate(held.session, d.name, dates(d), dates(r.day), forWhom(nowhere)));
      const takenOff = inCalendar.filter((who) => held.changed.some((h) => sameName(h, r.day) && sameDates(h, r.day) && isFor(h, who)));
      if (takenOff.length > 0) changed.add(`${named(r.day)}${forWhom(takenOff)}`);
    }
    if (!mine) {
      if (fate.has.length > 0 && moved.size + otherNames.size + off.length === 0) already++;
      continue;
    }

    if (d.wholeSchool) {
      const told = new Set(readings[line.reading]!.classOf.values());
      noClassesYet ||= classes.length === 0;
      for (const c of classes) if (!told.has(c.id)) untold.add(c.id);
    }
    const text = `${named(d)} for ${names(classNames(mine.classLevelIds, classes))}`;
    if (!d.wholeSchool && (d.flags.includes("classes") || d.classes.some((c) => !readings[line.reading]!.classOf.has(c)))) someClasses.add(text);
    if (!whole && without.length < line.who.length) onlyFor.add(text);
    const shared = (h: DayHeld) => without.some((who) => isFor(h, who));
    const fromOlder = [...added].filter(([l]) => l.reading < line.reading).map(([, h]) => h);
    if (day.kind === "closed") {
      for (const h of [...held.days, ...fromOlder]) if (h.kind === "closed" && !sameName(h, day) && rangesOverlap(h, day) && shared(h)) lookOver.add(CALENDAR_WORDS.twoHolidays(named(d), named(h)));
    } else {
      for (const h of fromOlder) {
        const who = without.filter((w) => isFor(h, w) && !sideBySide(h, day, w));
        if (sameDates(h, day) && !sameName(h, day) && who.length > 0) lookOver.add(CALENDAR_WORDS.sameDay(held.session, d.name, h.name, dates(d), forWhom(who)));
      }
    }
  }
  // A name this adds that someone's calendar then has on other dates too, one of which may be an old one.
  const againOn = new Map<string, DayHeld[]>();
  for (const mine of added.values()) {
    for (const who of everyoneOf(mine, classes).filter((w) => speaksFor([w], mine))) {
      const theirs = (days: readonly DayHeld[]) => days.filter((h) => sameName(h, mine) && isFor(h, who));
      const inCalendar = theirs([...held.days, ...added.values()]);
      const key = `${mine.kind} ${nameKey(mine.name)}`;
      if (mayBeOld(inCalendar, [held.days, ...said.map((of) => daysFor(who, of))].map(theirs))) againOn.set(key, [...(againOn.get(key) ?? []), ...inCalendar]);
    }
  }
  for (const all of againOn.values()) lookOver.add(CALENDAR_WORDS.againOn(all[0]!.name, [...new Set(all.sort((a, b) => a.startsOn.localeCompare(b.startsOn)).map(dates))]));
  const left = readings.reduce((n, r) => n + r.planner.left, 0);
  return {
    saturdays: held.saturdays === null ? newest : null,
    days: lines.flatMap((l) => added.get(l) ?? []),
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
