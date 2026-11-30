/**
 * The staff's reads of children's leave (docs/children-leave.md, "Who reads
 * what"): one child's leaves for the child's page, the leaves of the
 * children a Class teacher has today, for her "For your information" and
 * for "Away today" on Your Class, and the children on leave on the days of
 * a teacher's tests.
 *
 * Row-level security decides what comes back from student_leaves: the
 * child's Class teacher today, the principal, the office and the admin read
 * a leave, and anyone else reads none, so a page shows them nothing rather
 * than a refusal. The Class teacher's news asks for her own children by
 * name (children_i_class_teach()), so a principal or a clerk who reads every
 * leave is not told about every child's.
 *
 * Server-only.
 */

import type { ServerSupabase } from "@/lib/agent/tools/context";
import type { TestLeave } from "@/lib/waiting/test-leave-item";
import { STAFF_LEAVE_COLUMNS, staffLeave, type StaffChildLeave } from "./rows";

export type { StaffChildLeave };

/** How many of a child's leaves the child's page reads, the newest first. */
const CHILD_LEAVES_SHOWN = 40;

type Read<T> = { data: T; error: null } | { data: null; error: unknown };

/**
 * One child's leaves as the person may read them, the newest first; pass the
 * answer to readData() on a page. The newest 40, and with them every leave
 * still waiting for its reason however old, so "Give the reason" never drops
 * off the page behind newer leaves.
 */
export async function readChildLeaves(db: ServerSupabase, at: { schoolId: string; userId: string; studentId: string }): Promise<Read<StaffChildLeave[]>> {
  const leaves = () => db.from("student_leaves").select(STAFF_LEAVE_COLUMNS).eq("school_id", at.schoolId).eq("student_id", at.studentId);
  const [newest, waiting] = await Promise.all([
    leaves().order("starts_on", { ascending: false }).order("told_at", { ascending: false }).limit(CHILD_LEAVES_SHOWN),
    leaves().is("reason", null).is("withdrawn_at", null),
  ]);
  if (newest.error) return { data: null, error: newest.error };
  if (waiting.error) return { data: null, error: waiting.error };
  const byId = new Map([...(newest.data ?? []), ...(waiting.data ?? [])].map((row) => [row.id, row] as const));
  const rows = [...byId.values()].sort((a, b) => b.starts_on.localeCompare(a.starts_on) || b.told_at.localeCompare(a.told_at));
  return { data: rows.map((row) => staffLeave(row, at.userId)), error: null };
}

/** Whether the person may record a leave for the child and take one back: the child's Class teacher today, the office or the admin. */
export async function readMayRecordLeave(db: ServerSupabase, at: { schoolId: string; studentId: string }): Promise<Read<boolean>> {
  const { data, error } = await db.rpc("child_leave_i_record", { s: at.schoolId, p_student: at.studentId });
  if (error) return { data: null, error };
  return { data: data === true, error: null };
}

/** The Section whose register marks a child absent, and when it was marked (none for a mark Rahat wrote itself). */
export type AbsentMark = { sectionId: string; markedAt: string | null };

/**
 * Which of these children the register has marked absent on the day, each
 * with the Section whose register holds the mark, as the person may read it.
 * Asked only for children on leave that day, so a telling that came after
 * the register can offer "Change today's mark to Approved leave".
 */
export async function readAbsentOn(db: ServerSupabase, at: { schoolId: string; day: string; studentIds: readonly string[] }): Promise<Read<Map<string, AbsentMark>>> {
  if (at.studentIds.length === 0) return { data: new Map(), error: null };
  const { data, error } = await db
    .from("attendance")
    .select("student_id, section_id, marked_at")
    .eq("school_id", at.schoolId)
    .eq("day", at.day)
    .eq("status", "absent")
    .in("student_id", [...at.studentIds]);
  if (error) return { data: null, error };
  return { data: new Map((data ?? []).map((r) => [r.student_id, { sectionId: r.section_id, markedAt: r.marked_at }] as const)), error: null };
}

/** A leave of a child in the person's own class, with the child's name. */
export type ClassLeave = StaffChildLeave & { childName: string };

/**
 * The leaves of the children the person is Class teacher of today that
 * still matter: those not over on `from` (a leave that ended before it is
 * left out), and those told, taken back, cut short or given their reason
 * since `since`. Empty for anyone who is not a Class teacher today.
 */
export async function readMyClassLeaves(db: ServerSupabase, at: { schoolId: string; userId: string; from: string; since: string }): Promise<Read<ClassLeave[]>> {
  const mine = await db.rpc("children_i_class_teach");
  if (mine.error) return { data: null, error: mine.error };
  const ids = [...new Set(mine.data ?? [])];
  if (ids.length === 0) return { data: [], error: null };
  const { data, error } = await db
    .from("student_leaves")
    .select(`${STAFF_LEAVE_COLUMNS}, students(full_name)`)
    .eq("school_id", at.schoolId)
    .in("student_id", ids)
    .or(`ends_on.gte.${at.from},told_at.gte.${at.since},withdrawn_at.gte.${at.since},shortened_at.gte.${at.since},reason_given_at.gte.${at.since}`)
    .order("starts_on", { ascending: true });
  if (error) return { data: null, error };
  return { data: (data ?? []).map((row) => ({ ...staffLeave(row, at.userId), childName: row.students?.full_name ?? "" })), error: null };
}

/**
 * The children on leave on the days of the person's tests, from `from` on
 * (my_tests_children_on_leave()), with each child's name, for the test's
 * teacher's "For your information". The function reads every school the
 * person teaches at, so only this school's children are kept: a child the
 * person cannot read here is left out rather than shown nameless.
 */
export async function readMyTestsChildrenOnLeave(db: ServerSupabase, at: { schoolId: string; from: string }): Promise<Read<TestLeave[]>> {
  const rows = await db.rpc("my_tests_children_on_leave", { p_from: at.from });
  if (rows.error) return { data: null, error: rows.error };
  const list = rows.data ?? [];
  const ids = [...new Set(list.map((r) => r.student_id))];
  if (ids.length === 0) return { data: [], error: null };
  const names = await db.from("students").select("id, full_name").eq("school_id", at.schoolId).in("id", ids);
  if (names.error) return { data: null, error: names.error };
  const nameOf = new Map((names.data ?? []).map((s) => [s.id, s.full_name]));
  return {
    data: list.flatMap((r): TestLeave[] => {
      const childName = nameOf.get(r.student_id);
      if (childName === undefined) return [];
      return [
        {
          assessmentId: r.assessment_id,
          testName: r.test_name,
          conductedOn: r.conducted_on,
          leaveId: r.leave_id,
          childName,
          startsOn: r.starts_on,
          endsOn: r.ends_on,
          reason: r.reason,
          note: r.note,
          reasonNote: r.reason_note,
          toldAt: r.told_at,
          reasonGivenAt: r.reason_given_at,
        },
      ];
    }),
    error: null,
  };
}
