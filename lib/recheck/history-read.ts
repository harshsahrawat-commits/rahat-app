/**
 * Reads the school calendar's history for the re-check of everything dated
 * (./dated.ts): every holiday or break, every working day, every exam week
 * and every week ever saved, the removed ones included, so the calendar as
 * it stood at any moment can be read back, and when an exam week's "Marks
 * due by" was set. Row security lets the school's staff read the
 * whole calendar, removed rows included (migration 20261030140000); nothing
 * in it is a person's.
 *
 * The rows are read a page at a time, since PostgREST answers at most 1,000
 * rows a request (max_rows) and stops there silently. A failed read throws
 * (readData), as every page read does.
 */

import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { isDayKind, isSaturdays } from "@/lib/calendar/days";
import type { CalendarHistory, HistoryDay, HistoryWeek } from "./dated";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

/** One page of rows: PostgREST's cap. */
const PAGE = 1000;

export async function readCalendarHistory(supabase: ServerSupabase, schoolId: string): Promise<CalendarHistory> {
  const readDays = async () => {
    const days: HistoryDay[] = [];
    for (let from = 0; ; from += PAGE) {
      const page =
        readData(
          await supabase
            .from("calendar_days")
            .select("id, session_id, kind, name, starts_on, ends_on, whole_school, marks_due_on, replaces_id, created_at, removed_at, calendar_day_classes(class_level_id)")
            .eq("school_id", schoolId)
            // Only a closed or open day changes whether the school is open; an exam week has its "Marks due by". PTMs and events have neither.
            .in("kind", ["closed", "open", "exam"])
            .order("created_at")
            .order("id")
            .range(from, from + PAGE - 1),
        ) ?? [];
      for (const d of page) {
        if (!isDayKind(d.kind)) continue;
        days.push({
          id: d.id,
          sessionId: d.session_id,
          kind: d.kind,
          name: d.name,
          startsOn: d.starts_on,
          endsOn: d.ends_on,
          wholeSchool: d.whole_school,
          classLevelIds: (d.calendar_day_classes ?? []).map((c) => c.class_level_id),
          marksDueOn: d.marks_due_on,
          replacesId: d.replaces_id,
          createdAt: d.created_at,
          removedAt: d.removed_at,
        });
      }
      if (page.length < PAGE) return days;
    }
  };
  const readWeeks = async () => {
    const weeks: HistoryWeek[] = [];
    for (let from = 0; ; from += PAGE) {
      const page =
        readData(
          await supabase
            .from("calendar_weeks")
            .select("id, session_id, class_level_id, saturdays, created_at, removed_at")
            .eq("school_id", schoolId)
            .order("created_at")
            .order("id")
            .range(from, from + PAGE - 1),
        ) ?? [];
      for (const w of page) {
        if (!isSaturdays(w.saturdays)) continue;
        weeks.push({ id: w.id, sessionId: w.session_id, classLevelId: w.class_level_id, saturdays: w.saturdays, createdAt: w.created_at, removedAt: w.removed_at });
      }
      if (page.length < PAGE) return weeks;
    }
  };
  const [sessionsRes, days, weeks] = await Promise.all([
    supabase.from("academic_sessions").select("id, starts_on, ends_on").eq("school_id", schoolId),
    readDays(),
    readWeeks(),
  ]);
  return {
    sessions: (readData(sessionsRes) ?? []).map((s) => ({ id: s.id, startsOn: s.starts_on, endsOn: s.ends_on })),
    days,
    weeks,
  };
}
