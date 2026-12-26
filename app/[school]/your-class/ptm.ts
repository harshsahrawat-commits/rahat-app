/**
 * The Class teacher's part of the next parent-teacher meeting on Your Class
 * (audit F-286, later item b6): its day and, when the school has set times by
 * roll number in Settings, which of the Section's children's families come in
 * each slot, with the children who have no time listed apart so the Class
 * teacher can tell those families when to come. The slots come from
 * lib/calendar/ptm-times.ts, which the families' calendars use too, so a
 * family and its Class teacher read the same time.
 *
 * The children are those in the Section on the meeting's days, not today's,
 * because a family's calendar finds its child's roll number in the place that
 * covers the meeting (lib/calendar/parent.ts): a child moving Section before
 * the meeting comes under the new Section, by its roll number there.
 *
 * The meeting comes from the calendar of the Section's own school year only,
 * and a place with no last day ends with that year, as on a family's
 * calendar: near the end of a session the next session's calendar may hold a
 * meeting already, which is for next year's Sections.
 *
 * Pure: the page reads the calendar, the settings and the Section's places
 * (./ptm-read.ts).
 */

import type { CalendarDay, DatedCalendar } from "@/lib/calendar/days";
import { PTM_WORDS, sectionSlots } from "@/lib/calendar/ptm-times";
import type { PtmTimes } from "@/lib/settings/registry";
import { datesInWords } from "../admin/calendar/build";
import { nextMeeting } from "../classes/section-remarks";

type Child = { studentId: string; name: string; rollNo: string | null };

export type MeetingPart = {
  /** "21 November 2026". */
  when: string;
  /** Null while the school has set no times by roll number. */
  slots: { words: string; children: Child[] }[] | null;
  /** Children with no time: a missing roll number, one that isn't a whole number, or one whose slot would end after midnight. */
  noTime: Child[];
};

/** A child's place in the Section: from its first day, to its last (null while it lasts). */
export type SectionPlace = Child & { from: string; to: string | null };

/** The first and last day of the Section's school year (its academic session). */
export type SchoolYear = { startsOn: string; endsOn: string };

/**
 * The Section's next parent-teacher meeting for its Class, from its own school
 * year's calendar alone; none when the Section's year is unknown.
 */
export function nextSectionMeeting(calendars: readonly DatedCalendar[], year: SchoolYear | null, classId: string, today: string): CalendarDay | null {
  if (!year) return null;
  return nextMeeting(
    calendars.filter((c) => c.startsOn === year.startsOn && c.endsOn === year.endsOn),
    classId,
    today,
  );
}

/**
 * The children whose place in the Section covers a day of the meeting, the
 * test lib/calendar/parent.ts uses for a family's places (a place with no last
 * day lasts to the end of its school year), one row a child.
 */
export function childrenOnMeeting(places: readonly SectionPlace[], meeting: Pick<CalendarDay, "startsOn" | "endsOn">, year: SchoolYear): Child[] {
  const latest = new Map<string, SectionPlace>();
  for (const p of places) {
    if (p.from > meeting.endsOn || (p.to ?? year.endsOn) < meeting.startsOn) continue;
    const known = latest.get(p.studentId);
    if (!known || p.from > known.from) latest.set(p.studentId, p);
  }
  return [...latest.values()].map(({ studentId, name, rollNo }) => ({ studentId, name, rollNo }));
}

/** The part, or null when no parent-teacher meeting is coming for the Section's Class. */
export function meetingPart(meeting: CalendarDay | null, times: PtmTimes | null, children: readonly Child[]): MeetingPart | null {
  if (!meeting) return null;
  const when = datesInWords(meeting);
  if (!times) return { when, slots: null, noTime: [] };
  const { slots, noTime } = sectionSlots(children, times);
  return { when, slots: slots.map((s) => ({ words: PTM_WORDS.slot(s.slot), children: s.children })), noTime };
}
