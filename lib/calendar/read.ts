/**
 * Reads one session's calendar for the school's staff: its weeks and the days
 * not removed, each with its Classes, shaped for lib/calendar/days.ts. Row
 * security lets the school's staff read the whole calendar (migration
 * 20261030140000); a parent reads theirs through parent_child_calendar().
 *
 * A failed read throws (readData), as every page read does: a calendar that
 * silently came back empty would count holidays as school days.
 */

import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { isDayKind, isSaturdays, type CalendarDay, type Saturdays, type SessionCalendar } from "./days";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

/** A Class's own Saturdays, with the week's id so the admin can take it back. */
export type ClassWeek = { id: string; classLevelId: string; saturdays: Saturdays };

export type SessionCalendarRead = {
  calendar: SessionCalendar;
  /** The whole school's week, while the session has one. */
  schoolWeekId: string | null;
  classWeeks: ClassWeek[];
};

export async function readSessionCalendar(
  supabase: ServerSupabase,
  schoolId: string,
  sessionId: string,
): Promise<SessionCalendarRead> {
  const [weeksRes, daysRes] = await Promise.all([
    supabase
      .from("calendar_weeks")
      .select("id, class_level_id, saturdays")
      .eq("school_id", schoolId)
      .eq("session_id", sessionId)
      .is("removed_at", null),
    supabase
      .from("calendar_days")
      .select("id, kind, name, starts_on, ends_on, whole_school, marks_due_on, created_at, calendar_day_classes(class_level_id)")
      .eq("school_id", schoolId)
      .eq("session_id", sessionId)
      .is("removed_at", null)
      .order("starts_on")
      .order("created_at"),
  ]);

  let saturdays: Saturdays | null = null;
  let schoolWeekId: string | null = null;
  const classWeeks: ClassWeek[] = [];
  for (const w of readData(weeksRes) ?? []) {
    if (!isSaturdays(w.saturdays)) continue;
    if (w.class_level_id === null) {
      saturdays = w.saturdays;
      schoolWeekId = w.id;
    } else {
      classWeeks.push({ id: w.id, classLevelId: w.class_level_id, saturdays: w.saturdays });
    }
  }

  const days: CalendarDay[] = [];
  for (const d of readData(daysRes) ?? []) {
    if (!isDayKind(d.kind)) continue;
    days.push({
      id: d.id,
      kind: d.kind,
      name: d.name,
      startsOn: d.starts_on,
      endsOn: d.ends_on,
      wholeSchool: d.whole_school,
      classLevelIds: (d.calendar_day_classes ?? []).map((c) => c.class_level_id),
      marksDueOn: d.marks_due_on,
      createdAt: d.created_at,
    });
  }

  return {
    calendar: { saturdays, classSaturdays: new Map(classWeeks.map((w) => [w.classLevelId, w.saturdays] as const)), days },
    schoolWeekId,
    classWeeks,
  };
}
