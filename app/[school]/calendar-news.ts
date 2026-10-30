/**
 * The school calendar's days in "What's happening in school" on the staff
 * home (the school calendar flow, step 4): each holiday or break, working
 * day, exam week, PTM and event from a week before its first day until its
 * last, so staff see a working Saturday or a break coming. The calendar is
 * the whole school's, so every day shows, with the Classes it is for.
 *
 * calendarNewsItems is pure and tested (calendar-news.test.ts);
 * readCalendarNews reads the school's Classes and its calendars for it.
 */

import { addDays, type DatedCalendar } from "@/lib/calendar/days";
import { dayInWords, rangeInWords } from "@/lib/school/dates";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import type { NewsItem } from "@/lib/notices/staff-items";
import { calendarCopy, type CalendarCopy } from "./admin/calendar/copy";
import { classRuns, listInWords, type ClassInOrder } from "./admin/calendar/helpers";
import { schoolWords } from "./admin/school-words";
import { schoolCalendars } from "./calendar-reads";

/** How many days before its first day a calendar day shows. */
export const AHEAD_DAYS = 7;

/** The calendar's days in "What's happening in school" today. */
export function calendarNewsItems(
  calendars: readonly DatedCalendar[],
  classes: readonly ClassInOrder[],
  today: string,
  copy: CalendarCopy,
): NewsItem[] {
  return calendars.flatMap((c) =>
    c.calendar.days
      .filter((d) => addDays(d.startsOn, -AHEAD_DAYS) <= today && today <= d.endsOn)
      .map((d): NewsItem => {
        const dates = d.startsOn === d.endsOn ? (dayInWords(d.startsOn) ?? d.startsOn) : rangeInWords(d.startsOn, d.endsOn);
        const who = d.wholeSchool ? copy.days.wholeSchool : listInWords(classRuns(new Set(d.classLevelIds), classes));
        const shows = new Date(`${addDays(d.startsOn, -AHEAD_DAYS)}T00:00:00+05:30`).toISOString();
        return {
          key: `calendar:${d.id}`,
          what: `${d.name}, ${dates}`,
          detail: who ? `${copy.kinds[d.kind].label} · ${who}` : copy.kinds[d.kind].label,
          // It arrives the day it starts to show, or the day it was added if later.
          arrivedAt: Date.parse(d.createdAt) > Date.parse(shows) ? d.createdAt : shows,
          href: null,
        };
      }),
  );
}

/** The calendar's days for the staff home, in the school's words for Class. */
export async function readCalendarNews(actor: StaffActor, today: string): Promise<NewsItem[]> {
  const [calendars, { terms }, classesRes] = await Promise.all([
    schoolCalendars(actor.schoolId),
    schoolWords(actor.schoolId),
    actor.supabase.from("class_levels").select("id, name").eq("school_id", actor.schoolId).order("sort_order"),
  ]);
  return calendarNewsItems(calendars, readData(classesRes) ?? [], today, calendarCopy(terms));
}
