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
import { isDayKind, isSaturdays, type CalendarDay, type DatedCalendar, type Saturdays, type SessionCalendar } from "./days";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

/** A Class's own Saturdays, with the week's id so the admin can take it back. */
export type ClassWeek = { id: string; classLevelId: string; saturdays: Saturdays };

export type SessionCalendarRead = {
  calendar: SessionCalendar;
  /** The whole school's week, while the session has one. */
  schoolWeekId: string | null;
  classWeeks: ClassWeek[];
};

type WeekRow = { id: string; class_level_id: string | null; saturdays: string };
type DayRow = {
  id: string;
  kind: string;
  name: string;
  starts_on: string;
  ends_on: string;
  whole_school: boolean;
  marks_due_on: string | null;
  created_at: string;
  calendar_day_classes: { class_level_id: string }[] | null;
};

const WEEK_COLUMNS = "id, class_level_id, saturdays";
const DAY_COLUMNS = "id, kind, name, starts_on, ends_on, whole_school, marks_due_on, created_at, calendar_day_classes(class_level_id)";

/** One session's rows, shaped for lib/calendar/days.ts. */
function shape(weekRows: readonly WeekRow[], dayRows: readonly DayRow[]): SessionCalendarRead {
  let saturdays: Saturdays | null = null;
  let schoolWeekId: string | null = null;
  const classWeeks: ClassWeek[] = [];
  for (const w of weekRows) {
    if (!isSaturdays(w.saturdays)) continue;
    if (w.class_level_id === null) {
      saturdays = w.saturdays;
      schoolWeekId = w.id;
    } else {
      classWeeks.push({ id: w.id, classLevelId: w.class_level_id, saturdays: w.saturdays });
    }
  }

  const days: CalendarDay[] = [];
  for (const d of dayRows) {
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

export async function readSessionCalendar(
  supabase: ServerSupabase,
  schoolId: string,
  sessionId: string,
): Promise<SessionCalendarRead> {
  const [weeksRes, daysRes] = await Promise.all([
    supabase.from("calendar_weeks").select(WEEK_COLUMNS).eq("school_id", schoolId).eq("session_id", sessionId).is("removed_at", null),
    supabase
      .from("calendar_days")
      .select(DAY_COLUMNS)
      .eq("school_id", schoolId)
      .eq("session_id", sessionId)
      .is("removed_at", null)
      .order("starts_on")
      .order("created_at"),
  ]);
  return shape(readData(weeksRes) ?? [], readData(daysRes) ?? []);
}

/**
 * Every session of the school with its calendar, for what counts school days
 * across them (the registers, the bell, marks deadlines): a school has a
 * session or two, so three reads cover them all.
 */
export async function readSchoolCalendars(supabase: ServerSupabase, schoolId: string): Promise<DatedCalendar[]> {
  const [sessionsRes, weeksRes, daysRes] = await Promise.all([
    supabase.from("academic_sessions").select("id, starts_on, ends_on").eq("school_id", schoolId),
    supabase.from("calendar_weeks").select("session_id, id, class_level_id, saturdays").eq("school_id", schoolId).is("removed_at", null),
    supabase
      .from("calendar_days")
      .select("session_id, id, kind, name, starts_on, ends_on, whole_school, marks_due_on, created_at, calendar_day_classes(class_level_id)")
      .eq("school_id", schoolId)
      .is("removed_at", null)
      .order("starts_on")
      .order("created_at"),
  ]);
  const weeks = readData(weeksRes) ?? [];
  const days = readData(daysRes) ?? [];
  return (readData(sessionsRes) ?? []).map((s) => ({
    startsOn: s.starts_on,
    endsOn: s.ends_on,
    calendar: shape(
      weeks.filter((w) => w.session_id === s.id),
      days.filter((d) => d.session_id === s.id),
    ).calendar,
  }));
}
