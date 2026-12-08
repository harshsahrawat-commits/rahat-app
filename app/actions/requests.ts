"use server";

/**
 * Requests between people, by hand, for a member of staff (capability 3,
 * R3; migration 20261110150000): sending one, writing again on it, "I'll do
 * it", declining with a reason, Done, taking one back, and who in a
 * department is handling one of its requests: opening it, its head (or the
 * admin) handing it to someone else in it, and putting it back for the
 * others. Each is one database step, which holds every rule: who may write
 * to whom (the address book, request_people()), that only a side writes on
 * a request and only its recipient declines or takes it on, and that a
 * closed request stays closed. The checks here come first so a refusal
 * arrives in words beside its field (lib/requests/compose.ts).
 *
 * The school comes from the address (#34), and the person is read again
 * from their sign-in (staffForAction). A second press of Send, or a retry
 * after a dropped answer, carries the same key, and the database answers
 * the request or message the first press made instead of writing it twice.
 *
 * Sending inside the school's quiet hours still sends: the answer carries
 * the line that tells the sender when the other person is likely to see it
 * (lib/requests/quiet.ts).
 *
 * A typed first answer to a family's question is kept for the other parents
 * of the same Section or teaching group who ask the same (standing answers,
 * R13; lib/requests/standing-keep.ts).
 */

import { revalidatePath } from "next/cache";
import { todayInIndia } from "@/lib/attendance/register";
import {
  checkBody,
  checkDecline,
  checkRequest,
  isChoice,
  isId,
  refusalFor,
  REQUEST_WORDS,
  sendArgs,
  type RequestField,
  type RequestInput,
} from "@/lib/requests/compose";
import { COVER_WORDS, takesRegisterWhenAsked } from "@/lib/requests/cover";
import { quietWarning } from "@/lib/requests/quiet";
import { keepStandingAnswer } from "@/lib/requests/standing-keep";
import { staffForAction, type StaffRefusal } from "@/lib/school/staff-actor";
import { readSchoolSettings } from "@/lib/settings/read";

const words = REQUEST_WORDS.errors;

export type SendRequestResult =
  | { ok: true; id: string; recipientName: string; recipientLabel: string | null; warning: string | null }
  | { ok: false; error: string; field?: RequestField };
export type RequestResult = { ok: true } | { ok: false; error: string };
export type ClaimResult = { ok: true; claimedBy: string | null; mine: boolean } | { ok: false; error: string };

type DbError = { code?: string; hint?: string | null; message?: string };

const gateWords = (refusal: StaffRefusal) => (refusal === "sign_in" ? words.signIn : refusal === "not_staff" ? words.notStaff : words.tryAgain);

/** The database's refusal in words; one it never names is logged and becomes "try again". */
function refusal(error: DbError, where: string): { ok: false; error: string; field?: RequestField } {
  const said = refusalFor(error.hint);
  if (said) return { ok: false, ...said };
  if (error.code === "42501") return { ok: false, error: words.notStaff };
  console.error(`[requests] ${where} failed:`, error);
  return { ok: false, error: words.tryAgain };
}

const plain = (r: { ok: false; error: string }): { ok: false; error: string } => ({ ok: false, error: r.error });

/** Redraws the pages a conversation shows on: its two sides' lists and the bell. */
function redraw() {
  revalidatePath("/[school]", "layout");
}

/**
 * Sends a request as the person, to someone the address book offers them:
 * a colleague, the office, or a child's family. `drafted` says the words
 * were Rahat's, approved by the person's tap.
 */
export async function sendRequest(slug: string, requestKey: string, input: RequestInput, drafted = false): Promise<SendRequestResult> {
  const checked = checkRequest(input, "staff", todayInIndia());
  if (!checked.ok) return checked;
  if (!isId(requestKey) || typeof drafted !== "boolean") return { ok: false, error: words.tryAgain };

  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gateWords(gate.refusal) };
  const { supabase, schoolId } = gate.actor;

  // A request to take a Section's register goes to a teacher only (Harsh, 8 December 2026): the picker offers no one
  // else, and a stale page that still does is answered here, before anything is sent. The database opens the register
  // to no one else either (registers_open_on(), migration 20261208190000).
  if (checked.request.closesBy === "register" && checked.request.toStaffId) {
    const { data: to, error: toError } = await supabase
      .from("staff")
      .select("role")
      .eq("school_id", schoolId)
      .eq("id", checked.request.toStaffId)
      .maybeSingle();
    if (toError) return refusal(toError, "send_request: who takes the register");
    if (!to || !takesRegisterWhenAsked(to.role)) return { ok: false, error: COVER_WORDS.teachersOnly, field: "to" };
  }

  const { data, error } = await supabase.rpc("send_request", { ...sendArgs(schoolId, requestKey, "staff", checked.request), p_drafted: drafted });
  if (error) return refusal(error, "send_request");
  const sent = data?.[0];
  if (!sent) return { ok: false, error: words.tryAgain };
  redraw();

  // The quiet hours only change what the sender is told; a failed read of
  // them leaves the line out rather than the request unsent.
  let warning: string | null = null;
  try {
    warning = quietWarning(new Date(), (await readSchoolSettings(supabase, schoolId)).quietHours, sent.recipient_name);
  } catch (e) {
    console.error("[requests] couldn't read the quiet hours for the sender's line:", e instanceof Error ? e.message : "unknown error");
  }
  return { ok: true, id: sent.request_id, recipientName: sent.recipient_name, recipientLabel: sent.recipient_label, warning };
}

