/**
 * The reads behind the Medical room page and the visits on a child's page
 * (Harsh, 22 December 2026).
 *
 * Who opens the page: whoever works in the medical room, by the database's own
 * answer (schools_i_record_health(), the rule add_medical_visit() keeps), who
 * writes; and the admin, who reads and never writes (audit F-003). Everyone
 * else finds it not there; a teacher reads a visit on the child's page.
 *
 * Every read is through the person's own client, so medical_visits' read rule
 * holds as well. A failed read throws, through readData(), so the page says
 * "couldn't load" and never "no visits".
 *
 * Server-only.
 */

import { cache } from "react";
import { isAdminRole } from "@/lib/roles";
import { sectionLabel } from "@/lib/school/labels";
import { staffForPage, type StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import type { Database } from "@/lib/supabase/database.types";

type Reader = Pick<StaffActor, "supabase" | "schoolId">;

/** Whether this person works in this school's medical room today, as the database answers it. */
export async function worksInMedicalRoom({ supabase, schoolId }: Reader): Promise<boolean> {
  return (readData(await supabase.rpc("schools_i_record_health")) ?? []).includes(schoolId);
}

/** The person and whether they write visits; null for whoever the page is not for, and the page answers not found. */
export const medicalRoomForPage = cache(async (slug: string): Promise<{ actor: StaffActor; writes: boolean } | null> => {
  const actor = await staffForPage(slug);
  if (!actor) return null;
  const writes = await worksInMedicalRoom(actor);
  return writes || isAdminRole(actor.role) ? { actor, writes } : null;
});

const COLUMNS =
  "id, student_id, came_on, came_at, reason, details, given, outcome, left_at, told_family, written_by_name, finished_by_name, in_error_by_name, in_error_at";

export type Visit = Pick<
  Database["public"]["Tables"]["medical_visits"]["Row"],
  | "id"
  | "student_id"
  | "came_on"
  | "came_at"
  | "reason"
  | "details"
  | "given"
  | "outcome"
  | "left_at"
  | "told_family"
  | "written_by_name"
  | "finished_by_name"
  | "in_error_by_name"
  | "in_error_at"
>;

/** A visit with the child's name, and the Section he was in on that day. */
export type NamedVisit = Visit & { child: string; section: string | null };

/** Every visit nobody has finished yet, whatever its day, the longest wait first. */
export async function readOpenVisits(reader: Reader): Promise<NamedVisit[]> {
  const rows =
    readData(
      await reader.supabase
        .from("medical_visits")
        .select(`${COLUMNS}, students(full_name)`)
        .eq("school_id", reader.schoolId)
        .is("outcome", null)
        .is("in_error_at", null)
        .order("came_at", { ascending: true })
        .order("id", { ascending: true }),
    ) ?? [];
  return named(reader, rows);
}

/** One day's visits, the latest first, wrong entries among them. */
export async function readVisitsOn(reader: Reader, day: string): Promise<NamedVisit[]> {
  const rows =
    readData(
      await reader.supabase
        .from("medical_visits")
        .select(`${COLUMNS}, students(full_name)`)
        .eq("school_id", reader.schoolId)
        .eq("came_on", day)
        .order("came_at", { ascending: false })
        .order("id", { ascending: true }),
    ) ?? [];
  return named(reader, rows);
}

/** One child's visits, the latest first. */
export async function readChildVisits({ supabase, schoolId }: Reader, studentId: string): Promise<Visit[]> {
  return (
    readData(
      await supabase
        .from("medical_visits")
        .select(COLUMNS)
        .eq("school_id", schoolId)
        .eq("student_id", studentId)
        .order("came_at", { ascending: false })
        .order("id", { ascending: true }),
    ) ?? []
  );
}

/** Few enough children's ids for one address (#442). */
const IDS_PER_READ = 50;

async function named({ supabase, schoolId }: Reader, rows: (Visit & { students: { full_name: string } | null })[]): Promise<NamedVisit[]> {
  const ids = [...new Set(rows.map((r) => r.student_id))];
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += IDS_PER_READ) chunks.push(ids.slice(i, i + IDS_PER_READ));
  const places = (
    await Promise.all(
      chunks.map((chunk) =>
        supabase
          .from("enrollments")
          .select("student_id, valid_from, valid_to, sections(name, class_levels(name, short_name))")
          .eq("school_id", schoolId)
          .in("student_id", chunk)
          .neq("status", "entered_in_error")
          .order("valid_from", { ascending: false })
          .then((r) => readData(r) ?? []),
      ),
    )
  ).flat();
  return rows.map(({ students, ...visit }) => {
    // The newest place that had begun by the visit's day and had not ended.
    const place = places.find((p) => p.student_id === visit.student_id && p.valid_from <= visit.came_on && (!p.valid_to || p.valid_to >= visit.came_on));
    const level = place?.sections?.class_levels;
    return {
      ...visit,
      child: students?.full_name ?? "",
      section: level ? sectionLabel({ name: level.name, shortName: level.short_name }, place.sections!.name) : null,
    };
  });
}
