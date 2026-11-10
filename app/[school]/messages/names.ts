/**
 * The names the Messages pages show beside a conversation (R4): the child it
 * is about (or whose family wrote or was written to), and the clerk of the
 * office who took it. A conversation keeps only ids for both, so they are
 * read here, through the person's own client: every member of staff reads
 * the school's children and staff by name (students_select_school_staff,
 * staff_member_read).
 *
 * A failed read throws (readData), as every page read does.
 *
 * Server-only.
 */

import type { RequestSummary } from "@/lib/requests/read";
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
