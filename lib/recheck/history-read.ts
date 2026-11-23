/**
 * Reads the school calendar's history for the re-check of everything dated
 * (./dated.ts): every holiday or break and every week ever saved, the
 * removed ones included, so a closure can be dated from the first of the
 * rules that closed the same day (a holiday renamed keeps its date). Row
 * security lets the school's staff read the whole calendar, removed rows
 * included (migration 20261030140000); nothing in it is a person's.
 *
 * A failed read throws (readData), as every page read does.
 */

import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { isDayKind, isSaturdays } from "@/lib/calendar/days";
import type { CalendarHistory, HistoryDay, HistoryWeek } from "./dated";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

/** Rows per read: PostgREST stops an unpaged read silently at its cap, and a school saves a few dozen days a year. */
const CAP = 5000;

export async function readCalendarHistory(supabase: ServerSupabase, schoolId: string): Promise<CalendarHistory> {
  const [sessionsRes, daysRes, weeksRes] = await Promise.all([
    supabase.from("academic_sessions").select("id, starts_on, ends_on").eq("school_id", schoolId),
    supabase
      .from("calendar_days")
      .select("id, replaces_id, kind, starts_on, ends_on, whole_school, created_at, calendar_day_classes(class_level_id)")
      .eq("school_id", schoolId)
      .eq("kind", "closed")
      .order("created_at")
      .limit(CAP),
    supabase.from("calendar_weeks").select("id, session_id, class_level_id, saturdays, created_at, removed_at").eq("school_id", schoolId).order("created_at").limit(CAP),
  ]);
  const dayRows = readData(daysRes) ?? [];
  const weekRows = readData(weeksRes) ?? [];
  if (dayRows.length >= CAP || weekRows.length >= CAP) throw new Error("Couldn't read the calendar's history: it is longer than one read.");
  const days = new Map<string, HistoryDay>();
  for (const d of dayRows) {
    if (!isDayKind(d.kind)) continue;
    days.set(d.id, {
      id: d.id,
      replacesId: d.replaces_id,
      kind: d.kind,
      startsOn: d.starts_on,
      endsOn: d.ends_on,
      wholeSchool: d.whole_school,
      classLevelIds: (d.calendar_day_classes ?? []).map((c) => c.class_level_id),
      createdAt: d.created_at,
    });
  }
  const weeks: HistoryWeek[] = weekRows.flatMap((w) =>
    isSaturdays(w.saturdays)
      ? [{ id: w.id, sessionId: w.session_id, classLevelId: w.class_level_id, saturdays: w.saturdays, createdAt: w.created_at, removedAt: w.removed_at }]
      : [],
  );
  return {
    sessions: (readData(sessionsRes) ?? []).map((s) => ({ id: s.id, startsOn: s.starts_on, endsOn: s.ends_on })),
    days,
    weeks,
  };
}
