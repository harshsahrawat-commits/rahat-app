"use server";

/**
 * The family warned about a child's attendance rule (the owner's answer 2a of
 * 22 November 2026; docs/attendance-rules.md): the Class teacher, the
 * principal or the admin sends the letter Rahat drafted, edited as they like,
 * to the child's family through Messages, and Rahat keeps it as the school's
 * record of the warning; or records in a few words how the family was told
 * another way.
 *
 * The letter is an ordinary message to the family about the child
 * (send_request()), so the family reads and answers it as any other, and
 * record_attendance_warning() then keeps the warning against that message,
 * counting the child's days from the register itself. Both steps take the
 * press's own key, so a second press after a dropped answer sends once and
 * records once. The person is read again from their sign-in, and the database
 * decides again who may write to the family and who may record a warning.
 */

import { revalidatePath } from "next/cache";
import { todayInIndia } from "@/lib/attendance/register";
import { checkRequest, isId, refusalFor, REQUEST_WORDS, sendArgs, type RequestField } from "@/lib/requests/compose";
import { TOLD_WORDS_MOST } from "@/lib/attendance-rules/staff";
import { staffForAction } from "@/lib/school/staff-actor";

export type WarningResult =
  | { ok: true; requestId: string | null }
  /** `requestId` when the letter reached the family but the warning was not kept, so the form can open the conversation. */
  | { ok: false; error: string; field?: RequestField | "words"; requestId?: string };

const words = REQUEST_WORDS.errors;
const WARNING_WORDS = {
  notAllowed: "Only the child's Class teacher, the principal or the admin keeps a warning.",
  gone: "This rule or the child's place changed since the page opened. Reload the page and look again.",
  band: "There is nothing to warn about: the child meets the rule.",
  how: "Write how the family was told, in a few words.",
  tooLong: `Keep it to ${TOLD_WORDS_MOST} letters or fewer.`,
  sentNotKept: "The letter went to the family, but Rahat couldn't keep it as the warning. Press Send again: it won't send twice.",
  sentNotKeptBecause: (why: string) => `The letter went to the family, but Rahat couldn't keep it as the warning. ${why}`,
  noFamily:
    "Nobody in the child's family signs in to Rahat yet, so the letter can't reach them here. Tell the family another way (by phone, in person or with the letter on paper) and keep it below as the warning.",
};

type DbError = { code?: string; hint?: string | null; message?: string };

function warningRefusal(error: DbError, where: string): { ok: false; error: string } {
  switch (error.hint) {
    case "attendance_warning_not_allowed":
      return { ok: false, error: WARNING_WORDS.notAllowed };
    case "attendance_rule_unknown":
    case "attendance_warning_child":
    case "attendance_warning_request":
      return { ok: false, error: WARNING_WORDS.gone };
    case "attendance_warning_band":
      return { ok: false, error: WARNING_WORDS.band };
    default:
      console.error(`[attendance-warning] ${where} failed:`, error);
      return { ok: false, error: words.tryAgain };
  }
}

const isBand = (band: unknown): band is "close" | "below" => band === "close" || band === "below";

/**
 * A refusal as the letter's form shows it: on the subject or the letter when it
 * names one of them, and otherwise under the form, since the letter has no
 * "To" to point at (the family is the child's).
 */
function onLetter(said: { error: string; field?: RequestField }): { ok: false; error: string; field?: RequestField } {
  return said.field === "title" || said.field === "body" ? { ok: false, error: said.error, field: said.field } : { ok: false, error: said.error };
}

