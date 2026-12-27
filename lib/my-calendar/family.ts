/**
 * The parent's own calendar (the My calendar plan, pull request 4; the
 * owner's answers of 7 November 2026): one week or month for the whole
 * family, built from
 *   - each child's school days (parent_child_calendar(), lib/calendar/parent.ts):
 *     a day off, an exam week, a PTM or an event of the child's Class; where
 *     the school gives meeting times by roll number (audit F-286), a PTM is
 *     one item for each child, with that child's own time;
 *   - the notices still waiting for the family that have a deadline
 *     (parent_notices(), lib/notices/parent-items.ts), on their day;
 *   - the meetings and classes a member of staff invited a child to
 *     (parent_meetings(), migration 20261107150000), at their times, with
 *     Join and one "I can't come" for each child invited.
 * A day is shaded only when the school is closed for every child who has a
 * place that day. In a family of more than one child every item names whose
 * it is, and a day several children share is one item ("For Aarav Sharma and
 * Riya Sharma"); a meeting always names the children it invites.
 *
 * The staff calendar is lib/my-calendar/build.ts; both share the grid's
 * range and words. Pure: no Supabase, no React.
 */

import { clockWords, dateWords } from "@/lib/agent/schedule";
import { childDay, placeOn, PLACE_CLASS, type ChildPlace } from "@/lib/calendar/parent";
import { PTM_WORDS, ptmSlot } from "@/lib/calendar/ptm-times";
import { KIND_LABEL, closedWhy } from "@/lib/calendar/words";
import { joinNames, parentNoticeWaiting, type FamilyNotice } from "@/lib/notices/parent-items";
import type { ShownRange } from "./build";
import { dayCancelled, dayTimes, joinWords, meetingDays, meetingFromRow, repeatWords, timesWords, type MeetingSeries } from "./meetings";
import { FAMILY_CALENDAR_WORDS as F, MY_CALENDAR_WORDS as W } from "./words";

/** A row of parent_meetings(): one for each confirmed child a meeting invites. */
export type ParentMeetingRow = {
  school_id: string;
  student_id: string;
  meeting_id: string;
  title: string;
  note: string;
  link: string | null;
  place: string | null;
  starts_on: string;
  starts_at: string;
  minutes: number;
  weekdays: number[];
  until_on: string | null;
  organiser_name: string;
  organiser_left_on: string | null;
  invited_at: string;
  changed_at: string | null;
  cancelled_at: string | null;
  days_off: unknown;
  family_cant_come: string[];
};

/** A meeting or class as the family sees it: once, with each child of theirs it invites. */
export type FamilyMeeting = MeetingSeries & {
  schoolId: string;
  /** In the family's order; `invitedAt` is when an invitation first reached that child. */
  children: { studentId: string; name: string; invitedAt: string; cantCome: string[] }[];
};

/** The family's meetings, one each however many children it invites, the children in the family's order. */
export function familyMeetings(rows: readonly ParentMeetingRow[], names: ReadonlyMap<string, string>): FamilyMeeting[] {
  const order = [...names.keys()];
  const byId = new Map<string, FamilyMeeting>();
  for (const r of rows) {
    const name = names.get(r.student_id);
    if (name === undefined) continue;
    const child = { studentId: r.student_id, name, invitedAt: r.invited_at, cantCome: r.family_cant_come ?? [] };
    const known = byId.get(r.meeting_id);
    if (known) {
      if (!known.children.some((c) => c.studentId === r.student_id)) known.children.push(child);
      if (r.invited_at < known.invitedAt) known.invitedAt = r.invited_at;
      continue;
    }
    const series = meetingFromRow({ ...r, mine: false, my_cant_come: [], invited: null });
    byId.set(r.meeting_id, { ...series, schoolId: r.school_id, children: [child] });
  }
  const meetings = [...byId.values()];
  for (const m of meetings) m.children.sort((a, b) => order.indexOf(a.studentId) - order.indexOf(b.studentId));
  return meetings;
}

type Base = {
  /** Unique on the calendar: one item per day. */
  key: string;
  day: string;
  /** Its time in India, "HH:MM"; null for an all-day item. */
  at: string | null;
  /** The item's first line: "4 pm to 5 pm", "Due", "Exam week". */
  label: string;
  what: string;
  /** When, in words, for its card. */
  when: string;
  /** "For Aarav Sharma" when it is not every child's; null when it is. */
  whose: string | null;
};

