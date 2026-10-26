/**
 * Reads the "Who teaches what" page shares. Server-only (the request's
 * Supabase client); what the page makes of the rows is in page.tsx. Each read
 * pages by 1,000 rows for the reason admin/staff/read.ts gives: the API caps
 * a request at 1,000 rows, and a school's groups across its Classes, or its
 * teaching assignments across years, pass that. A failed read throws
 * (readData) to the area's "couldn't load" screen, never a half list.
 */

import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

const PAGE_SIZE = 1000;

export type GroupRow = {
  id: string;
  kind: string;
  name: string | null;
  subject_id: string;
  class_subject_id: string | null;
  closed_on: string | null;
  created_at: string;
};

/** One session's teaching groups, open and closed, oldest first. */
export async function readGroups(supabase: ServerSupabase, schoolId: string, sessionId: string): Promise<GroupRow[]> {
  const rows: GroupRow[] = [];
  for (let from = 0; ; ) {
    const page =
      readData(
        await supabase
          .from("teaching_groups")
          .select("id, kind, name, subject_id, class_subject_id, closed_on, created_at")
          .eq("school_id", schoolId)
          .eq("session_id", sessionId)
          .order("created_at", { ascending: true })
          .order("id", { ascending: true })
          .range(from, from + PAGE_SIZE - 1),
      ) ?? [];
    if (page.length === 0) break;
    rows.push(...page);
    from += page.length;
  }
  return rows;
}

export type GroupSectionRow = { teaching_group_id: string; section_id: string };

/** Which Sections each of one session's groups draws from. */
export async function readGroupSections(
  supabase: ServerSupabase,
  schoolId: string,
  sessionId: string,
): Promise<GroupSectionRow[]> {
  const rows: GroupSectionRow[] = [];
  for (let from = 0; ; ) {
    const page =
      readData(
        await supabase
          .from("teaching_group_sections")
          .select("teaching_group_id, section_id")
          .eq("school_id", schoolId)
          .eq("session_id", sessionId)
          .order("id", { ascending: true })
          .range(from, from + PAGE_SIZE - 1),
      ) ?? [];
    if (page.length === 0) break;
    rows.push(...page);
    from += page.length;
  }
  return rows;
}

export type AssignmentRow = {
  id: string;
  staff_id: string;
  teaching_group_id: string;
  valid_from: string;
  valid_to: string | null;
};

/**
 * Every teaching assignment of the school, newest first. Assignments carry
 * no session of their own, and a list of group ids would not fit in a
 * request, so the page keeps the ones for the groups it shows. Given a member
 * of staff, only theirs (admin/staff/work-read.ts).
 */
export async function readAssignments(supabase: ServerSupabase, schoolId: string, staffId?: string): Promise<AssignmentRow[]> {
  const rows: AssignmentRow[] = [];
  for (let from = 0; ; ) {
    let query = supabase
      .from("teaching_assignments")
      .select("id, staff_id, teaching_group_id, valid_from, valid_to")
      .eq("school_id", schoolId);
    if (staffId) query = query.eq("staff_id", staffId);
    const page =
      readData(
        await query
          .order("valid_from", { ascending: false })
          .order("id", { ascending: true })
          .range(from, from + PAGE_SIZE - 1),
      ) ?? [];
    if (page.length === 0) break;
    rows.push(...page);
    from += page.length;
  }
  return rows;
}
