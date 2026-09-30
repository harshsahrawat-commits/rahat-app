/**
 * Reads the School set-up pages that work session by session share (Staff's
 * Class teachers, Who teaches what): the school's sessions and which one the
 * page shows, that session's Sections with their labels, and the staff who
 * can be given something to teach. Server-only (the request's Supabase
 * client); a failed read throws (readData) to the area's "couldn't load"
 * screen, never a half list.
 */

import { sectionLabel } from "@/lib/school/labels";
import { shownSession } from "@/lib/school/sessions";
import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { bySectionName } from "./classes/helpers";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export type SessionRow = { id: string; name: string; startsOn: string };

/** The school's sessions, its current one, and the one a page shows (?session=). */
export async function readSessions(
  supabase: ServerSupabase,
  schoolId: string,
  asked: unknown,
): Promise<{ sessions: SessionRow[]; currentId: string | null; shown: SessionRow | null }> {
  // Plain queries, no embeds: schools and academic_sessions point at each
  // other both ways, which PostgREST cannot tell apart.
  const [sessionsRes, schoolRes] = await Promise.all([
    supabase.from("academic_sessions").select("id, name, starts_on").eq("school_id", schoolId).order("starts_on", { ascending: false }),
    supabase.from("schools").select("current_session_id").eq("id", schoolId).maybeSingle(),
  ]);
  const sessions = (readData(sessionsRes) ?? []).map((s) => ({ id: s.id, name: s.name, startsOn: s.starts_on }));
  const currentId = readData(schoolRes)?.current_session_id ?? null;
  return { sessions, currentId, shown: shownSession(sessions, currentId, asked) };
}

export type SectionWithLabel = {
  id: string;
  /** "IV-A", or the Class's name for an unnamed Section. */
  label: string;
  name: string | null;
  classLevelId: string;
  className: string;
  classSortOrder: number;
};

/** One session's Sections in the school's order of Classes, then by name, each with its label. */
export async function readSectionsWithLabels(
  supabase: ServerSupabase,
  schoolId: string,
  sessionId: string,
): Promise<SectionWithLabel[]> {
  const [classesRes, sectionsRes] = await Promise.all([
    supabase.from("class_levels").select("id, name, short_name, sort_order").eq("school_id", schoolId),
    supabase.from("sections").select("id, name, class_level_id").eq("school_id", schoolId).eq("session_id", sessionId),
  ]);
  const classes = new Map((readData(classesRes) ?? []).map((c) => [c.id, c] as const));
  const rows = [...(readData(sectionsRes) ?? [])].sort(bySectionName);
  const out: SectionWithLabel[] = [];
  for (const s of rows) {
    const klass = classes.get(s.class_level_id);
    if (!klass) continue;
    out.push({
      id: s.id,
      label: sectionLabel({ name: klass.name, shortName: klass.short_name }, s.name),
      name: s.name,
      classLevelId: s.class_level_id,
      className: klass.name,
      classSortOrder: klass.sort_order,
    });
  }
  return out.sort((a, b) => a.classSortOrder - b.classSortOrder || a.className.localeCompare(b.className) || 0);
}

export type StaffOption = { id: string; name: string };

/**
 * The staff who can be given a Section or a group: on a kind of account that
 * can sign in, and still with the school. By name.
 */
export async function readTeachableStaff(supabase: ServerSupabase, schoolId: string): Promise<StaffOption[]> {
  const [staffRes, kindsRes] = await Promise.all([
    supabase.from("staff").select("id, full_name, email, kind_id, left_on").eq("school_id", schoolId).is("left_on", null),
    supabase.from("staff_kinds").select("id, no_sign_in").eq("school_id", schoolId),
  ]);
  const signsIn = new Set((readData(kindsRes) ?? []).filter((k) => !k.no_sign_in).map((k) => k.id));
  return (readData(staffRes) ?? [])
    .filter((s) => s.kind_id !== null && signsIn.has(s.kind_id))
    .map((s) => ({ id: s.id, name: s.full_name ?? s.email ?? "" }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
