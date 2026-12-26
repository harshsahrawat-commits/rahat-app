/**
 * The admin's School set-up changes for the session's calendar (the Rahat
 * bar, pull request 14, School set-up part 2; the school calendar flow,
 * migration 20261030140000): the whole school's Saturdays, which start a
 * session's calendar, or a Class's own, or a Class following the school's
 * again; and a day of the calendar (a holiday or break, a working day, an
 * exam week, a PTM or an event) added, changed or taken off. Each is carried
 * out by the Calendar page's own action once the admin presses Approve
 * (./setup-calendar-run.ts).
 *
 * "Tell staff and families?" is the page's question for a change in the next
 * seven days. On a card it is asked before the tap: a card that tells shows
 * the very sentence it sends (lib/calendar/announce.ts) to every member of
 * staff and the families of the day's Classes, and since a message sent
 * cannot be taken back, that card has no Undo and says so.
 *
 * Decision 2 of docs/rahat-bar.md: what cannot come back is said on the card
 * before the tap. A day added is taken off again by Undo, a day changed is
 * changed back, and a day taken off is put back, unless it changed since and
 * unless people were told. Saturdays are put back as they were, except the
 * whole school's first Saturdays, which start the calendar and which the
 * page has no way to take back.
 *
 * Pure, so the card in the browser draws and checks an edit with the rule
 * the server checks it with.
 */

import { z } from "zod";
import { tellSentence, type CalendarChange, type TellDay } from "@/lib/calendar/announce";
import { addDays, DAY_KINDS, DAY_NAME_LIMIT, MARKS_DUE_WITHIN, SATURDAYS, type Saturdays } from "@/lib/calendar/days";
import { KIND_LABEL } from "@/lib/calendar/words";
import { formatDate } from "@/lib/dates";
import { FIELD_LIMITS } from "@/lib/text-input";
import type { ChangeField, ChangeSpec } from "./spec";

export const SET_SATURDAYS_TOOL = "set_saturdays";
export const SAVE_CALENDAR_DAY_TOOL = "save_calendar_day";
export const REMOVE_CALENDAR_DAY_TOOL = "remove_calendar_day";

const Id = z.guid();
const Day = z.iso.date();
const SessionName = z.string().trim().min(1).max(FIELD_LIMITS.sessionName);
const cap = (line: string) => (line.length <= 300 ? line : `${line.slice(0, 299)}…`);

// ── Saturdays ──────────────────────────────────────────────────────────────

/** A week's Saturdays as a label: "open every Saturday", "second and fourth Saturdays off". */
export const SATURDAY_WORDS: Record<Saturdays, string> = {
  all: "open every Saturday",
  none: "closed every Saturday",
  second_fourth_off: "second and fourth Saturdays off",
  first_third_off: "first and third Saturdays off",
};
/**
 * A week's Saturdays as the end of a sentence about who keeps them: "The whole
 * school has the second and fourth Saturdays off", "Class X is open every
 * Saturday". The labels above read badly after "is" (issue #602).
 */
export const SATURDAY_CLAUSE: Record<Saturdays, string> = {
  all: "is open every Saturday",
  none: "is closed every Saturday",
  second_fourth_off: "has the second and fourth Saturdays off",
  first_third_off: "has the first and third Saturdays off",
};
const SATURDAY_OPTIONS = SATURDAYS.map((s) => ({ value: s, label: SATURDAY_WORDS[s].charAt(0).toUpperCase() + SATURDAY_WORDS[s].slice(1) }));
const Sat = z.enum(SATURDAYS);

export const SaturdaysSet = z
  .object({
    sessionId: Id,
    session: SessionName,
    /** A Class's own Saturdays, or null for the whole school's. */
    classId: Id.nullable(),
    className: z.string().trim().min(1).max(FIELD_LIMITS.classLevelName).nullable(),
    /** As the card found them: null when the school's are not set yet, or the Class follows the school's. */
    from: Sat.nullable(),
    /** null: the Class follows the school's Saturdays again. */
    to: Sat.nullable(),
    /** The Class's own week the card takes back, when it follows the school's again. */
    weekId: Id.nullable(),
    /** The whole school's Saturdays, for the words. */
    school: Sat.nullable(),
  })
  .refine((s) => s.from !== s.to, { message: "the Saturdays do not change" })
  .refine((s) => (s.classId === null ? s.className === null && s.to !== null : s.className !== null && s.school !== null), { message: "whose Saturdays" })
  .refine((s) => s.to !== null || s.weekId !== null, { message: "the Class's own week" });
export type SaturdaysSet = z.infer<typeof SaturdaysSet>;

/** The whole school's first Saturdays start the session's calendar: the page cannot take them back. */
export const startsCalendar = (s: Pick<SaturdaysSet, "classId" | "from">) => s.classId === null && s.from === null;
export const CALENDAR_STARTS_LINE = "This starts the session's calendar: if it was a mistake, change the Saturdays later.";

