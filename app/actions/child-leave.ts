"use server";

/**
 * A child's leave on the child's page for staff (docs/children-leave.md):
 * the child's Class teacher, the office or the admin records a leave a
 * parent phoned in, gives the reason of one told on its first day without
 * it, and takes one back or says the child is back. tell_child_leave(),
 * give_child_leave_reason() and withdraw_child_leave() hold every rule, who
 * may do it included (child_leave_i_record()); the checks here come first so
 * a refusal arrives in plain words. The school comes from the address (#34),
 * and the child and the leave must be that school's.
 *
 * Each answers with the child's leaves as they now stand, so the page shows
 * the change without a refresh (Next.js can keep a page's old content after
 * a server action's refresh, #252); null when the change was saved but the
 * leaves could not be read again, and the page then reads itself again.
 */

import { revalidatePath } from "next/cache";
import { todayInIndia } from "@/lib/attendance/register";
import { CHILD_LEAVE_WORDS, checkReason, checkTelling, fieldOf, isLeaveHint, leaveRefusal, type LeaveField } from "@/lib/children-leave/leave";
import { readChildLeaves, type StaffChildLeave } from "@/lib/children-leave/read";
import { firstNameOf } from "@/lib/requests/absence";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction, type StaffActor, type StaffRefusal } from "@/lib/school/staff-actor";

const words = CHILD_LEAVE_WORDS.staff;

export type ChildLeaveResult = { ok: true; leaves: StaffChildLeave[] | null } | { ok: false; error: string; field?: LeaveField | null };

const gateWords = (refusal: StaffRefusal) => (refusal === "sign_in" ? words.signIn : refusal === "try_again" ? words.tryAgain : words.notAllowed);

type DbError = { code?: string; hint?: string | null; message?: string };

/** The database's refusal in words; anything unexpected is logged and is "try again". */
function refusal(error: DbError, child: string, what: string): { ok: false; error: string; field?: LeaveField | null } {
  if (error.hint === "child_leave_not_yours") return { ok: false, error: words.notAllowed };
  if (isLeaveHint(error.hint)) return { ok: false, error: leaveRefusal(error.hint, child), field: fieldOf(error.hint) };
  if (error.code === "42501") return { ok: false, error: words.notAllowed };
  console.error(`[child-leave] ${what} failed:`, error);
  return { ok: false, error: words.tryAgain };
}

/**
 * The child's leaves after a change. The change is saved either way, so a
 * failed read still answers ok; it answers null, never an empty list, which
 * the page would show as "No leave told".
 */
async function leavesNow(actor: StaffActor, studentId: string): Promise<StaffChildLeave[] | null> {
  const read = await readChildLeaves(actor.supabase, { schoolId: actor.schoolId, userId: actor.userId, studentId });
  if (read.error) console.error("[child-leave] saved, but couldn't read the leaves again:", read.error);
  return read.data;
}

/**
 * Records a leave a parent phoned in or sent word of; the reason may be left
 * for later only when the leave starts today. The key is the form's own, so
 * a repeated press records once.
 */
export async function recordChildLeave(
  slug: string,
  input: { studentId: string; requestKey: string; startsOn: string; endsOn: string; reason: string | null; words: string },
): Promise<ChildLeaveResult> {
  if (!isUuid(input?.studentId)) return { ok: false, error: leaveRefusal("child_leave_child", "") };
  if (!isUuid(input.requestKey)) return { ok: false, error: leaveRefusal("child_leave_key", "") };
  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gateWords(gate.refusal) };
  const { actor } = gate;
  const studentId = input.studentId.toLowerCase();
  // The child must be the school's in the address.
  const child = await actor.supabase.from("students").select("id, full_name").eq("id", studentId).eq("school_id", actor.schoolId).is("archived_at", null).maybeSingle();
  if (child.error) return refusal(child.error, "", "reading the child");
  if (!child.data) return { ok: false, error: leaveRefusal("child_leave_child", "") };
  const first = firstNameOf(child.data.full_name);

  const checked = checkTelling({ startsOn: input.startsOn, endsOn: input.endsOn, reason: input.reason, words: input.words }, todayInIndia());
  if (!checked.ok) return { ok: false, error: leaveRefusal(checked.hint, first), field: checked.field };
  const { telling } = checked;
  const { error } = await actor.supabase.rpc("tell_child_leave", {
    p_school: actor.schoolId,
    p_student: studentId,
    p_starts: telling.startsOn,
    p_ends: telling.endsOn,
    p_reason: telling.reason,
    p_note: telling.words,
    p_key: input.requestKey.toLowerCase(),
  });
  if (error) return refusal(error, first, "tell_child_leave");
  revalidatePath(`/${slug}/students/${studentId}`);
  revalidatePath(`/${slug}/your-class`);
  return { ok: true, leaves: await leavesNow(actor, studentId) };
}

