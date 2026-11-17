/**
 * What My calendar shows on each day, for a member of staff (the owner, 6
 * November 2026: "every user gets My calendar inside Rahat"; the My calendar
 * plan, pull request 1). It holds only what Rahat already keeps, read by
 * app/[school]/calendar/my-calendar-reads.ts and handed in here:
 *   - the school's days (lib/calendar/days.ts): a closed day shaded, with
 *     its reason across the top unless it is a plain Sunday, and the
 *     School calendar's exam weeks, PTMs and events, and the holidays and
 *     working days of only some Classes, as all-day items;
 *   - the person's own reminders, at each time they go off
 *     (./times.ts);
 *   - their promises with a date, not yet done, from "Waiting for you"
 *     (lib/waiting/promise-items.ts), as all-day items on that date;
 *   - the runs of the tasks Rahat runs for them (./times.ts);
 *   - their deadlines from "Waiting for you": a notice's "due on" and a
 *     test's "Enter marks" day (DEADLINES_ON_CALENDAR);
 *   - their meetings and online classes, those they set up and those that
 *     invite them (staff_meetings(), ./meetings.ts; pull request 3), on
 *     each day they fall on, a cancelled day marked rather than left out,
 *     and a day the school is closed named beside it, since a holiday
 *     does not cancel a class by itself;
 *   - a teacher's own lessons and the lessons they cover
 *     (lib/timetable/my-lessons.ts; docs/timetable.md, "A teacher's own
 *     week"), at each period's bell time, a lesson they are away for
 *     marked with who covers it. The month leaves out the lessons they
 *     simply teach, which fill every day alike, and keeps the covers and
 *     the lessons they are away for;
 *   - their own approved leave (docs/leave.md), as an all-day item on each
 *     day they are away that the school is open, up to the day before they
 *     came back if they did early, with its kind, which is theirs to see.
 *
 * A week runs Monday to Sunday. A month shows whole weeks, Monday before
 * the 1st to Sunday after the last day; the days of the months beside it
 * are drawn quieter. The day shown travels in the address (?on=), as does
 * the view (?view=week or month).
 *
 * Pure: no Supabase, no React.
 */

import { clockInIndia, clockWords, dateWords, inIndia, runWords, whenWords, type ScheduleRules } from "@/lib/agent/schedule";
import { addDays, schoolDayIn, type CalendarDay, type DatedCalendar } from "@/lib/calendar/days";
import { KIND_LABEL, closedWhy } from "@/lib/calendar/words";
import { isValidISODate } from "@/lib/dates";
import { todayInIndia } from "@/lib/attendance/register";
import { reminderLine, reminderWhen, type FoundReminder } from "@/lib/reminders/view";
import type { TeachingSlot } from "@/lib/timetable/my-lessons";
import type { CoverKind } from "@/lib/timetable/suggest";
import type { WaitingItem } from "@/lib/waiting/items";
import { dayCancelled, dayTimes, joinWords, meetingDays, repeatWords, seriesOver, timesWords, type MeetingSeries } from "./meetings";
import { reminderTimes, taskRuns, type TaskForCalendar } from "./times";
import { MY_CALENDAR_WORDS as W } from "./words";

/**
 * Whether the person's deadlines are on My calendar: yes, the owner's
 * answer (a) to the plan's question 5 (7 November 2026).
 */
export const DEADLINES_ON_CALENDAR = true;

/**
 * The deadlines it shows, by the source of their item in "Waiting for you"
 * (the key's first word): a notice sent to the person with a "due on", and
 * "Enter marks" for a test of theirs (lib/notices/staff-items.ts,
 * lib/waiting/marks-items.ts).
 */
const DEADLINE_SOURCES = ["notice:", "marks:"] as const;

export type CalendarView = "week" | "month";

/** The view in the address; a week unless it asks for the month. */
export function readView(raw: string | string[] | undefined): CalendarView {
  return raw === "month" ? "month" : "week";
}