export const saturdaysChange: ChangeSpec<SaturdaysSet> = {
  tool: SET_SATURDAYS_TOOL,
  title: "Set the Saturdays",
  schema: SaturdaysSet,
  lines: (s) => {
    if (s.classId === null) {
      return s.from === null
        ? [`The whole school ${SATURDAY_CLAUSE[s.to!]} in ${s.session}`, CALENDAR_STARTS_LINE]
        : [`The whole school ${SATURDAY_CLAUSE[s.to!]} in ${s.session} (now it ${SATURDAY_CLAUSE[s.from]})`, "Classes with Saturdays of their own keep them."];
    }
    if (s.to === null) return [`${s.className} follows the school's Saturdays again in ${s.session}, so it ${SATURDAY_CLAUSE[s.school!]}`, `Now it ${SATURDAY_CLAUSE[s.from!]}.`];
    return s.from === null
      ? [`${s.className} ${SATURDAY_CLAUSE[s.to]} in ${s.session}, Saturdays of its own`, `The rest of the school ${SATURDAY_CLAUSE[s.school!]}, as now.`]
      : [`${s.className} ${SATURDAY_CLAUSE[s.to]} in ${s.session} (now it ${SATURDAY_CLAUSE[s.from]})`];
  },
  fields: (s) => (s.to === null ? [] : [{ key: "to", label: "Saturdays", kind: "choice", options: SATURDAY_OPTIONS }]),
};

// ── A day of the calendar ───────────────────────────────────────────────────

/** A day as the card shows and keeps it: what it is, when, and for whom. */
const DaySnap = z.object({
  kind: z.enum(DAY_KINDS),
  name: z.string().trim().min(1).max(DAY_NAME_LIMIT),
  startsOn: Day,
  endsOn: Day,
  wholeSchool: z.boolean(),
  classIds: z.array(Id).max(40),
  /** Its Classes in words, as the page says them: "Nursery to UKG and Class X"; null for the whole school. */
  classes: z.string().trim().min(1).max(400).nullable(),
  /** An exam week's date for its marks, or null. */
  marksDueOn: Day.nullable(),
});
export type DaySnap = z.infer<typeof DaySnap>;

/** The page's own checks on a day (app/[school]/admin/calendar/day-check.ts), in the session's dates. */
function dayFits(d: DaySnap, session: { startsOn: string; endsOn: string }): boolean {
  if (d.startsOn > d.endsOn) return false;
  if (d.startsOn < session.startsOn || d.endsOn > session.endsOn) return false;
  if (d.wholeSchool ? d.classIds.length > 0 || d.classes !== null : d.classIds.length === 0 || d.classes === null) return false;
  if (d.marksDueOn !== null && (d.kind !== "exam" || d.marksDueOn < d.endsOn || d.marksDueOn > addDays(d.endsOn, MARKS_DUE_WITHIN))) return false;
  return true;
}

export const sameDay = (a: DaySnap, b: DaySnap) =>
  a.kind === b.kind &&
  a.name.trim() === b.name.trim() &&
  a.startsOn === b.startsOn &&
  a.endsOn === b.endsOn &&
  a.wholeSchool === b.wholeSchool &&
  [...a.classIds].sort().join() === [...b.classIds].sort().join() &&
  a.marksDueOn === b.marksDueOn;

const tellDayOf = (d: DaySnap): TellDay => ({ kind: d.kind, name: d.name.trim(), startsOn: d.startsOn, endsOn: d.endsOn, classes: d.classes });

/** "on 4 Nov 2026", "from 6 Nov 2026 to 10 Nov 2026". */
const when = (d: Pick<DaySnap, "startsOn" | "endsOn">) => (d.startsOn === d.endsOn ? `on ${formatDate(d.startsOn)}` : `from ${formatDate(d.startsOn)} to ${formatDate(d.endsOn)}`);
/** "Holiday or break: Diwali break, from 6 Nov 2026 to 10 Nov 2026, for the whole school". */
export function dayWords(d: DaySnap): string {
  return `${KIND_LABEL[d.kind]}: ${d.name.trim()}, ${when(d)}, for ${d.classes ?? "the whole school"}`;
}

const told = (classes: string | null) => `Every member of staff and the families of ${classes ?? "every child"} are told`;
export const TELL_LINE = "A message can't be taken back once it is sent.";
export const NOT_TOLD_LINE = "Nobody is told, though it is in the next seven days.";

export const DaySave = DaySnap.extend({
  sessionId: Id,
  session: SessionName,
  sessionStarts: Day,
  sessionEnds: Day,
  /** The day this one changes, or null for a new one. */
  replaces: Id.nullable(),
  before: DaySnap.nullable(),
  /** Tell staff and families, with the sentence the card shows. */
  tell: z.boolean(),
  /** Whether it falls in the next seven days as the card was made: then the page would ask. */
  inWindow: z.boolean(),
})
  .refine((d) => dayFits(d, { startsOn: d.sessionStarts, endsOn: d.sessionEnds }), { message: "the page would refuse this day" })
  .refine((d) => (d.replaces === null) === (d.before === null), { message: "the day it changes" })
  .refine((d) => d.before === null || !sameDay(d, d.before), { message: "nothing changes" })
  .refine((d) => !d.tell || d.inWindow, { message: "only a change in the next seven days is told" });