/** Takes a leave back whole while it has not begun; once it has, records that the child is back from today. */
export async function takeBackChildLeave(slug: string, input: { studentId: string; leaveId: string }): Promise<ChildLeaveResult> {
  const unknown = { ok: false as const, error: leaveRefusal("child_leave_unknown", "") };
  if (!isUuid(input?.studentId) || !isUuid(input.leaveId)) return unknown;
  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gateWords(gate.refusal) };
  const { actor } = gate;
  const studentId = input.studentId.toLowerCase();
  const leaveId = input.leaveId.toLowerCase();
  // The leave must be this child's, at the school in the address: the function finds it by its id alone.
  const leave = await actor.supabase.from("student_leaves").select("id").eq("id", leaveId).eq("school_id", actor.schoolId).eq("student_id", studentId).maybeSingle();
  if (leave.error) return refusal(leave.error, "", "reading the leave");
  if (!leave.data) return unknown;
  const { error } = await actor.supabase.rpc("withdraw_child_leave", { p_leave: leaveId });
  if (error) return refusal(error, "", "withdraw_child_leave");
  revalidatePath(`/${slug}/students/${studentId}`);
  revalidatePath(`/${slug}/your-class`);
  return { ok: true, leaves: await leavesNow(actor, studentId) };
}

/**
 * Gives the reason of a leave told on its first day without one. Once only:
 * the same reason and words again change nothing, and a different one is
 * refused (give_child_leave_reason()).
 */
export async function giveChildLeaveReason(
  slug: string,
  input: { studentId: string; leaveId: string; reason: string; words: string },
): Promise<ChildLeaveResult> {
  const unknown = { ok: false as const, error: leaveRefusal("child_leave_unknown", "") };
  if (!isUuid(input?.studentId) || !isUuid(input.leaveId)) return unknown;
  const checked = checkReason({ reason: input.reason, words: input.words });
  if (!checked.ok) return { ok: false, error: leaveRefusal(checked.hint, ""), field: checked.field };
  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gateWords(gate.refusal) };
  const { actor } = gate;
  const studentId = input.studentId.toLowerCase();
  const leaveId = input.leaveId.toLowerCase();
  // The leave must be this child's, at the school in the address: the function finds it by its id alone.
  const leave = await actor.supabase
    .from("student_leaves")
    .select("id, students(full_name)")
    .eq("id", leaveId)
    .eq("school_id", actor.schoolId)
    .eq("student_id", studentId)
    .maybeSingle();
  if (leave.error) return refusal(leave.error, "", "reading the leave");
  if (!leave.data) return unknown;
  const first = firstNameOf(leave.data.students?.full_name ?? "");
  const { error } = await actor.supabase.rpc("give_child_leave_reason", { p_leave: leaveId, p_reason: checked.reason, p_note: checked.words });
  if (error) return refusal(error, first, "give_child_leave_reason");
  revalidatePath(`/${slug}/students/${studentId}`);
  revalidatePath(`/${slug}/your-class`);
  return { ok: true, leaves: await leavesNow(actor, studentId) };
}
