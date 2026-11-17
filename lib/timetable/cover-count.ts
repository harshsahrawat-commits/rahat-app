/**
 * Which covers count (docs/timetable.md, "Counting covers"; issue #868). A
 * cover stands until someone calls it off, and a holiday the school adds to
 * its calendar after a cover was confirmed calls off nothing: should the
 * holiday be taken back, the cover is still there. But a lesson the school
 * does not teach that day is no duty, so a cover of it is not counted in
 * Rahat's "fewest covers this month" and its most covers a day for one
 * person (cover_max_a_day). My calendar and the Cover page already leave
 * such a lesson out (lessonsOn()).
 *
 * Pure: no Supabase, no React, so it is tested alone; the read is
 * readCountedCovers() in app/[school]/cover/read.ts.
 */

import type { DatedCalendar } from "@/lib/calendar/days";
import { closedSectionsOn, lessonsOn, type DayGroup, type DayLesson } from "./cover-day";

/** What a cover must carry to be counted: its lesson and its day. */
export type CountableCover = { lessonId: string; onDate: string };

/**
 * The covers whose lesson the school teaches on the cover's day, by the
 * school's calendar (lessonsOn()). A cover whose lesson or group could not be
 * read is kept: only a lesson known not to be taught that day leaves the count.
 */
export function coversTaught<C extends CountableCover>(
  covers: readonly C[],
  lessons: ReadonlyMap<string, DayLesson>,
  groups: ReadonlyMap<string, DayGroup>,
  classOf: ReadonlyMap<string, string>,
  calendars: readonly DatedCalendar[],
): C[] {
  const closedOn = new Map<string, Set<string>>();
  const closed = (day: string) => {
    let got = closedOn.get(day);
    if (!got) {
      got = closedSectionsOn(calendars, day, classOf);
      closedOn.set(day, got);
    }
    return got;
  };
  return covers.filter((c) => {
    const lesson = lessons.get(c.lessonId);
    return lesson === undefined || lessonsOn(c.onDate, [lesson], groups, closed(c.onDate)).length > 0;
  });
}

/** How many covers each member of staff has among those given. */
export function coversByStaff(covers: readonly { staffId: string }[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const c of covers) out.set(c.staffId, (out.get(c.staffId) ?? 0) + 1);
  return out;
}
