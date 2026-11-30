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

type Person = { name: string; leftOn: string | null };

/** The people the notices are from, as the school knows them: their names and the last day saved now. */
async function peopleOf({ supabase, schoolId }: Reader, ids: readonly string[]): Promise<Map<string, Person>> {
  if (ids.length === 0) return new Map();
  const rows = readData(await supabase.from("staff").select("id, full_name, email, left_on").eq("school_id", schoolId).in("id", [...new Set(ids)])) ?? [];
  return new Map(rows.map((r) => [r.id, { name: r.full_name ?? r.email ?? "", leftOn: r.left_on }] as const));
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
  const people = await peopleOf(reader, rows.map((r) => r.staff_id));
  return rows.map((r) => ({ id: r.id, staffId: r.staff_id, name: people.get(r.staff_id)?.name ?? "", lastDay: r.last_day, note: r.note, givenAt: r.given_at }));
}

/**
 * The notices the admin's Save settled since `since` (an ISO time), the newest
 * first. A notice whose last day the admin has since cleared or moved is left
 * out, so the principal is never told of a day that no longer stands.
 */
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
  const people = await peopleOf(reader, settled.map((r) => r.staff_id));
  return settled.filter((r) => people.get(r.staff_id)?.leftOn === r.settled_last_day).map((r) => ({
    id: r.id,
    staffId: r.staff_id,
    name: people.get(r.staff_id)?.name ?? "",
    lastDay: r.last_day,
    note: r.note,
    givenAt: r.given_at,
    settledAt: r.settled_at,
    settledLastDay: r.settled_last_day,
  }));
}