/** Sends the letter to the child's family and keeps it as the warning. */
export async function sendAttendanceLetter(
  slug: string,
  input: { requestKey: string; ruleId: string; studentId: string; band: "close" | "below"; title: string; body: string; drafted: boolean },
): Promise<WarningResult> {
  if (!input || !isId(input.requestKey) || !isId(input.ruleId) || !isId(input.studentId) || !isBand(input.band) || typeof input.drafted !== "boolean") {
    return { ok: false, error: words.tryAgain };
  }
  const checked = checkRequest(
    { kind: "question", toKind: "family", toStaffId: null, title: input.title, body: input.body, aboutStudentId: input.studentId },
    "staff",
    todayInIndia(),
  );
  if (!checked.ok) return onLetter(checked);

  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gate.refusal === "sign_in" ? words.signIn : gate.refusal === "not_staff" ? words.notStaff : words.tryAgain };
  const { supabase, schoolId } = gate.actor;

  const sent = await supabase.rpc("send_request", { ...sendArgs(schoolId, input.requestKey, "staff", checked.request), p_drafted: input.drafted });
  if (sent.error) {
    // A family with nobody signed in to Rahat cannot get the letter here: they are told another way.
    if (sent.error.hint === "request_nobody") return { ok: false, error: WARNING_WORDS.noFamily };
    const said = refusalFor(sent.error.hint);
    if (said) return onLetter(said);
    console.error("[attendance-warning] send_request failed:", sent.error);
    return { ok: false, error: words.tryAgain };
  }
  const requestId = sent.data?.[0]?.request_id;
  if (!requestId) return { ok: false, error: words.tryAgain };

  const kept = await supabase.rpc("record_attendance_warning", {
    p_rule: input.ruleId,
    p_student: input.studentId,
    p_band: input.band,
    p_request: requestId,
    p_told_another_way: null,
  });
  revalidatePath("/[school]", "layout");
  if (kept.error) {
    // The letter is with the family whatever stopped the warning: say so, and give the conversation.
    const refused = warningRefusal(kept.error, "record_attendance_warning");
    const error = refused.error === words.tryAgain ? WARNING_WORDS.sentNotKept : WARNING_WORDS.sentNotKeptBecause(refused.error);
    return { ok: false, error, requestId };
  }
  return { ok: true, requestId };
}

/** Keeps a warning given another way: a phone call, a meeting, a letter by post, in the person's words. */
/** How long after a warning is kept a second press in the same words is taken as the same press. */
const SAME_PRESS_MS = 10 * 60_000;

export async function recordToldAnotherWay(
  slug: string,
  input: { ruleId: string; studentId: string; band: "close" | "below"; words: string },
): Promise<WarningResult> {
  if (!input || !isId(input.ruleId) || !isId(input.studentId) || !isBand(input.band) || typeof input.words !== "string") {
    return { ok: false, error: words.tryAgain };
  }
  const said = input.words.trim();
  if (!said) return { ok: false, error: WARNING_WORDS.how, field: "words" };
  if (said.length > TOLD_WORDS_MOST) return { ok: false, error: WARNING_WORDS.tooLong, field: "words" };

  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gate.refusal === "sign_in" ? words.signIn : gate.refusal === "not_staff" ? words.notStaff : words.tryAgain };
  const { supabase, schoolId, userId } = gate.actor;
  // A warning is kept for good, and record_attendance_warning() knows a repeat only by its message. So
  // a second press after a lost answer ("Try again") must not keep the same words twice: the same
  // person's warning for this rule and child, at this band, in these words, kept in the last few
  // minutes, is the one already kept. A warning in the same words weeks later is a new one.
  const already = await supabase
    .from("attendance_warnings")
    .select("id")
    .eq("school_id", schoolId)
    .eq("rule_id", input.ruleId)
    .eq("student_id", input.studentId)
    .eq("band", input.band)
    .eq("sent_by_user_id", userId)
    .eq("told_another_way", said)
    .gte("sent_at", new Date(Date.now() - SAME_PRESS_MS).toISOString())
    .limit(1);
  if (already.error) {
    console.error("[attendance-warning] reading the warnings kept failed:", already.error);
    return { ok: false, error: words.tryAgain };
  }
  if ((already.data ?? []).length > 0) {
    revalidatePath("/[school]", "layout");
    return { ok: true, requestId: null };
  }
  const kept = await supabase.rpc("record_attendance_warning", {
    p_rule: input.ruleId,
    p_student: input.studentId,
    p_band: input.band,
    p_request: null,
    p_told_another_way: said,
  });
  if (kept.error) return warningRefusal(kept.error, "record_attendance_warning");
  revalidatePath("/[school]", "layout");
  return { ok: true, requestId: null };
}
