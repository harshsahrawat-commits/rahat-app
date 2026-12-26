/**
 * The admin's School set-up for the session's calendar (the Rahat bar, pull
 * request 14, School set-up part 2; the school calendar flow, migration
 * 20261030140000): a read of a session's calendar as the Calendar page shows
 * it (the whole school's Saturdays, each Class's own, and every day on it),
 * and cards for the page's own steps: the Saturdays set for the whole school
 * or one Class (or a Class following the school's again), and a day added,
 * changed or taken off, told to staff and families when the admin asks and
 * the day is in the next seven days, as the page asks.
 *
 * "Close the school on Friday for Guru Nanak Jayanti" proposes the card
 * "Put Guru Nanak Jayanti on the calendar", which changes nothing until the
 * admin presses Approve (lib/agent/changes/setup-calendar.ts and
 * ./setup-calendar-run.ts there). The year planner is an upload, read on the
 * Calendar page.
 *
 * School set-up is the admin's, as its pages are: anyone else is told so
 * plainly. Every read and every change runs under the admin's own sign-in.
 *
 * The reads are handed in, so the tests run without a database.
 */

import { z } from "zod";
import { classRuns, listInWords } from "@/app/[school]/admin/calendar/helpers";
import { asksToTell, inTellWindow } from "@/lib/calendar/announce";
import { addDays, DAY_KINDS, daysBetween, DAY_NAME_LIMIT, MARKS_DUE_WITHIN, SATURDAYS, type CalendarDay, type DayKind, type Saturdays } from "@/lib/calendar/days";
import { readSessionCalendar } from "@/lib/calendar/read";
import { KIND_LABEL } from "@/lib/calendar/words";
import { formatDate } from "@/lib/dates";
import { cleanName } from "@/lib/school/validate";
import {
  dayChange,
  DayRemove,
  DaySave,
  REMOVE_CALENDAR_DAY_TOOL,
  SATURDAY_CLAUSE,
  SATURDAY_WORDS,
  SaturdaysSet,
  SAVE_CALENDAR_DAY_TOOL,
  sameDay,
  SET_SATURDAYS_TOOL,
  SETUP_CALENDAR_TITLES,
  startsCalendar,
  type DaySnap,
} from "../changes/setup-calendar";
import type { StaffToolContext } from "./context";
import { classNamed } from "./office";
import { card, not, notTheAdmin, REAL_SETUP_READS, SESSION, sessionNamed, squash, type SetupClass, type SetupSession } from "./setup";
import type { AnyRahatTool, RahatTool, ToolOutcome } from "./shape";

/** A session's calendar as the Calendar page reads it. */
export type CalendarRead = {
  /** The whole school's Saturdays; null while the session's calendar has not started. */
  school: Saturdays | null;
  classWeeks: { id: string; classLevelId: string; saturdays: Saturdays }[];
  days: readonly CalendarDay[];
};

export type SetupCalendarReads = {
  sessions(ctx: StaffToolContext): Promise<SetupSession[]>;
  /** The school's Classes, in the school's order. */
  classes(ctx: StaffToolContext): Promise<SetupClass[]>;
  calendar(ctx: StaffToolContext, sessionId: string): Promise<CalendarRead>;
};

export const REAL_SETUP_CALENDAR_READS: SetupCalendarReads = {
  sessions: (ctx) => REAL_SETUP_READS.sessions(ctx),
  classes: (ctx) => REAL_SETUP_READS.classes(ctx),
  async calendar(ctx, sessionId) {
    const r = await readSessionCalendar(ctx.db, ctx.schoolId, sessionId);
    return { school: r.calendar.saturdays, classWeeks: r.classWeeks, days: r.calendar.days };
  },
};

/** The most days a read hands back; a planner can put sixty or so on a year. */
const DAYS_SHOWN = 80;
const DATE = z.iso.date().nullable();
const range = (from: string, to: string) => (from === to ? formatDate(from) : `${formatDate(from)} to ${formatDate(to)}`);
const NO_CALENDAR = (session: string) => `The calendar for ${session} has not started: the whole school's Saturdays start it, so set them first.`;

