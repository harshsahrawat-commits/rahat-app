"use server";

/**
 * Leave (docs/leave.md, "The Leave page"): she applies for leave, takes back
 * an application nobody has decided, cancels an approved leave not yet
 * begun, and says she is back while one runs; whoever approves her leave
 * approves or declines, and records leave for someone who told them instead.
 *
 * Each action re-reads who is asking (staffForAction, which asks Supabase
 * Auth again) and writes through the person's own session to the database's
 * functions (migration 20261117060000): apply_leave(), withdraw_leave(),
 * decide_leave(), cancel_leave() and leave_back_today(), and
 * change_leave_last_day() (migration 20261122020000). Those functions hold
 * every rule that may never be broken (who approves whose leave, the dates,
 * no day counted twice) and check them again inside the save, so the page
 * only ever proposes. She applies for herself by her own staff row, never
 * one the page sent. Their refusals are put into words in
 * app/[school]/leave/refusals.ts. The leave rows keep their own history (who
 * applied, decided and ended it, and when), so nothing is written to the
 * events ledger.
 *
 * Same-day emergency leave (docs/leave.md; migration 20261121090000): her
 * own leave from today is never applied for, but sent with its reason as an
 * absence (app/actions/cover.ts), and whoever approves her leave decides
 * once whether it stays paid leave or becomes leave without pay
 * (decide_emergency_pay(), which keeps who decided and when); the admin may
 * correct that answer (correct_emergency_pay(), migration 20261209150000,
 * which writes each correction to the events ledger).
 *
 * A training she chose herself (audit F-178; migration 20261209160000): she
 * applies with a paid kind of leave and marks it a training (apply_leave()'s
 * p_reason), and whoever approves her leave approves it as paid leave, as
 * she applied, or as unpaid leave (decide_leave()'s p_unpaid), which makes
 * it Leave without pay.
 */

import { revalidatePath } from "next/cache";
import { LEAVE_COPY } from "@/app/[school]/leave/copy";
import { emergencyRefusalWords, leaveRefusalWords, type LeaveStep } from "@/app/[school]/leave/refusals";
import { todayInIndia } from "@/lib/attendance/register";
import { staffForAction, type StaffActor } from "@/lib/school/staff-actor";
import { isUuid } from "@/lib/school/sessions";
import { FIELD_LIMITS } from "@/lib/text-input";
import { isIsoDay as isDay } from "@/lib/timetable/cover-day";

const E = LEAVE_COPY.errors;

/**
 * `approved` is left out when an application was saved but where it stands
 * could not be read back. `leaveId` is the leave applied for or recorded,
 * for the Rahat bar's Undo (lib/agent/changes/leave-run.ts).
 */
export type LeaveResult = { ok: true; approved?: boolean; leaveId?: string } | { ok: false; error: string };

async function gate(slug: string): Promise<{ ok: true; actor: StaffActor } | { ok: false; error: string }> {
  const result = await staffForAction(slug);
  if (result.ok) return result;
  return { ok: false, error: result.refusal === "sign_in" ? E.signIn : result.refusal === "not_staff" ? E.notStaff : E.tryAgain };
}

/** The Leave page, the home page, the bell, the Cover page and My calendar read these rows. */
function refresh(): void {
  revalidatePath("/[school]", "layout");
}

function refused(error: { code?: string; hint?: string; message?: string }, step: LeaveStep, what: string): LeaveResult {
  const words = leaveRefusalWords(error, E, step);
  if (words === E.tryAgain) console.error(`[leave] ${what} failed:`, error);
  return { ok: false, error: words };
}

export type LeaveInput = {
  /** Null to apply for herself; otherwise the person an approver records leave for. */
  staffId: string | null;
  typeId: string;
  startsOn: string;
  endsOn: string;
  /** The first or the second half of one day, or null for whole days. */
  half: "first" | "second" | null;
  note: string | null;
  /** The form's own id for this press, so a second press saves nothing new. */
  key: string;
  /** A training or workshop she chose herself: her approver decides whether it is paid. Hers only, never recorded. */
  training?: boolean;
};

