/**
 * A child's leave as the database answers it, turned into what the screens
 * read (./leave.ts): the parent's rows from parent_child_leaves(), which
 * never carry a member of staff's words, and the staff's rows from
 * student_leaves, which row-level security keeps to whoever may read the
 * child's leave (docs/children-leave.md, "Who reads what").
 *
 * Pure: no Supabase, no React.
 */

import type { Database } from "@/lib/supabase/database.types";
import { isLeaveReason, type ChildLeave, type LeaveReason, type LeaveSide } from "./leave";

type ParentRow = Database["public"]["Functions"]["parent_child_leaves"]["Returns"][number];

const side = (value: string | null): LeaveSide | null => (value === "family" || value === "school" ? value : null);

/** The reason as stored: null while it is still to come; a value no screen knows reads as "Other". */
const reasonOf = (value: string | null): LeaveReason | null => (value === null ? null : isLeaveReason(value) ? value : "other");

/** A row of parent_child_leaves(). */
export function parentLeave(row: ParentRow): ChildLeave {
  return {
    id: row.id,
    startsOn: row.starts_on,
    endsOn: row.ends_on,
    endsOnWas: row.ends_on_was,
    reason: reasonOf(row.reason),
    note: row.note,
    reasonGivenAt: row.reason_given_at,
    reasonGivenSource: side(row.reason_given_source),
    reasonGivenByName: row.reason_given_by_name,
    reasonNote: row.reason_note,
    source: side(row.source) ?? "school",
    toldByName: row.told_by_name,
    toldByMe: row.told_by_me,
    toldAt: row.told_at,
    withdrawnAt: row.withdrawn_at,
    shortenedAt: row.shortened_at,
    takenBackSource: side(row.taken_back_source),
    takenBackByName: row.taken_back_by_name,
  };
}

/** The columns a staff screen reads of student_leaves. */
export const STAFF_LEAVE_COLUMNS =
  "id, student_id, starts_on, ends_on, ends_on_was, reason, note, reason_given_at, reason_given_source, reason_given_by_user_id, reason_given_by_name, reason_note, source, told_by_user_id, told_by_name, told_at, withdrawn_at, shortened_at, taken_back_source, taken_back_by_user_id, taken_back_by_name" as const;

export type StaffLeaveRow = Pick<
  Database["public"]["Tables"]["student_leaves"]["Row"],
  | "id"
  | "student_id"
  | "starts_on"
  | "ends_on"
  | "ends_on_was"
  | "reason"
  | "note"
  | "reason_given_at"
  | "reason_given_source"
  | "reason_given_by_user_id"
  | "reason_given_by_name"
  | "reason_note"
  | "source"
  | "told_by_user_id"
  | "told_by_name"
  | "told_at"
  | "withdrawn_at"
  | "shortened_at"
  | "taken_back_source"
  | "taken_back_by_user_id"
  | "taken_back_by_name"
>;

/** A leave as a member of staff reads it: whose it is, and whether they took it back or gave its reason themselves. */
export type StaffChildLeave = ChildLeave & { studentId: string; takenBackByMe: boolean; reasonGivenByMe: boolean };

/**
 * A row of student_leaves, for the member of staff reading it. "By me" goes
 * by the sign-in, never the name: two colleagues can share a name, and a
 * member of staff who is also the child's parent tells as the family.
 */
export function staffLeave(row: StaffLeaveRow, userId: string): StaffChildLeave {
  return {
    id: row.id,
    studentId: row.student_id,
    startsOn: row.starts_on,
    endsOn: row.ends_on,
    endsOnWas: row.ends_on_was,
    reason: reasonOf(row.reason),
    note: row.note,
    reasonGivenAt: row.reason_given_at,
    reasonGivenSource: side(row.reason_given_source),
    reasonGivenByName: row.reason_given_by_name,
    reasonNote: row.reason_note,
    source: side(row.source) ?? "school",
    toldByName: row.told_by_name,
    toldByMe: row.told_by_user_id !== null && row.told_by_user_id === userId,
    toldAt: row.told_at,
    withdrawnAt: row.withdrawn_at,
    shortenedAt: row.shortened_at,
    takenBackSource: side(row.taken_back_source),
    takenBackByName: row.taken_back_by_name,
    takenBackByMe: row.taken_back_by_user_id !== null && row.taken_back_by_user_id === userId,
    reasonGivenByMe: row.reason_given_by_user_id !== null && row.reason_given_by_user_id === userId,
  };
}
