/**
 * The reads of notices of leaving for the lists (docs/leaving-plan.md, Part
 * 1): the staff notices waiting for the admin to confirm, the ones the
 * admin's Save settled lately, which the principal is told about, and the
 * families' notices waiting for the office to record. The admin and the
 * principal read every staff notice of the school, and whoever records a
 * child leaving reads every family's (migration 20261130120000); the callers
 * ask only for those people. A family's notice is listed only while the child
 * is admitted.
 *
 * Server-only. A failed read throws (readData).
 */

import type { OpenFamilyNotice } from "@/lib/leaving/family-notice";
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

/**
 * Every family's open notice that their child is leaving, the soonest last
 * day first, with the child's name, for whoever records a child leaving
 * (child_leaving_notices_staff_read; the office's item, lib/leaving/family-notice.ts).
 */
export async function readOpenFamilyNotices(reader: Reader): Promise<OpenFamilyNotice[]> {
  const rows =
    readData(
      await reader.supabase
        .from("child_leaving_notices")
        .select("id, student_id, last_day, reason, new_school, told_by_name, told_at")
        .eq("school_id", reader.schoolId)
        .is("taken_back_at", null)
        .is("settled_at", null)
        .order("last_day", { ascending: true }),
    ) ?? [];
  if (rows.length === 0) return [];
  const ids = [...new Set(rows.map((r) => r.student_id))];
  // Only a child still admitted can have the leaving recorded: an admission
  // with no last day that was not entered in error, as
  // tell_school_child_leaving() decides (migration 20261130120000; the
  // tenant-isolation case "an admission entered in error is not Aarav
  // leaving" compares the two). An admission ended as entered in error leaves
  // the family's notice open, and the office could do nothing with it, so it
  // brings no item.
  const admitted =
    readData(
      await reader.supabase
        .from("student_admissions")
        .select("student_id")
        .eq("school_id", reader.schoolId)
        .in("student_id", ids)
        .is("left_on", null)
        .is("entered_in_error_at", null),
    ) ?? [];
  const open = new Set(admitted.map((a) => a.student_id));
  const live = rows.filter((r) => open.has(r.student_id));
  if (live.length === 0) return [];
  const children =
    readData(
      await reader.supabase
        .from("students")
        .select("id, full_name")
        .eq("school_id", reader.schoolId)
        .is("archived_at", null)
        .in("id", [...new Set(live.map((r) => r.student_id))]),
    ) ?? [];
  const names = new Map(children.map((c) => [c.id, c.full_name] as const));
  // An archived child is not on the roll either (tell_school_child_leaving() reads archived_at too).
  return live.filter((r) => names.has(r.student_id)).map((r) => ({
    id: r.id,
    studentId: r.student_id,
    childName: names.get(r.student_id) ?? "",
    lastDay: r.last_day,
    reason: r.reason,
    newSchool: r.new_school,
    toldByName: r.told_by_name,
    toldAt: r.told_at,
  }));
}