/** "Apply", or "Record leave" by whoever approves the person's leave. */
export async function applyLeave(slug: string, input: LeaveInput): Promise<LeaveResult> {
  const step: LeaveStep = input.staffId === null ? "apply" : "record";
  if (input.staffId !== null && !isUuid(input.staffId)) return { ok: false, error: E.pickPerson };
  if (!isUuid(input.typeId)) return { ok: false, error: E.pickType };
  if (!isDay(input.startsOn) || !isDay(input.endsOn) || input.endsOn < input.startsOn) return { ok: false, error: E.pickDays };
  if (input.half !== null && (!(input.half === "first" || input.half === "second") || input.startsOn !== input.endsOn)) {
    return { ok: false, error: E.half };
  }
  const note = input.note?.trim() || null;
  if (note !== null && note.length > FIELD_LIMITS.leaveNote) return { ok: false, error: E.note };
  if (!isUuid(input.key)) return { ok: false, error: E.stale };
  if (input.training && step !== "apply") return { ok: false, error: E.training };

  // Her own leave from today is an emergency, sent with its reason as an absence
  // (docs/leave.md, "Same-day emergency leave"): never an application.
  if (step === "apply" && input.startsOn === todayInIndia()) return { ok: false, error: E.todayIsEmergency };

  const g = await gate(slug);
  if (!g.ok) return g;
  const { supabase, schoolId, staffId } = g.actor;
  const { data, error } = await supabase.rpc("apply_leave", {
    p_school: schoolId,
    p_staff: input.staffId ?? staffId,
    p_type: input.typeId,
    p_starts: input.startsOn,
    p_ends: input.endsOn,
    p_half: input.half,
    p_note: note,
    p_key: input.key,
    ...(input.training ? { p_reason: "training" } : {}),
  });
  if (error) return refused(error, step, "apply_leave");
  refresh();
  // The principal's own, with nobody to approve it, is approved as she applies.
  if (step === "apply" && typeof data === "string") {
    const { data: row, error: readError } = await supabase
      .from("staff_leaves")
      .select("state")
      .eq("id", data)
      .eq("staff_id", staffId)
      .maybeSingle();
    // Saved, but where it stands could not be read back: neither "sent" nor "approved" is promised.
    if (readError || !row) return { ok: true, leaveId: data };
    return { ok: true, approved: row.state === "approved", leaveId: data };
  }
  return { ok: true, approved: step === "record", ...(typeof data === "string" ? { leaveId: data } : {}) };
}

/** "Take back": her application, before anyone decides. */
export async function withdrawLeave(slug: string, leaveId: string): Promise<LeaveResult> {
  if (!isUuid(leaveId)) return { ok: false, error: E.stale };
  const g = await gate(slug);
  if (!g.ok) return g;
  const { error } = await g.actor.supabase.rpc("withdraw_leave", { p_leave: leaveId });
  if (error) return refused(error, "withdraw", "withdraw_leave");
  refresh();
  return { ok: true };
}

/**
 * "Approve", or "Decline" with an optional reason she reads. For a training
 * she chose, "Paid leave" approves it as she applied and "Unpaid leave"
 * (`unpaid`) approves it as Leave without pay.
 */
export async function decideLeave(slug: string, leaveId: string, approve: boolean, reason: string | null, unpaid = false): Promise<LeaveResult> {
  if (!isUuid(leaveId)) return { ok: false, error: E.stale };
  if (unpaid && !approve) return { ok: false, error: E.trainingDecide };
  const why = approve ? null : reason?.trim() || null;
  if (why !== null && why.length > FIELD_LIMITS.leaveDeclineReason) return { ok: false, error: E.reason };
  const g = await gate(slug);
  if (!g.ok) return g;
  const { error } = await g.actor.supabase.rpc("decide_leave", {
    p_leave: leaveId,
    p_approve: approve,
    p_reason: why,
    ...(unpaid ? { p_unpaid: true } : {}),
  });
  if (error) return refused(error, "decide", "decide_leave");
  refresh();
  return { ok: true };
}