export type DaySave = z.infer<typeof DaySave>;

/** The change as "Tell staff and families?" words it. */
export function dayChange(d: Pick<DaySave, "before"> & DaySnap): CalendarChange {
  return d.before ? { change: "changed", day: tellDayOf(d), before: tellDayOf(d.before) } : { change: "added", day: tellDayOf(d) };
}

const KIND_OPTIONS = DAY_KINDS.map((k) => ({ value: k, label: KIND_LABEL[k] }));

export const saveDayChange: ChangeSpec<DaySave> = {
  tool: SAVE_CALENDAR_DAY_TOOL,
  title: "Put a day on the calendar",
  schema: DaySave,
  lines: (d) => [
    cap(d.before ? `Changed: ${dayWords(d)}` : dayWords(d)),
    ...(d.marksDueOn ? [`Marks for its tests are due by ${formatDate(d.marksDueOn)}.`] : []),
    ...(d.before ? [cap(`It was ${dayWords(d.before)}.`)] : []),
    ...(d.tell ? [cap(`${told(d.classes)}: "${tellSentence(dayChange(d))}"`), TELL_LINE] : d.inWindow ? [NOT_TOLD_LINE] : []),
  ],
  fields: (d): ChangeField[] => [
    { key: "kind", label: "Kind", kind: "choice", options: KIND_OPTIONS },
    { key: "name", label: "Name", kind: "text", hint: "Such as Diwali break." },
    { key: "startsOn", label: "From", kind: "date" },
    { key: "endsOn", label: "To", kind: "date" },
    ...(d.kind === "exam" ? [{ key: "marksDueOn", label: "Marks due by", kind: "date" as const, optional: true }] : []),
  ],
};

export const DayRemove = z
  .object({ sessionId: Id, session: SessionName, dayId: Id, day: DaySnap, tell: z.boolean(), inWindow: z.boolean() })
  .refine((d) => !d.tell || d.inWindow, { message: "only a change in the next seven days is told" });
export type DayRemove = z.infer<typeof DayRemove>;

export const removeDayChange: ChangeSpec<DayRemove> = {
  tool: REMOVE_CALENDAR_DAY_TOOL,
  title: "Take a day off the calendar",
  schema: DayRemove,
  lines: (d) => [
    cap(`Take off the calendar: ${dayWords(d.day)}`),
    "It is kept as a record.",
    ...(d.tell ? [cap(`${told(d.day.classes)}: "${tellSentence({ change: "removed", day: tellDayOf(d.day) })}"`), TELL_LINE] : d.inWindow ? [NOT_TOLD_LINE] : []),
  ],
  fields: [],
  deletes: (d) => ({ what: `${d.day.name.trim()} from the calendar`, note: d.tell ? TELL_LINE : undefined }),
};

// ── Titles and summaries ───────────────────────────────────────────────────

export const SETUP_CALENDAR_TITLES = {
  saturdays: (who: string, to: Saturdays | null) => (to === null ? `${who} follows the school's Saturdays` : `${who}: ${SATURDAY_WORDS[to]}`),
  addDay: (name: string) => `Put ${name} on the calendar`,
  changeDay: (name: string) => `Change ${name} on the calendar`,
  removeDay: (name: string) => `Take ${name} off the calendar`,
} as const;

export const SETUP_CALENDAR_SUMMARIES = {
  saturdays: (s: SaturdaysSet) =>
    cap(s.to === null ? `${s.className} follows the school's Saturdays again in ${s.session}` : `${s.className ?? "The whole school"} ${SATURDAY_CLAUSE[s.to]} in ${s.session}`),
  saveDay: (d: DaySave, toldOutcome: "told" | "not_told" | string) =>
    cap(`${d.before ? "Changed" : "Put on the calendar"}: ${d.name.trim()}, ${when(d)}${toldOutcome === "told" ? "; staff and families were told" : toldOutcome === "not_told" ? "" : `; telling staff and families failed (${toldOutcome}), so tell them from the Calendar page`}`),
  removeDay: (d: DayRemove, toldOutcome: "told" | "not_told" | string) =>
    cap(`Took ${d.day.name.trim()} off the calendar${toldOutcome === "told" ? "; staff and families were told" : toldOutcome === "not_told" ? "" : `; telling staff and families failed (${toldOutcome}), so tell them from the Calendar page`}`),
} as const;

export const SETUP_CALENDAR_CHANGES = [saturdaysChange, saveDayChange, removeDayChange] as const;
