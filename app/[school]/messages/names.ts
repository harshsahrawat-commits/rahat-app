/**
 * The names the Messages pages show beside a conversation (R4): the child it
 * is about (or whose family wrote or was written to), and the clerk of the
 * office who took it; the Section a cover request is about (R8); and the
 * Section or teaching group a standing answer is kept for (R13). A
 * conversation keeps only ids for these, so they are
 * read here, through the person's own client: every member of staff reads
 * the school's children and staff by name (students_select_school_staff,
 * staff_member_read).
 *
 * A failed read throws (readData), as every page read does.
 *
 * Server-only.
 */

import type { RequestSummary } from "@/lib/requests/read";
import { sectionLabel } from "@/lib/school/labels";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";

export type ConversationNames = { children: ReadonlyMap<string, string>; staff: ReadonlyMap<string, string> };

/** The child a conversation is about, or the child whose family wrote or was written to. */
export function childOf(r: RequestSummary): string | null {
  return r.aboutStudentId ?? r.askerStudentId ?? r.recipient?.studentId ?? null;
}

export async function readNames(actor: StaffActor, requests: readonly RequestSummary[]): Promise<ConversationNames> {
  const childIds = [...new Set(requests.map(childOf).filter((id): id is string => id !== null))];
  const staffIds = [
    ...new Set(
      requests
        .map((r) => (r.recipient?.kind === "office" ? r.recipient.claimedBy : null))
        .filter((id): id is string => id !== null && id !== actor.staffId),
    ),
  ];
  const [children, staff] = await Promise.all([
    childIds.length > 0
      ? actor.supabase.from("students").select("id, full_name").eq("school_id", actor.schoolId).in("id", childIds)
      : Promise.resolve(null),
    staffIds.length > 0
      ? actor.supabase.from("staff").select("id, full_name").eq("school_id", actor.schoolId).in("id", staffIds)
      : Promise.resolve(null),
  ]);
  return {
    children: new Map((children ? (readData(children) ?? []) : []).map((s) => [s.id, s.full_name])),
    staff: new Map(
      (staff ? (readData(staff) ?? []) : []).filter((s) => s.full_name && s.full_name.trim()).map((s) => [s.id, s.full_name!.trim()]),
    ),
  };
}

/** A Section of the school by its label ("4-A"), for a cover request; null for an id that names none of the school's. */
export async function readSectionLabel(actor: StaffActor, sectionId: string): Promise<string | null> {
  const row = readData(
    await actor.supabase
      .from("sections")
      .select("name, class_levels(name, short_name)")
      .eq("school_id", actor.schoolId)
      .eq("id", sectionId)
      .maybeSingle(),
  );
  if (!row?.class_levels) return null;
  return sectionLabel({ name: row.class_levels.name, shortName: row.class_levels.short_name }, row.name);
}

/** A teaching group's label, its own name or else its subject's: "Hindi 4-A", "Hindi". Null when it can't be read. */
export async function readGroupLabel(actor: StaffActor, groupId: string): Promise<string | null> {
  const row = readData(
    await actor.supabase.from("teaching_groups").select("name, subjects(name)").eq("school_id", actor.schoolId).eq("id", groupId).maybeSingle(),
  );
  return row?.name ?? row?.subjects?.name ?? null;
}
