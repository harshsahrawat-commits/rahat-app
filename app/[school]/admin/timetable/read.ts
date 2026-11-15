/**
 * Reads the Timetable pages share (docs/timetable.md): one session's dates,
 * its lessons, its bell times, its Saturdays, and the names a week shows.
 * Server-only (the request's Supabase client), apart from saturdaysOf. Lessons page by 1,000 rows for
 * the reason teaching/read.ts gives: a school's week passes that (sixty
 * Sections of forty-eight periods each). A failed read throws (readData) to
 * the area's "couldn't load" screen, never a half week.
 */

import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { shortTime } from "@/lib/timetable/times";
import type { LessonRow } from "@/lib/timetable/week";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

const PAGE_SIZE = 1000;

export type PeriodRow = { id: string; name: string; startsAt: string; endsAt: string };

/** One session's bell times, in the order they ring. */
export async function readPeriods(supabase: ServerSupabase, schoolId: string, sessionId: string): Promise<PeriodRow[]> {
  const rows =
    readData(
      await supabase
        .from("timetable_periods")
        .select("id, name, starts_at, ends_at")
        .eq("school_id", schoolId)
        .eq("session_id", sessionId)
        .order("starts_at"),
    ) ?? [];
  return rows.map((p) => ({ id: p.id, name: p.name, startsAt: shortTime(p.starts_at), endsAt: shortTime(p.ends_at) }));
}

/** A session's name and dates, or null when it is not this school's. */
export async function readSessionDates(
  supabase: ServerSupabase,
  schoolId: string,
  sessionId: string,
): Promise<{ id: string; name: string; startsOn: string; endsOn: string } | null> {
  const row = readData(
    await supabase
      .from("academic_sessions")
      .select("id, name, starts_on, ends_on")
      .eq("school_id", schoolId)
      .eq("id", sessionId)
      .maybeSingle(),
  );
  return row ? { id: row.id, name: row.name, startsOn: row.starts_on, endsOn: row.ends_on } : null;
}

/**
 * One session's lessons that have not ended before `from`, narrowed to some
 * teaching groups or one teacher when given.
 */
export async function readLessons(
  supabase: ServerSupabase,
  schoolId: string,
  sessionId: string,
  from: string,
  only: { groupIds?: readonly string[]; staffId?: string } = {},
): Promise<LessonRow[]> {
  if (only.groupIds && only.groupIds.length === 0) return [];
  const rows: LessonRow[] = [];
  for (let at = 0; ; ) {
    let query = supabase
      .from("lessons")
      .select("id, period_id, weekday, teaching_group_id, staff_id, room_id, valid_from, valid_to")
      .eq("school_id", schoolId)
      .eq("session_id", sessionId)
      .or(`valid_to.is.null,valid_to.gte.${from}`);
    if (only.groupIds) query = query.in("teaching_group_id", [...only.groupIds]);
    if (only.staffId) query = query.eq("staff_id", only.staffId);
    const page =
      readData(
        await query
          .order("valid_from", { ascending: true })
          .order("id", { ascending: true })
          .range(at, at + PAGE_SIZE - 1),
      ) ?? [];
    if (page.length === 0) break;
    rows.push(...page);
    at += page.length;
  }
  return rows;
}

export type SaturdayRow = { class_level_id: string | null; saturdays: string };

/** The session's Saturdays as its calendar sets them: the school's, and any Class's own. */
export async function readSaturdayRows(supabase: ServerSupabase, schoolId: string, sessionId: string): Promise<SaturdayRow[]> {
  return (
    readData(
      await supabase
        .from("calendar_weeks")
        .select("class_level_id, saturdays")
        .eq("school_id", schoolId)
        .eq("session_id", sessionId)
        .is("removed_at", null),
    ) ?? []
  );
}

/** A Class's Saturdays: its own when it has them, else the school's, else null (no calendar yet). */
export function saturdaysOf(rows: readonly SaturdayRow[], classLevelId: string | null): string | null {
  const own = classLevelId ? rows.find((r) => r.class_level_id === classLevelId) : undefined;
  return (own ?? rows.find((r) => r.class_level_id === null))?.saturdays ?? null;
}

/** Every member of staff's name, past staff included, since an old lesson may name them. */
export async function readStaffNames(supabase: ServerSupabase, schoolId: string): Promise<Map<string, string>> {
  const rows = readData(await supabase.from("staff").select("id, full_name, email").eq("school_id", schoolId)) ?? [];
  return new Map(rows.map((s) => [s.id, s.full_name ?? s.email ?? ""] as const));
}

/** The admin's own accounts, which teach no lesson (lessons_guard). */
export async function readAdminStaffIds(supabase: ServerSupabase, schoolId: string): Promise<Set<string>> {
  const rows = readData(await supabase.from("staff").select("id").eq("school_id", schoolId).eq("role", "admin")) ?? [];
  return new Set(rows.map((s) => s.id));
}