/** The day in the address, when it is a real date; today otherwise. */
export function readOn(raw: string | string[] | undefined, today: string): string {
  return typeof raw === "string" && isValidISODate(raw) ? raw : today;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] as const;
const SHORT_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

const utc = (iso: string) => new Date(`${iso}T00:00:00Z`);

/** The Monday of the week a day is in. */
export function mondayOf(day: string): string {
  return addDays(day, -((utc(day).getUTCDay() + 6) % 7));
}

/** The first of the month a day is in, n months on. */
function firstOfMonth(day: string, n = 0): string {
  const d = utc(day);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1)).toISOString().slice(0, 10);
}

/** "9 November 2026". */
function dayMonthYear(day: string): string {
  const d = utc(day);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** A week in words: "9 to 15 November 2026", "30 November to 6 December 2026", "28 December 2026 to 3 January 2027". */
export function weekWords(from: string, to: string): string {
  const a = utc(from);
  const b = utc(to);
  if (a.getUTCFullYear() !== b.getUTCFullYear()) return `${dayMonthYear(from)} to ${dayMonthYear(to)}`;
  if (a.getUTCMonth() !== b.getUTCMonth()) return `${a.getUTCDate()} ${MONTHS[a.getUTCMonth()]} to ${dayMonthYear(to)}`;
  return `${a.getUTCDate()} to ${dayMonthYear(to)}`;
}

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

/** A day of the months beside the one shown, with its month, so it never reads as the month's own: "26 Oct", "1 Dec" (#642). */
export function monthDayWords(day: string): string {
  const d = utc(day);
  return `${d.getUTCDate()} ${SHORT_MONTHS[d.getUTCMonth()]}`;
}

/** A day's short name in a column's head: "Mon 9". */
export function shortDay(day: string): string {
  const d = utc(day);
  return `${SHORT_DAYS[d.getUTCDay()]} ${d.getUTCDate()}`;
}

/** The days a view shows, and where its arrows lead. */
export type ShownRange = {
  view: CalendarView;
  /** The day asked for. */
  on: string;
  /** The first and last day drawn, both included. */
  from: string;
  to: string;
  days: string[];
  /** "9 to 15 November 2026" or "November 2026". */
  label: string;
  /** In the month view, the month itself, "2026-11"; the days around it are drawn quieter. */
  month: string | null;
  previous: string;
  next: string;
};

export function shownRange(view: CalendarView, on: string): ShownRange {
  if (view === "week") {
    const from = mondayOf(on);
    const to = addDays(from, 6);
    const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
    return { view, on, from, to, days, label: weekWords(from, to), month: null, previous: addDays(from, -7), next: addDays(from, 7) };
  }
  const first = firstOfMonth(on);
  const last = addDays(firstOfMonth(on, 1), -1);
  const from = mondayOf(first);
  const to = addDays(mondayOf(last), 6);
  const days: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  const m = utc(first);
  return {
    view,
    on,
    from,
    to,
    days,
    label: `${MONTHS[m.getUTCMonth()]} ${m.getUTCFullYear()}`,
    month: first.slice(0, 7),
    previous: firstOfMonth(on, -1),
    next: firstOfMonth(on, 1),
  };
}

type Base = {
  /** Unique on the calendar. */
  key: string;
  /** The day it is on, in India. */
  day: string;
  /** Its time in India, "HH:MM"; null for an all-day item. */
  at: string | null;
  /** The item's first line: "8 am, reminder", "Promise", "Exam week". */
  label: string;
  /** What it is: the reminder's words, the promise, the day's name. */
  what: string;
  /** When, in words, for its card: "Thursday, 12 November 2026 at 8 am". */
  when: string;
};

export type CalendarEntry =
  | (Base & {
      kind: "reminder";
      reminderId: string;
      state: "due" | "set" | "done";
      /** A repeating one's rule, "Every day at 8 am"; null for one that goes off once. */
      every: string | null;
    })
  | (Base & {
      kind: "meeting";
      meetingId: string;
      /** "4 pm to 5 pm". */
      times: string;
      link: string | null;
      /** "Join on Google Meet"; null with no link. */
      join: string | null;
      place: string | null;
      note: string;
      /** Who set it up, by name; the person themselves when `mine`. */
      organiser: string;
      mine: boolean;
      /** "Every Saturday until Saturday, 27 March 2027", or "Once, on …". */
      repeat: string;
      weekly: boolean;
      /** The organiser cancelled this day, or the whole of it; null when it is on. */
      cancelled: "day" | "all" | null;
      /** This day's meeting has ended. */
      over: boolean;
      /** Why the school is closed this day ("Diwali break", "Sunday"); null on a school day. */
      closedWhy: string | null;
      /** Whom it invites, in the organiser's words; only for their own. */
      invited: string[];
      /** For their own: who said "I can't come" to this day, a child's name for a family's. */
      cantCome: string[];
      /** Someone invited said "I can't come" to this day. */
      iCantCome: boolean;
      /** Someone invited may still say "I can't come", or take it back: the day is on and not over. */
      canAnswer: boolean;
      /** The organiser may still cancel this day, or change or cancel the whole of it. */
      canCancelDay: boolean;
      canChange: boolean;
    })
  | (Base & {
      kind: "lesson";
      /** "Period 2". */
      period: string;
      /** "8:40 am to 9:20 am". */
      times: string;
      room: string | null;
      /** teach: the person's own lesson; cover: someone else's they cover. */
      role: "teach" | "cover";
      /** For a cover: how they cover it, and whose lesson it is. */
      coverKind: CoverKind | null;
      teacher: string | null;
      /** For their own lesson: they are away that period, and who covers it, once someone does. */
      away: boolean;
      coveredBy: { name: string; kind: CoverKind } | null;
    })
  | (Base & {
      kind: "leave";
      leaveId: string;
      /** Half of the day: the first or second half applied for, or some periods of a sick day; null for the whole day. */
      half: CalendarLeave["half"];
    })
  | (Base & { kind: "promise"; promiseId: string; byRahat: boolean })
  | (Base & { kind: "task"; every: string })
  | (Base & { kind: "deadline"; detail: string | null; href: string; action: string; urgent: boolean })
  | (Base & { kind: "school"; detail: string; closed: boolean; marksDueOn: string | null });

export type ShownDay = {
  day: string;
  today: boolean;
  /** In the month shown; every day of a week is. */
  inMonth: boolean;
  /** The whole school is closed (a Sunday, a Saturday off, a holiday or break). */
  closed: boolean;
  /** Across the top: school days, deadlines, then promises. */
  allDay: CalendarEntry[];
  /** In the hours, by time. */
  timed: CalendarEntry[];
};

/** One approved leave of the person's own (app/[school]/leave/read.ts, readMyLeaveSpans()). */
export type CalendarLeave = {
  id: string;
  /** Its kind, "Casual leave": the person's own, so theirs to see. */
  typeName: string;
  startsOn: string;
  endsOn: string;
  half: "first" | "second" | "periods" | null;
  /** They came back on this day, before the leave's end: the days from it are no longer leave. */
  backOn: string | null;
};

/** What the calendar is built from. */
export type MyCalendarFacts = {
  today: string;
  now: Date;
  calendars: readonly DatedCalendar[];
  /** Some Classes in the school's own words: "Class IX and Class X". */
  classWords: (classLevelIds: readonly string[]) => string;
  reminders: readonly FoundReminder[];
  tasks: readonly (TaskForCalendar & { id: string; title: string })[];
  rules: ScheduleRules;
  /** The person's "Waiting for you" (app/[school]/waiting.ts). */
  waiting: readonly WaitingItem[];
  /** Their meetings and classes (staff_meetings()). */
  meetings: readonly MeetingSeries[];
  /**
   * A teacher's own lessons and covers on the days shown
   * (readMyLessons()); none for the admin, who teaches no lesson. The
   * Rahat bar's calendar read (lib/agent/tools/my-calendar.ts) lists them
   * too.
   */
  teaching?: readonly TeachingSlot[];
  /** Their own approved leave touching the days shown; none for the admin, who takes no leave. The Rahat bar's calendar read takes it too (lib/agent/tools/my-calendar.ts). */
  leave?: readonly CalendarLeave[];
};

/** A calendar day's dates in words, for its card. */
function datesWords(d: Pick<CalendarDay, "startsOn" | "endsOn">): string {
  return d.startsOn === d.endsOn ? dateWords(d.startsOn) : `${dateWords(d.startsOn)} to ${dateWords(d.endsOn)}`;
}

/** The School calendar's items on a day, and whether the whole school is closed. */
function schoolOn(day: string, facts: MyCalendarFacts): { closed: boolean; entries: CalendarEntry[] } {
  const answer = schoolDayIn(facts.calendars, day, null);
  const entries: CalendarEntry[] = [];
  const at = { day, at: null, when: dateWords(day) };
  if (answer.why === "day") {
    // A holiday or break, or a working day, of the whole school: the day's own rule.
    const d = answer.day;
    entries.push({
      ...at,
      kind: "school",
      key: `school:${d.id}:${day}`,
      label: answer.open ? KIND_LABEL.open : W.closed,
      what: d.name,
      detail: `${datesWords(d)} · ${facts.classWords([])}`,
      closed: !answer.open,
      marksDueOn: null,
    });
  } else if (answer.why === "saturday_off") {
    entries.push({ ...at, kind: "school", key: `school:saturday:${day}`, label: W.closed, what: closedWhy(answer) ?? "", detail: dateWords(day), closed: true, marksDueOn: null });
  }
  const session = facts.calendars.find((c) => c.startsOn <= day && day <= c.endsOn);
  for (const d of session?.calendar.days ?? []) {
    if (d.startsOn > day || d.endsOn < day) continue;
    // The whole school's holidays and working days are its rule, above.
    if ((d.kind === "closed" || d.kind === "open") && d.wholeSchool) continue;
    entries.push({
      ...at,
      kind: "school",
      key: `school:${d.id}:${day}`,
      label: KIND_LABEL[d.kind],
      what: d.name,
      detail: `${datesWords(d)} · ${facts.classWords(d.wholeSchool ? [] : d.classLevelIds)}`,
      closed: false,
      marksDueOn: d.kind === "exam" ? d.marksDueOn : null,
    });
  }
  return { closed: !answer.open, entries };
}

const ALL_DAY_ORDER = { school: 0, leave: 1, deadline: 2, promise: 3, reminder: 4, task: 5, meeting: 6, lesson: 7 } as const;
const TIMED_ORDER = { lesson: 0, meeting: 1, reminder: 2, task: 3, school: 4, deadline: 5, promise: 6, leave: 7 } as const;

function allDayOrder(a: CalendarEntry, b: CalendarEntry): number {
  const rank = (e: CalendarEntry) =>
    ALL_DAY_ORDER[e.kind] * 4 + (e.kind === "school" && e.closed ? 0 : e.kind === "deadline" && e.urgent ? 0 : 1);
  return rank(a) - rank(b) || a.what.localeCompare(b.what, "en-IN");
}

function timedOrder(a: CalendarEntry, b: CalendarEntry): number {
  return (a.at ?? "").localeCompare(b.at ?? "") || TIMED_ORDER[a.kind] - TIMED_ORDER[b.kind] || a.what.localeCompare(b.what, "en-IN");
}

/** The days of a view with everything of the person's on each. */
export function myCalendarDays(range: ShownRange, facts: MyCalendarFacts, deadlines: boolean = DEADLINES_ON_CALENDAR): ShownDay[] {
  const from = inIndia(range.from, "00:00");
  const to = inIndia(addDays(range.to, 1), "00:00");
  const own: CalendarEntry[] = [];
  const timed = (at: Date) => ({ day: todayInIndia(at), at: clockInIndia(at), when: runWords(at) });

  for (const r of facts.reminders) {
    for (const t of reminderTimes(r, from, to, facts.now)) {
      const place = timed(t.at);
      own.push({
        ...place,
        kind: "reminder",
        key: `reminder:${r.id}:${t.at.toISOString()}`,
        label: t.state === "done" ? W.kind.reminderDone(clockWords(place.at)) : W.kind.reminder(clockWords(place.at)),
        what: reminderLine(r.words),
        reminderId: r.id,
        state: t.state,
        every: r.repeats ? reminderWhen(r) : null,
      });
    }
  }
  for (const task of facts.tasks) {
    for (const run of taskRuns(task, from, to, facts.rules)) {
      const place = timed(run);
      own.push({ ...place, kind: "task", key: `task:${task.id}:${run.toISOString()}`, label: W.kind.task(clockWords(place.at)), what: task.title, every: whenWords(task) });
    }
  }
  for (const item of facts.waiting) {
    const day = item.dueOn;
    if (!day || day < range.from || day > range.to) continue;
    const at = { day, at: null, when: dateWords(day) };
    if (item.promise) {
      own.push({ ...at, kind: "promise", key: item.key, label: W.kind.promise, what: item.what, promiseId: item.promise, byRahat: item.promiseByRahat === true });
    } else if (deadlines && DEADLINE_SOURCES.some((s) => item.key.startsWith(s))) {
      own.push({
        ...at,
        kind: "deadline",
        key: item.key,
        label: item.urgent ? W.kind.urgent : W.kind.due,
        what: item.what,
        detail: item.detail,
        href: item.href,
        action: item.action,
        urgent: item.urgent,
      });
    }
  }

  for (const m of facts.meetings) {
    const over = seriesOver(m, facts.now);
    const series = { canChange: m.mine && m.cancelledAt === null && !over, repeat: repeatWords(m), weekly: m.weekdays.length > 0 };
    for (const day of meetingDays(m, range.from, range.to)) {
      const cancelled = dayCancelled(m, day);
      const dayOver = dayTimes(m, day).end.getTime() <= facts.now.getTime();
      own.push({
        day,
        at: m.startsAt,
        when: `${dateWords(day)}, ${timesWords(m.startsAt, m.minutes)}`,
        kind: "meeting",
        key: `meeting:${m.id}:${day}`,
        label: cancelled ? W.kind.meetingCancelled(clockWords(m.startsAt)) : W.kind.meeting(timesWords(m.startsAt, m.minutes)),
        what: m.title,
        meetingId: m.id,
        times: timesWords(m.startsAt, m.minutes),
        link: m.link,
        join: m.link ? joinWords(m.link) : null,
        place: m.place,
        note: m.note,
        organiser: m.organiserName,
        mine: m.mine,
        ...series,
        cancelled,
        over: dayOver,
        closedWhy: null,
        invited: (m.invited ?? []).map((i) => i.label),
        cantCome: m.cantCome.filter((c) => c.on === day).map((c) => c.name),
        iCantCome: m.myCantCome.includes(day),
        canAnswer: !m.mine && cancelled === null && !dayOver,
        canCancelDay: series.canChange && cancelled === null && !dayOver,
      });
    }
  }

  for (const t of facts.teaching ?? []) {
    if (t.day < range.from || t.day > range.to) continue;
    // A month keeps what is out of the ordinary: a cover, and a lesson the person is away for.
    if (range.view === "month" && t.role === "teach" && !t.away) continue;
    const times = `${clockWords(t.startsAt)} to ${clockWords(t.endsAt)}`;
    own.push({
      day: t.day,
      at: t.startsAt,
      when: `${dateWords(t.day)}, ${times}`,
      kind: "lesson",
      key: t.key,
      label: t.role === "cover" ? W.kind.cover(clockWords(t.startsAt), t.period) : t.away ? W.kind.away(clockWords(t.startsAt), t.period) : W.kind.lesson(clockWords(t.startsAt), t.period),
      what: t.what,
      period: t.period,
      times,
      room: t.room,
      role: t.role,
      coverKind: t.coverKind,
      teacher: t.teacher,
      away: t.away,
      coveredBy: t.coveredBy,
    });
  }

  for (const l of facts.leave ?? []) {
    // Away to the day before they came back, when they did before its end.
    const last = l.backOn !== null && l.backOn <= l.endsOn ? addDays(l.backOn, -1) : l.endsOn;
    for (let day = l.startsOn < range.from ? range.from : l.startsOn; day <= last && day <= range.to; day = addDays(day, 1)) {
      // A day the whole school is closed is no day away from it.
      if (!schoolDayIn(facts.calendars, day, null).open) continue;
      own.push({ day, at: null, when: dateWords(day), kind: "leave", key: `leave:${l.id}:${day}`, label: W.kind.leave(l.half), what: l.typeName, leaveId: l.id, half: l.half });
    }
  }

  return range.days.map((day) => {
    const school = schoolOn(day, facts);
    // A closed day's reason, for a meeting held on it: its name, or a plain Sunday's.
    const closedWhy = school.closed ? (school.entries.find((e) => e.kind === "school" && e.closed)?.what ?? W.sunday) : null;
    const mine = own.filter((e) => e.day === day).map((e) => (e.kind === "meeting" && closedWhy ? { ...e, closedWhy } : e));
    return {
      day,
      today: day === facts.today,
      inMonth: range.month === null || day.startsWith(range.month),
      closed: school.closed,
      allDay: [...school.entries, ...mine.filter((e) => e.at === null)].sort(allDayOrder),
      timed: mine.filter((e) => e.at !== null).sort(timedOrder),
    };
  });
}

/** Whether anything of the person's own is on the days shown, beyond the School calendar. */
export function hasOwn(days: readonly ShownDay[]): boolean {
  return days.some((d) => d.timed.length > 0 || d.allDay.some((e) => e.kind !== "school"));
}

/** The first and last hours the week draws: 7 am to 6 pm, and wider when something falls outside them. */
export const DAY_HOURS = { from: 7, to: 18 } as const;

/** The hours of a week's grid, each a row: every hour from the earliest item's, or 7 am, to the latest's, or 6 pm. */
export function weekHours(days: readonly { timed: readonly { at: string | null }[] }[]): number[] {
  const hours = days.flatMap((d) => d.timed.map((e) => Number(e.at!.slice(0, 2))));
  const first = Math.min(DAY_HOURS.from, ...hours);
  const last = Math.max(DAY_HOURS.to, ...hours);
  return Array.from({ length: last - first + 1 }, (_, i) => first + i);
}

/** An hour's name down the side of the week: "7 am", "12 pm". */
export function hourWords(hour: number): string {
  return clockWords(`${String(hour).padStart(2, "0")}:00`);
}

/** An item in one line, for a day of the month: "8 am Check Riya's form", "Promise: Kabir's corrections", "Diwali break, closed". */
export function shortWords(e: CalendarEntry): string {
  switch (e.kind) {
    case "reminder":
    case "task":
      return W.short.timed(clockWords(e.at ?? "00:00"), e.what);
    case "meeting":
      return e.cancelled ? W.short.cancelled(e.what) : W.short.timed(clockWords(e.at ?? "00:00"), e.what);
    case "lesson":
      return e.role === "cover" ? W.short.cover(clockWords(e.at ?? "00:00"), e.what) : e.away ? W.short.away(clockWords(e.at ?? "00:00"), e.what) : W.short.timed(clockWords(e.at ?? "00:00"), e.what);
    case "leave":
      return W.short.leave(e.what);
    case "promise":
      return W.short.promise(e.what);
    case "deadline":
      return e.urgent ? W.short.urgent(e.what) : W.short.due(e.what);
    case "school":
      return e.closed ? W.short.closed(e.what) : e.what;
  }
}
