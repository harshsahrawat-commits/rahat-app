"use server";

/**
 * The office closes a family's request for a certificate it does not issue
 * in Rahat (the office plan's A3; docs/documents.md, "A certificate a family
 * asks for"): given on paper, or declined with the reason the family reads.
 * One issued in Rahat closes by itself, and making it is
 * makeRequestedCertificate() (./documents.ts).
 *
 * answer_certificate_request() decides who may and which requests are still
 * open (migration 20261223100000); the checks here come first only so a
 * refusal arrives in plain words. The school comes from the address (#34).
 */

import { revalidatePath } from "next/cache";
import { CERTIFICATE_REQUEST_WORDS, DECLINE_REASON_MAX } from "@/lib/documents/certificate-requests";
import { readCertificateRequests } from "@/lib/documents/certificate-request-reads";
import { charLength } from "@/lib/leaving/family-notice";
import { can } from "@/lib/permissions/check";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction } from "@/lib/school/staff-actor";

const words = CERTIFICATE_REQUEST_WORDS.errors;

export async function answerCertificateRequest(
  slug: string,
  input: { requestId: string; outcome: "given" | "declined"; reply?: string | null },
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isUuid(input?.requestId)) return { ok: false, error: words.certificate_closed };
  if (input.outcome !== "given" && input.outcome !== "declined") return { ok: false, error: words.tryAgain };
  const reply = input.outcome === "declined" ? String(input.reply ?? "").trim() : null;
  if (reply !== null && (reply === "" || charLength(reply) > DECLINE_REASON_MAX)) return { ok: false, error: words.certificate_reply };
  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gate.refusal === "sign_in" ? words.signIn : gate.refusal === "try_again" ? words.tryAgain : words.certificate_not_office };
  if (!can(gate.actor, "pupils.admit")) return { ok: false, error: words.certificate_not_office };
  const {
    data: { user },
  } = await gate.actor.supabase.auth.getUser();
  if (!user) return { ok: false, error: words.signIn };

  // The request must be one of the open ones of the school in the address.
  const requestId = input.requestId.toLowerCase();
  let studentId: string | undefined;
  try {
    studentId = (await readCertificateRequests(gate.actor)).find((r) => r.id === requestId)?.studentId;
  } catch (error) {
    console.error("[certificate requests] reading the open requests failed:", error);
    return { ok: false, error: words.tryAgain };
  }
  if (!studentId) return { ok: false, error: words.certificate_closed };

  const { error } = await gate.actor.supabase.rpc("answer_certificate_request", { p_request: requestId, p_outcome: input.outcome, p_reply: reply });
  if (error) {
    const hint = error.hint as keyof typeof words | null | undefined;
    if (hint && hint in words) return { ok: false, error: words[hint] };
    console.error("[certificate requests] answer_certificate_request failed:", error);
    return { ok: false, error: words.tryAgain };
  }
  revalidatePath(`/${slug}/students/${studentId}`);
  revalidatePath(`/${slug}`, "layout");
  return { ok: true };
}
