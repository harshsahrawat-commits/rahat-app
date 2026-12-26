/**
 * The reads of notices of leaving for the lists (docs/leaving-plan.md, Part
 * 1): the staff notices waiting for the admin to confirm, the ones the
 * admin's Save settled lately, which the principal is told about, and the
 * families' notices waiting for the office to record. The admin and the
 * principal read every staff notice of the school. A family's is read by
 * whoever admits that child, and the principal reads every family's
 * (migrations 20261130120000 and 20261223105000), so a family's notice is
 * listed only for whoever admits the child, and only while the child is
 * admitted. And the day-after cards about a member of staff whose last day
 * has passed (readLeaverCards()).
 *
 * Server-only. A failed read throws (readData).
 */

import type { LeaverCardRow } from "@/lib/leaving/day-after-card";
import { onTheRollFor, type OpenFamilyNotice, type RollAdmission } from "@/lib/leaving/family-notice";
import type { OpenStaffNotice, SettledStaffNotice } from "@/lib/leaving/notice";
import type { UdiseWaiting } from "@/lib/leaving/transfer-package";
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
 * The families' open notices that their child is leaving, the soonest last
 * day first, with the child's name, for whoever records that child leaving
 * (the office's item, lib/leaving/family-notice.ts). The principal reads every
 * family's notice (child_leaving_notices_staff_read), also of children they do
 * not admit and could not record, so the children are asked of the database
 * (children_i_admit_among()).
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
  // Only a child still on the roll on the notice's last day can have the
  // leaving recorded (onTheRollFor, the rule tell_school_child_leaving()
  // applies). An admission ended as entered in error leaves the family's
  // notice open, and the office could do nothing with it, so it brings no
  // item. The rows are read whole, so the rule is decided in one place.
  const [admissions, children, admitted] = await Promise.all([
    reader.supabase.from("student_admissions").select("student_id, left_on, entered_in_error_at, admitted_on").eq("school_id", reader.schoolId).in("student_id", ids),
    reader.supabase.from("students").select("id, full_name, archived_at").eq("school_id", reader.schoolId).in("id", ids),
    reader.supabase.rpc("children_i_admit_among", { p_students: ids }),
  ]);
  const roll: RollAdmission[] = (readData(admissions) ?? []).map((a) => ({
    studentId: a.student_id,
    leftOn: a.left_on,
    enteredInErrorAt: a.entered_in_error_at,
    admittedOn: a.admitted_on,
  }));
  const kids = new Map((readData(children) ?? []).map((c) => [c.id, c] as const));
  const mine = new Set(readData(admitted) ?? []);
  const live = rows.filter((r) => {
    if (!mine.has(r.student_id)) return false;
    const kid = kids.get(r.student_id);
    return onTheRollFor(roll, kid ? { id: kid.id, archivedAt: kid.archived_at } : undefined, r.last_day);
  });
  if (live.length === 0) return [];
  const names = new Map([...kids.values()].map((c) => [c.id, c.full_name] as const));
  return live.map((r) => ({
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

/**
 * Each child whose recorded last day has come and who is not yet marked
 * "Left School with TC" in UDISE+, with the standing TC's number and date,
 * for the office's reminder (transfer_udise_waiting(), migration
 * 20261202120000; lib/leaving/transfer-package.ts, udiseItem).
 */
export async function readUdiseWaiting(reader: Reader): Promise<UdiseWaiting[]> {
  const rows = readData(await reader.supabase.rpc("transfer_udise_waiting", { p_school: reader.schoolId })) ?? [];
  return rows.map((r) => ({ studentId: r.student_id, name: r.full_name, lastDay: r.last_day, tcNumber: r.tc_number, tcIssuedOn: r.tc_issued_on }));
}

/**
 * The signed-in person's day-after cards (L14; leaver_cards(), migration
 * 20261203120000): the admin's from the day after a last day, the principal's
 * once the card has climbed; nobody else has any. Each counts what still
 * points at one leaver, never what it is.
 */
export async function readLeaverCards(reader: Reader): Promise<LeaverCardRow[]> {
  return readData(await reader.supabase.rpc("leaver_cards", { p_school: reader.schoolId })) ?? [];
}