/** "Cancel": an approved leave not yet begun, by her or whoever approves her leave. */
export async function cancelLeave(slug: string, leaveId: string): Promise<LeaveResult> {
  if (!isUuid(leaveId)) return { ok: false, error: E.stale };
  const g = await gate(slug);
  if (!g.ok) return g;
  const { error } = await g.actor.supabase.rpc("cancel_leave", { p_leave: leaveId });
  if (error) return refused(error, "cancel", "cancel_leave");
  refresh();
  return { ok: true };
}

/** "Back today": a leave running ends, and the days from her return no longer count. */
export async function leaveBackToday(slug: string, leaveId: string): Promise<LeaveResult> {
  if (!isUuid(leaveId)) return { ok: false, error: E.stale };
  const g = await gate(slug);
  if (!g.ok) return g;
  const { error } = await g.actor.supabase.rpc("leave_back_today", { p_leave: leaveId });
  if (error) return refused(error, "back", "leave_back_today");
  refresh();
  return { ok: true };
}

/**
 * "Shorten leave": an approved leave ends on an earlier day, said ahead of time by her or whoever approves her
 * leave (change_leave_last_day(), migration 20261122020000). That one change shortens the leave and its absence,
 * calls off the substitutions after it and gives back what Apply handed over; everyone concerned reads it in
 * "For your information".
 */
export async function changeLeaveLastDay(slug: string, leaveId: string, lastOn: string): Promise<LeaveResult> {
  if (!isUuid(leaveId)) return { ok: false, error: E.stale };
  if (!isDay(lastOn)) return { ok: false, error: E.lastDayWhich };
  const g = await gate(slug);
  if (!g.ok) return g;
  const { error } = await g.actor.supabase.rpc("change_leave_last_day", { p_leave: leaveId, p_last_on: lastOn });
  if (error) return refused(error, "lastDay", "change_leave_last_day");
  refresh();
  return { ok: true };
}

/** "Paid leave" or "Unpaid leave" for an emergency of today, by whoever approves her leave, once. */
export async function decideEmergencyPay(slug: string, absenceId: string, paid: boolean): Promise<LeaveResult> {
  if (!isUuid(absenceId) || typeof paid !== "boolean") return { ok: false, error: E.stale };
  const g = await gate(slug);
  if (!g.ok) return g;
  const { error } = await g.actor.supabase.rpc("decide_emergency_pay", { p_absence: absenceId, p_paid: paid });
  if (error) {
    const words = emergencyRefusalWords(error, E);
    if (words === E.tryAgain) console.error("[leave] decide_emergency_pay failed:", error);
    return { ok: false, error: words };
  }
  refresh();
  return { ok: true };
}

/**
 * "Correct" by the school's admin: makes an emergency's decided answer paid
 * leave or unpaid leave, in either direction and at any time (audit F-058;
 * the owner, 8 December 2026). correct_emergency_pay() (migration
 * 20261209150000) checks that the caller is the admin, moves the leave days,
 * and writes the correction to the events ledger.
 */
export async function correctEmergencyPay(slug: string, absenceId: string, paid: boolean): Promise<LeaveResult> {
  if (!isUuid(absenceId) || typeof paid !== "boolean") return { ok: false, error: E.stale };
  const g = await gate(slug);
  if (!g.ok) return g;
  const { error } = await g.actor.supabase.rpc("correct_emergency_pay", { p_absence: absenceId, p_paid: paid });
  if (error) {
    const words = emergencyRefusalWords(error, E);
    if (words === E.tryAgain) console.error("[leave] correct_emergency_pay failed:", error);
    return { ok: false, error: words };
  }
  refresh();
  return { ok: true };
}