/** Writes again on an open request, from either side; `choice` is a button's code, when a button was pressed. */
export async function replyToRequest(
  slug: string,
  requestId: string,
  messageKey: string,
  body: string,
  choice: string | null = null,
  drafted = false,
): Promise<RequestResult> {
  const checked = checkBody(body);
  if (!checked.ok) return { ok: false, error: checked.error };
  if (!isId(requestId) || !isId(messageKey) || (choice !== null && !isChoice(choice)) || typeof drafted !== "boolean") {
    return { ok: false, error: words.tryAgain };
  }
  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gateWords(gate.refusal) };

  const { data: messageId, error } = await gate.actor.supabase.rpc("reply_to_request", {
    p_request_id: requestId,
    p_message_key: messageKey,
    p_body: checked.body,
    ...(choice ? { p_choice: choice } : {}),
    p_drafted: drafted,
  });
  if (error) return plain(refusal(error, "reply_to_request"));
  // Words the person typed may be kept for other parents who ask the same
  // (R13, lib/requests/standing.ts); a button or Rahat's draft never is. A
  // failure leaves it unkept: the reply has gone either way.
  if (!drafted && choice === null && typeof messageId === "string") {
    try {
      // Loaded here, not at the top: the secret key's client is server-only,
      // and the Rahat bar's changes import these actions too.
      const { createAdminClient } = await import("@/lib/supabase/admin");
      await keepStandingAnswer(gate.actor.supabase, createAdminClient(), { schoolId: gate.actor.schoolId, requestId, messageId });
    } catch (e) {
      console.error("[requests] couldn't keep the standing answer:", e instanceof Error ? e.message : "unknown error");
    }
  }
  redraw();
  return { ok: true };
}

/** One step on a request that takes nothing but its id. */
async function step(slug: string, requestId: string, fn: "accept_request" | "mark_request_done" | "withdraw_request"): Promise<RequestResult> {
  if (!isId(requestId)) return { ok: false, error: words.tryAgain };
  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gateWords(gate.refusal) };
  const { error } = await gate.actor.supabase.rpc(fn, { p_request_id: requestId });
  if (error) return plain(refusal(error, fn));
  redraw();
  return { ok: true };
}

/** "I'll do it": the recipient takes on something to do. */
export async function acceptRequest(slug: string, requestId: string): Promise<RequestResult> {
  return step(slug, requestId, "accept_request");
}

/** Done, from either side: the conversation closes. */
export async function markRequestDone(slug: string, requestId: string): Promise<RequestResult> {
  return step(slug, requestId, "mark_request_done");
}

/** The asker takes their open request back. Its words stay. */
export async function withdrawRequest(slug: string, requestId: string): Promise<RequestResult> {
  return step(slug, requestId, "withdraw_request");
}

/** The recipient declines, with one of the short reasons, and words for "Other". */
export async function declineRequest(slug: string, requestId: string, reason: string, said: string | null = null): Promise<RequestResult> {
  const checked = checkDecline(reason, said);
  if (!checked.ok) return checked;
  if (!isId(requestId)) return { ok: false, error: words.tryAgain };
  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gateWords(gate.refusal) };
  const { error } = await gate.actor.supabase.rpc("decline_request", {
    p_request_id: requestId,
    p_reason: checked.reason,
    ...(checked.words ? { p_words: checked.words } : {}),
  });
  if (error) return plain(refusal(error, "decline_request"));
  redraw();
  return { ok: true };
}

/**
 * Someone in a department opens one of its requests (the office's
 * included): if it is open, nobody is handling it and they did not ask it,
 * they are handling it now. Answers who is handling it and whether that is
 * them; anyone else is told, never locked out.
 */
export async function claimRequest(slug: string, requestId: string): Promise<ClaimResult> {
  if (!isId(requestId)) return { ok: false, error: words.tryAgain };
  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gateWords(gate.refusal) };
  const { data, error } = await gate.actor.supabase.rpc("claim_request", { p_request_id: requestId });
  if (error) return plain(refusal(error, "claim_request"));
  const held = data?.[0];
  redraw();
  return { ok: true, claimedBy: held?.claimed_by_name ?? null, mine: held?.mine ?? false };
}

/**
 * The department's head, or the admin, hands a department's open request to
 * someone else in the department today (hand_request()): it becomes theirs,
 * whoever had it, and its asker is never one it can go to.
 */
export async function handRequest(slug: string, requestId: string, toStaffId: string): Promise<RequestResult> {
  if (!isId(requestId) || !isId(toStaffId)) return { ok: false, error: words.tryAgain };
  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gateWords(gate.refusal) };
  const { error } = await gate.actor.supabase.rpc("hand_request", { p_request_id: requestId, p_to_staff_id: toStaffId });
  if (error) return plain(refusal(error, "hand_request"));
  redraw();
  return { ok: true };
}

/**
 * "Back to the others": whoever is handling a department's open request, its
 * head or the admin lets it go for anyone in the department to pick up
 * (release_request()). It does not redraw the page it was pressed on: that
 * page opens the request, and opening one nobody is handling would make the
 * person handle it again (ClaimOnOpen). The browser goes to Messages instead,
 * which reads everything afresh.
 */
export async function releaseRequest(slug: string, requestId: string): Promise<RequestResult> {
  if (!isId(requestId)) return { ok: false, error: words.tryAgain };
  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gateWords(gate.refusal) };
  const { error } = await gate.actor.supabase.rpc("release_request", { p_request_id: requestId });
  if (error) return plain(refusal(error, "release_request"));
  return { ok: true };
}