export type FamilyEntry =
  | (Base & {
      kind: "school";
      detail: string;
      closed: boolean;
      /** The month's words when they aren't `what`: a child's own PTM, so two children's items differ. */
      short?: string;
    })
  | (Base & { kind: "deadline"; detail: string | null; href: string; action: string; urgent: boolean })
  | (Base & {
      kind: "meeting";
      meetingId: string;
      times: string;
      link: string | null;
      join: string | null;
      place: string | null;
      note: string;
      organiser: string;
      repeat: string;
      cancelled: "day" | "all" | null;
      over: boolean;
      /** Why school is closed this day for every child invited; null otherwise. */
      closedWhy: string | null;
      /** Each child of the family it invites, and whether the family said they can't come this day. */
      children: { studentId: string; name: string; cantCome: boolean }[];
      /** "I can't come" can still be pressed, or taken back: the day is on and not over. */
      canAnswer: boolean;
    });

export type FamilyDay = {
  day: string;
  today: boolean;
  inMonth: boolean;
  /** The school is closed for every child who has a place this day. */
  closed: boolean;
  allDay: FamilyEntry[];
  timed: FamilyEntry[];
};

export type FamilyCalendarFacts = {
  today: string;
  now: Date;
  /** The family's children, in the family's order, each with their places in a Section. */
  children: readonly { id: string; fullName: string; places: readonly ChildPlace[] }[];
  notices: readonly FamilyNotice[];
  meetings: readonly FamilyMeeting[];
};

/** "For Aarav", or null when the item is every child's of a family of one. */
function whoseOf(names: readonly string[], familySize: number): string | null {
  return familySize > 1 && names.length > 0 ? F.whose(joinNames(names)) : null;
}

/** Each child's school items on a day, folded so a day several children share is one item. */
function schoolOn(day: string, facts: FamilyCalendarFacts): { closed: boolean; entries: FamilyEntry[] } {
  const found = new Map<string, { entry: Omit<FamilyEntry & { kind: "school" }, "whose">; names: string[] }>();
  const add = (key: string, entry: Omit<FamilyEntry & { kind: "school" }, "whose" | "key" | "day" | "at" | "when">, name: string) => {
    const known = found.get(key);
    if (known) {
      if (!known.names.includes(name)) known.names.push(name);
    } else {
      found.set(key, { entry: { ...entry, key, day, at: null, when: dateWords(day) }, names: [name] });
    }
  };
  let placed = 0;
  let shut = 0;
  for (const child of facts.children) {
    const answer = childDay(child.places, day);
    const place = placeOn(child.places, day);
    if (!answer || !place) continue;
    placed += 1;
    if (!answer.open) shut += 1;
    if (answer.why === "day") {
      const d = answer.day;
      const dates = d.startsOn === d.endsOn ? dateWords(d.startsOn) : `${dateWords(d.startsOn)} to ${dateWords(d.endsOn)}`;
      add(`school:${d.id}:${day}`, { kind: "school", label: answer.open ? KIND_LABEL.open : W.closed, what: d.name, detail: dates, closed: !answer.open }, child.fullName);
    } else if (answer.why === "saturday_off") {
      add(`school:saturday:${day}`, { kind: "school", label: W.closed, what: closedWhy(answer) ?? "", detail: dateWords(day), closed: true }, child.fullName);
    }
    for (const d of place.calendar.days) {
      if (d.startsOn > day || d.endsOn < day) continue;
      // A day off or a working day is the day's own rule, above.
      if (d.kind === "closed" || d.kind === "open") continue;
      if (!d.wholeSchool && !d.classLevelIds.includes(PLACE_CLASS)) continue;
      const dates = d.startsOn === d.endsOn ? dateWords(d.startsOn) : `${dateWords(d.startsOn)} to ${dateWords(d.endsOn)}`;
      if (d.kind === "ptm" && place.ptm) {
        // Each child's own time, counted by the roll number of the Section the child is in that day.
        const slot = ptmSlot(place.ptm.rollNo, place.ptm.times);
        const short = W.short.ptm(slot ? clockWords(slot.from) : null, d.name, facts.children.length > 1 ? child.fullName : null);
        add(`school:${d.id}:${day}:${child.id}`, { kind: "school", label: KIND_LABEL[d.kind], what: d.name, detail: slot ? PTM_WORDS.slot(slot) : PTM_WORDS.noTime, closed: false, short }, child.fullName);
        continue;
      }
      add(`school:${d.id}:${day}`, { kind: "school", label: KIND_LABEL[d.kind], what: d.name, detail: dates, closed: false }, child.fullName);
    }
  }
  const size = facts.children.length;
  return {
    // No child at school this day (before a first place, say): only a Sunday is shaded.
    closed: placed > 0 ? shut === placed : new Date(`${day}T00:00:00Z`).getUTCDay() === 0,
    entries: [...found.values()].map(({ entry, names }) => ({ ...entry, whose: whoseOf(names, size) }) as FamilyEntry),
  };
}