export function setupCalendarTools(ctx: StaffToolContext, reads: SetupCalendarReads = REAL_SETUP_CALENDAR_READS): AnyRahatTool[] {
  /** A day's Classes as the page says them, in the school's order: "Nursery to UKG and Class X". */
  const inWords = (ids: readonly string[], classes: readonly SetupClass[]) => listInWords(classRuns(new Set(ids), classes)) || `${ids.length} Classes`;
  const snapOf = (d: CalendarDay, classes: readonly SetupClass[]): DaySnap => ({
    kind: d.kind,
    name: cleanName(d.name),
    startsOn: d.startsOn,
    endsOn: d.endsOn,
    wholeSchool: d.wholeSchool,
    classIds: [...d.classLevelIds],
    classes: d.wholeSchool ? null : inWords(d.classLevelIds, classes),
    marksDueOn: d.marksDueOn,
  });
  const dayLine = (d: CalendarDay, classes: readonly SetupClass[]) => ({
    kind: KIND_LABEL[d.kind],
    name: d.name,
    dates: range(d.startsOn, d.endsOn),
    for: d.wholeSchool ? "The whole school" : inWords(d.classLevelIds, classes),
    ...(d.marksDueOn ? { marksDueBy: formatDate(d.marksDueOn) } : {}),
  });

  type ReadAsk = { session: string | null; from: string | null; to: string | null };
  const read: RahatTool<ReadAsk> = {
    name: "session_calendar",
    does: "read",
    description:
      "A session's calendar as the Calendar page shows it: the whole school's Saturdays (which start the calendar), the Classes with Saturdays of their own, and every day on it (holidays and breaks, working days, exam weeks with their marks dates, PTMs and events), each with its dates and Classes, for setting the calendar up (school_calendar says what is on between two dates, for anyone). The current session unless one is named; from and to narrow the days to those dates. Only for the school's admin.",
    input: z.object({ session: SESSION.nullable(), from: DATE, to: DATE }),
    async run(a) {
      const no = notTheAdmin(ctx);
      if (no) return no;
      const s = sessionNamed(await reads.sessions(ctx), a.session);
      if ("output" in s) return s;
      const [cal, classes] = await Promise.all([reads.calendar(ctx, s.id), reads.classes(ctx)]);
      const name = new Map(classes.map((c) => [c.id, c.name] as const));
      const days = cal.days.filter((d) => (a.to === null || d.startsOn <= a.to) && (a.from === null || d.endsOn >= a.from));
      return {
        output: {
          session: { name: s.name, dates: range(s.startsOn, s.endsOn) },
          saturdays: cal.school === null ? NO_CALENDAR(s.name) : `The whole school ${SATURDAY_CLAUSE[cal.school]}`,
          classesWithTheirOwnSaturdays: cal.classWeeks.map((w) => ({ class: name.get(w.classLevelId) ?? "A Class no longer on the list", saturdays: SATURDAY_WORDS[w.saturdays] })),
          days: days.slice(0, DAYS_SHOWN).map((d) => dayLine(d, classes)),
          ...(days.length > DAYS_SHOWN ? { more: `${days.length - DAYS_SHOWN} more days: ask for a shorter stretch of dates.` } : {}),
        },
        line: `${s.name}'s calendar: ${days.length} ${days.length === 1 ? "day" : "days"}`,
      };
    },
  };

  type SaturdaysAsk = { session: string | null; className: string | null; saturdays: Saturdays | "follow_school" };
  const saturdays: RahatTool<SaturdaysAsk> = {
    name: "change_saturdays",
    does: "draft",
    description: [
      "Proposes, as a card, a session's Saturdays as the Calendar page sets them: all (open every Saturday), none (closed every Saturday), second_fourth_off or first_third_off.",
      "With className null they are the whole school's: the first time, they start the session's calendar, and that card can't be undone from here (change the Saturdays later instead). With a className they are that Class's own; follow_school makes a Class follow the whole school's again.",
      "Can be undone from the card unless it changed since. It changes nothing until the admin presses Approve. Only for the school's admin.",
    ].join(" "),
    input: z.object({
      session: SESSION.nullable(),
      className: z.string().trim().min(1).max(60).nullable().describe("A Class for its own Saturdays, or null for the whole school's"),
      saturdays: z.enum([...SATURDAYS, "follow_school"]),
    }),
    async run(a) {
      const no = notTheAdmin(ctx);
      if (no) return no;
      const s = sessionNamed(await reads.sessions(ctx), a.session);
      if ("output" in s) return s;
      const cal = await reads.calendar(ctx, s.id);

      let proposal: SaturdaysSet;
      if (a.className === null) {
        if (a.saturdays === "follow_school") return not("Only a Class follows the school's Saturdays: name the Class, or say which Saturdays the whole school has.", "Whose Saturdays?");
        if (cal.school === a.saturdays) return not(`The whole school ${SATURDAY_CLAUSE[a.saturdays]} in ${s.name} already.`, "Already so");
        proposal = { sessionId: s.id, session: s.name, classId: null, className: null, from: cal.school, to: a.saturdays, weekId: null, school: cal.school };
      } else {
        const classes = await reads.classes(ctx);
        const c = classNamed(classes, a.className);
        if (!c) return { output: { notFound: `No Class called "${a.className}".`, classes: classes.map((x) => x.name) }, line: "No such Class" };
        if (cal.school === null) return not(NO_CALENDAR(s.name), "Calendar not started");
        const own = cal.classWeeks.find((w) => w.classLevelId === c.id) ?? null;
        const from = own?.saturdays ?? null;
        const to = a.saturdays === "follow_school" ? null : a.saturdays;
        if (from === null && (to === null || to === cal.school)) return not(`${c.name} follows the school's Saturdays already, so it ${SATURDAY_CLAUSE[cal.school]}.`, "Already so");
        if (from === to) return not(`${c.name} ${SATURDAY_CLAUSE[from!]} in ${s.name} already.`, "Already so");
        proposal = { sessionId: s.id, session: s.name, classId: c.id, className: c.name, from, to, weekId: own?.id ?? null, school: cal.school };
      }
      const p = SaturdaysSet.safeParse(proposal);
      if (!p.success) return not("This could not be put on a card.", "Nothing to propose");
      const who = p.data.className ?? "The whole school";
      return card(SET_SATURDAYS_TOOL, SETUP_CALENDAR_TITLES.saturdays(who, p.data.to), p.data, startsCalendar(p.data), p.data.to === null ? `${who} follows the school's Saturdays` : `${who}: ${SATURDAY_WORDS[p.data.to]}`);
    },
  };

  type DayAsk = {
    do: "add" | "change" | "remove";
    session: string | null;
    day: string | null;
    on: string | null;
    kind: DayKind | null;
    name: string | null;
    startsOn: string | null;
    endsOn: string | null;
    wholeSchool: boolean | null;
    classes: string[] | null;
    marksDueOn: string | null;
    tell: boolean;
  };

  /** The Classes the admin named, each one of the school's. */
  function classIdsOf(names: readonly string[], classes: readonly SetupClass[]): string[] | ToolOutcome {
    const ids: string[] = [];
    for (const n of names) {
      const c = classNamed(classes, n);
      if (!c) return { output: { notFound: `No Class called "${n}".`, classes: classes.map((x) => x.name) }, line: "No such Class" };
      if (!ids.includes(c.id)) ids.push(c.id);
    }
    return ids;
  }

  /** The day on the calendar the admin means, by its name and, when two share it, a date it covers. */
  function dayNamed(days: readonly CalendarDay[], asked: string | null, on: string | null, classes: readonly SetupClass[]): CalendarDay | ToolOutcome {
    if (!asked) return not("Ask the admin which day on the calendar.", "Which day?");
    const key = squash(asked);
    const exact = days.filter((d) => squash(d.name) === key);
    const named = exact.length > 0 ? exact : days.filter((d) => key !== "" && squash(d.name).includes(key));
    const found = on ? named.filter((d) => d.startsOn <= on && on <= d.endsOn) : named;
    if (found.length === 1) return found[0]!;
    if (found.length === 0) {
      return { output: { notFound: `No day called "${asked}"${on ? ` on ${formatDate(on)}` : ""} on the calendar.`, days: days.slice(0, DAYS_SHOWN).map((d) => `${d.name}, ${range(d.startsOn, d.endsOn)}`) }, line: "No such day" };
    }
    return { output: { which: `More than one day is called "${asked}": ask the admin which, by its date.`, days: found.map((d) => dayLine(d, classes)) }, line: "Which day?" };
  }

  /** The page's own checks on a day, in its words (app/[school]/admin/calendar/day-check.ts). */
  function dayProblem(d: DaySnap, session: SetupSession): string | null {
    if (!d.name) return "A day needs a name, such as Diwali break.";
    if (d.name.length > DAY_NAME_LIMIT) return `A day's name is at most ${DAY_NAME_LIMIT} letters.`;
    if (d.endsOn < d.startsOn) return "A day can't end before it starts.";
    if (d.startsOn < session.startsOn || d.endsOn > session.endsOn) return `${range(d.startsOn, d.endsOn)} is outside ${session.name} (${range(session.startsOn, session.endsOn)}): a day goes in its own session's calendar.`;
    if (d.marksDueOn !== null && (d.marksDueOn < d.endsOn || d.marksDueOn > addDays(d.endsOn, MARKS_DUE_WITHIN))) {
      return `An exam week's marks are due on or after its last day, and within ${MARKS_DUE_WITHIN} days of it.`;
    }
    return null;
  }

  const day: RahatTool<DayAsk> = {
    name: "change_calendar_day",
    does: "draft",
    description: [
      "Proposes, as a card, a day on a session's calendar as the Calendar page keeps it: add puts a day on (a holiday or break, a working day, an exam week, a PTM or an event: kind closed, open, exam, ptm or event; a name such as Diwali break; startsOn and endsOn, the same date for one day); change changes one; remove takes one off, kept as a record.",
      "For change and remove, day names the day on the calendar and on is a date it covers, when two share a name; for change, every field left null stays as it is.",
      "A day is for the whole school unless classes names its Classes (wholeSchool true makes a changed day the whole school's again). remove takes a day off for everyone it is for, so give classes there only when the admin named them. marksDueOn is an exam week's date for its marks, on or after its last day.",
      "tell is true only when the admin asked to tell staff and families: a change in the next seven days is then sent to every member of staff and the families of the day's Classes, in the sentence the card shows, and that card can't be undone. A change further ahead just appears on the calendar.",
      "Otherwise it can be undone from the card unless it changed since. It changes nothing until the admin presses Approve. Only for the school's admin.",
    ].join(" "),
    input: z.object({
      do: z.enum(["add", "change", "remove"]),
      session: SESSION.nullable(),
      day: z.string().trim().min(1).max(DAY_NAME_LIMIT + 20).nullable().describe("For change and remove: the day's name on the calendar"),
      on: DATE.describe("For change and remove: a date the day covers, when two share a name"),
      kind: z.enum(DAY_KINDS).nullable(),
      name: z
        .string()
        .trim()
        .min(1)
        .max(DAY_NAME_LIMIT + 20)
        .nullable()
        .describe("The day's name, the reason only, such as Heavy rain or Diwali break, without \"Closed\" or \"Holiday\" in front: the kind already says it (the message reads \"School is closed on Fri, 6 Nov 2026: Heavy rain\")"),
      startsOn: DATE,
      endsOn: DATE,
      wholeSchool: z.boolean().nullable(),
      classes: z.array(z.string().trim().min(1).max(60)).max(40).nullable().describe("The day's Classes, when it is not for the whole school"),
      marksDueOn: DATE,
      tell: z.boolean().describe("True only when the admin asked to tell staff and families"),
    }),
    async run(a) {
      const no = notTheAdmin(ctx);
      if (no) return no;
      const s = sessionNamed(await reads.sessions(ctx), a.session);
      if ("output" in s) return s;
      const [cal, classes] = await Promise.all([reads.calendar(ctx, s.id), reads.classes(ctx)]);
      if (cal.school === null) return not(NO_CALENDAR(s.name), "Calendar not started");

      /** Said beside the card when telling was asked for and not, or the other way round. */
      const noteOn = (out: ToolOutcome, tellAsked: boolean, inWindow: boolean): ToolOutcome => {
        const note = tellAsked && !inWindow ? "It is not in the next seven days, so nobody is told: it just appears on the calendar." : !tellAsked && inWindow ? "It is in the next seven days and nobody is told: say so, in case the admin wants staff and families told." : null;
        return note ? { ...out, output: { ...(out.output as Record<string, unknown>), note } } : out;
      };

      if (a.do === "remove") {
        const found = dayNamed(cal.days, a.day, a.on, classes);
        if ("output" in found) return found;
        // Taking a day off takes it off for everyone it is for, so named Classes must be all of them (#1557).
        if (a.classes?.length) {
          const ids = classIdsOf(a.classes, classes);
          if (!Array.isArray(ids)) return ids;
          if (found.wholeSchool || [...found.classLevelIds].sort().join() !== [...ids].sort().join()) {
            return not(`${found.name} is for ${found.wholeSchool ? "the whole school" : inWords(found.classLevelIds, classes)}, and taking it off takes it off for all of them: ask the admin whether to take it off, or to change its Classes.`, "Not just those Classes");
          }
        }
        const inWindow = inTellWindow(found, ctx.today);
        const p = DayRemove.safeParse({ sessionId: s.id, session: s.name, dayId: found.id, day: snapOf(found, classes), tell: a.tell && inWindow, inWindow });
        if (!p.success) return not("This could not be put on a card.", "Nothing to propose");
        const name = cleanName(found.name);
        return noteOn(card(REMOVE_CALENDAR_DAY_TOOL, SETUP_CALENDAR_TITLES.removeDay(name), p.data, p.data.tell, `take ${name} off the calendar`), a.tell, inWindow);
      }

      let before: DaySnap | null = null;
      let replaces: string | null = null;
      if (a.do === "change") {
        const found = dayNamed(cal.days, a.day, a.on, classes);
        if ("output" in found) return found;
        before = snapOf(found, classes);
        replaces = found.id;
      } else if (!a.kind || !a.name || !a.startsOn) {
        return not("Ask the admin what kind of day it is, its name and its date.", "Not enough to propose");
      }

      const kind = a.kind ?? before!.kind;
      // An empty list names no Class, so it leaves a changed day's Classes as they are.
      const wholeSchool = a.wholeSchool ?? (a.classes?.length ? false : (before?.wholeSchool ?? true));
      if (wholeSchool && a.classes?.length) return not("The day is asked for the whole school and for named Classes: ask the admin which.", "Which Classes?");
      let classIds: string[] = [];
      if (!wholeSchool) {
        if (a.classes !== null && a.classes.length > 0) {
          const ids = classIdsOf(a.classes, classes);
          if (!Array.isArray(ids)) return ids;
          classIds = ids;
        } else if (before && !before.wholeSchool) {
          classIds = before.classIds;
        } else {
          return not("Ask the admin which Classes the day is for.", "Which Classes?");
        }
      }
      const startsOn = a.startsOn ?? before!.startsOn;
      // A day moved by its first date keeps its length; a new one with no last date is one day.
      const endsOn = a.endsOn ?? (a.startsOn === null ? before!.endsOn : before ? addDays(a.startsOn, daysBetween(before.startsOn, before.endsOn)) : a.startsOn);
      const next: DaySnap = {
        kind,
        name: cleanName(a.name ?? before!.name),
        startsOn,
        endsOn,
        wholeSchool,
        classIds,
        classes: wholeSchool ? null : inWords(classIds, classes),
        marksDueOn: kind === "exam" ? (a.marksDueOn ?? before?.marksDueOn ?? null) : null,
      };
      const problem = dayProblem(next, s);
      if (problem) return not(problem, "The page would refuse it");
      if (before && sameDay(next, before)) return not(`That is how ${before.name} is on the calendar already.`, "Already so");
      if (!before && cal.days.some((d) => sameDay(snapOf(d, classes), next))) return not(`${next.name} is on the calendar already, ${range(next.startsOn, next.endsOn)}.`, "Already so");

      const inWindow = asksToTell(dayChange({ ...next, before }), ctx.today);
      const p = DaySave.safeParse({ ...next, sessionId: s.id, session: s.name, sessionStarts: s.startsOn, sessionEnds: s.endsOn, replaces, before, tell: a.tell && inWindow, inWindow });
      if (!p.success) return not("That is not a day the Calendar page would save.", "Nothing to propose");
      const title = before ? SETUP_CALENDAR_TITLES.changeDay(before.name) : SETUP_CALENDAR_TITLES.addDay(next.name);
      return noteOn(card(SAVE_CALENDAR_DAY_TOOL, title, p.data, p.data.tell, before ? `change ${before.name} on the calendar` : `put ${next.name} on the calendar`), a.tell, inWindow);
    },
  };

  return [read, saturdays, day];
}
