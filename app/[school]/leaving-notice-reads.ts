/**
 * The reads of staff notices of leaving that the admin's and the principal's
 * lists share (docs/leaving-plan.md, Part 1): the open notices waiting for
 * the admin to confirm, and the notices the admin's Save settled lately,
 * which the principal is told about. The admin and the principal read every
 * notice of the school (staff_leaving_notices_read, migration
 * 20261130120000); anyone else reads only their own, so the callers ask only
 * for those two.
 *
 * Server-only. A failed read throws (readData).
 */

import type { OpenStaffNotice, SettledStaffNotice } from "@/lib/leaving/notice";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";

type Reader = Pick<StaffActor, "supabase" | "schoolId">;

/** The names of the people the notices are from, as the school knows them. */
async function namesOf({ supabase, schoolId }: Reader, ids: readonly string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const rows = readData(await supabase.from("staff").select("id, full_name, email").eq("school_id", schoolId).in("id", [...new Set(ids)])) ?? [];
  return new Map(rows.map((r) => [r.id, r.full_name ?? r.email ?? ""] as const));
}

/** Every open notice of the school, the oldest first. */
export async function readOpenStaffNotices(reader: Reader): Promise<OpenStaffNotice[]> {
  const rows =
    readData(
      await reader.supabase
        .from("staff_leaving_notices")
        .select("id, staff_id, last_day, note, given_at")
        .eq("school_id", reader.schoolId)
        .is("taken_back_at", null)
        .is("settled_at", null)
        .order("given_at", { ascending: true }),
    ) ?? [];
  const names = await namesOf(reader, rows.map((r) => r.staff_id));
  return rows.map((r) => ({ id: r.id, staffId: r.staff_id, name: names.get(r.staff_id) ?? "", lastDay: r.last_day, note: r.note, givenAt: r.given_at }));
}

/** The notices the admin's Save settled since `since` (an ISO time), the newest first. */
export async function readSettledStaffNotices(reader: Reader, since: string): Promise<SettledStaffNotice[]> {
  const rows =
    readData(
      await reader.supabase
        .from("staff_leaving_notices")
        .select("id, staff_id, last_day, note, given_at, settled_at, settled_last_day")
        .eq("school_id", reader.schoolId)
        .gte("settled_at", since)
        .order("settled_at", { ascending: false }),
    ) ?? [];
  const settled = rows.filter((r): r is typeof r & { settled_at: string; settled_last_day: string } => r.settled_at !== null && r.settled_last_day !== null);
  const names = await namesOf(reader, settled.map((r) => r.staff_id));
  return settled.map((r) => ({
    id: r.id,
    staffId: r.staff_id,
    name: names.get(r.staff_id) ?? "",
    lastDay: r.last_day,
    note: r.note,
    givenAt: r.given_at,
    settledAt: r.settled_at,
    settledLastDay: r.settled_last_day,
  }));
}