/** Why school is closed on a day for every one of these children, or null when it is open for any. */
function closedForAll(day: string, studentIds: readonly string[], facts: FamilyCalendarFacts): string | null {
  let why: string | null = null;
  for (const id of studentIds) {
    const child = facts.children.find((c) => c.id === id);
    const answer = child ? childDay(child.places, day) : null;
    if (!answer || answer.open) return null;
    why ??= answer.why === "day" ? answer.day.name : (closedWhy(answer) ?? W.sunday);
  }
  return why;
}

const ALL_DAY_ORDER = { school: 0, deadline: 1, meeting: 2 } as const;

function allDayOrder(a: FamilyEntry, b: FamilyEntry): number {
  const rank = (e: FamilyEntry) => ALL_DAY_ORDER[e.kind] * 4 + (e.kind === "school" && e.closed ? 0 : e.kind === "deadline" && e.urgent ? 0 : 1);
  return rank(a) - rank(b) || a.what.localeCompare(b.what, "en-IN");
}

function timedOrder(a: FamilyEntry, b: FamilyEntry): number {
  return (a.at ?? "").localeCompare(b.at ?? "") || a.what.localeCompare(b.what, "en-IN");
}

/** The days of a view with everything of the family's on each. */
export function familyCalendarDays(range: ShownRange, facts: FamilyCalendarFacts): FamilyDay[] {
  const size = facts.children.length;
  const names = new Map(facts.children.map((c) => [c.id, c.fullName]));
  const own: FamilyEntry[] = [];

  for (const item of parentNoticeWaiting(facts.notices, facts.today)) {
    const day = item.dueOn;
    if (!day || day < range.from || day > range.to) continue;
    const whose = item.studentIds.map((id) => names.get(id)).filter((n): n is string => n !== undefined);
    own.push({
      kind: "deadline",
      key: item.key,
      day,
      at: null,
      label: item.urgent ? W.kind.urgent : W.kind.due,
      what: item.what,
      when: dateWords(day),
      whose: whoseOf(whose, size),
      detail: item.detail,
      href: item.href,
      action: item.action,
      urgent: item.urgent,
    });
  }

  for (const m of facts.meetings) {
    const times = timesWords(m.startsAt, m.minutes);
    for (const day of meetingDays(m, range.from, range.to)) {
      const cancelled = dayCancelled(m, day);
      const over = dayTimes(m, day).end.getTime() <= facts.now.getTime();
      own.push({
        kind: "meeting",
        key: `meeting:${m.id}:${day}`,
        day,
        at: m.startsAt,
        label: cancelled ? W.kind.meetingCancelled(clockWords(m.startsAt)) : W.kind.meeting(times),
        what: m.title,
        when: `${dateWords(day)}, ${times}`,
        // A meeting always names the child: it is theirs, not the parent's.
        whose: F.whose(joinNames(m.children.map((c) => c.name))),
        meetingId: m.id,
        times,
        link: m.link,
        join: m.link ? joinWords(m.link) : null,
        place: m.place,
        note: m.note,
        organiser: m.organiserName,
        repeat: repeatWords(m),
        cancelled,
        over,
        closedWhy: closedForAll(
          day,
          m.children.map((c) => c.studentId),
          facts,
        ),
        children: m.children.map((c) => ({ studentId: c.studentId, name: c.name, cantCome: c.cantCome.includes(day) })),
        canAnswer: cancelled === null && !over,
      });
    }
  }

  return range.days.map((day) => {
    const school = schoolOn(day, facts);
    const mine = own.filter((e) => e.day === day);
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

/** Whether anything of the family's own is on the days shown, beyond their school days. */
export function familyHasOwn(days: readonly FamilyDay[]): boolean {
  return days.some((d) => d.timed.length > 0 || d.allDay.some((e) => e.kind !== "school"));
}

/** An item in one line, for a day of the month. */
export function familyShortWords(e: FamilyEntry): string {
  switch (e.kind) {
    case "meeting":
      return e.cancelled ? W.short.cancelled(e.what) : W.short.timed(clockWords(e.at ?? "00:00"), e.what);
    case "deadline":
      return e.urgent ? W.short.urgent(e.what) : W.short.due(e.what);
    case "school":
      return e.closed ? W.short.closed(e.what) : (e.short ?? e.what);
  }
}

