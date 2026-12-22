"use server";

/**
 * Accounts' side of a family paying the school directly (docs/fees.md,
 * part 7): each family's "I've paid" confirmed, which records the payment and prints its
 * receipt as Record payment does (fees_confirm_claim(), lib/fees/receipts.ts),
 * or marked not received with a note for the family
 * (fees_claim_not_received()), when those months are owed again and no
 * receipt is ever made (checks 6 and 7).
 *
 * Each answers the address of Payments to confirm with what happened
 * (?confirmed=<number>[&shown=no], ?told) or ?error=<word> (lib/fees/words.ts),
 * which the page's SaveForm opens as a full page load (#252).
 * The ways families may pay are saved by ./fees-ways.ts.
 * The database holds every rule; the school comes from the address (#34),
 * and the person is re-read from their sign-in (staffForAction).
 */

import { revalidatePath } from "next/cache";
import { saveMark } from "@/lib/fees/plan-form";
import { hashCheckCode, makeCheckCode } from "@/lib/documents/issue-print";
import { fileServerPdf, printIssue } from "@/lib/documents/issuing";
import { readDocumentLook } from "@/lib/documents/look-read";
import { printFeeIssue, type FeePrintDeps } from "@/lib/fees/receipts";
import type { FeesClaimsError } from "@/lib/fees/words";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction, type StaffActor } from "@/lib/school/staff-actor";
import { createAdminClient } from "@/lib/supabase/admin";

const text = (form: FormData, name: string) => {
  const v = form.get(name);
  return typeof v === "string" ? v.trim() : "";
};

/** Who may not act, in the page's words. */
function refusalOf(refusal: string): "sign_in" | "try_again" | "not_yours" {
  return refusal === "sign_in" ? "sign_in" : refusal === "try_again" ? "try_again" : "not_yours";
}

function claimRefused(error: { code?: string; hint?: string | null }, what: string): FeesClaimsError {
  const byHint: Record<string, FeesClaimsError> = {
    fees_not_yours: "not_yours",
    fees_claim_standing: "standing",
    fees_pay_day: "day",
    fees_pay_too_much: "too_much",
    fees_claim_note: "note",
    documents_no_prefix: "no_prefix",
  };
  const known = error.hint ? byHint[error.hint] : undefined;
  if (known) return known;
  if (error.code === "42501") return "not_yours";
  console.error(`[fees] ${what} failed:`, error.code, error.hint ?? error);
  return "try_again";
}

/**
 * The claim, only if it is this school's: fees_confirm_claim() takes anyone
 * who keeps fees at the claim's own school, and a person who keeps fees at
 * two schools must not settle one school's claim from the other's page,
 * whose letterhead and folder the receipt would be printed with. The child
 * comes from the claim too, never from the form.
 */
async function claimHere(
  actor: StaffActor,
  id: string,
): Promise<{ ok: true; claim: string; student: string } | { ok: false; error: FeesClaimsError }> {
  if (!isUuid(id)) return { ok: false, error: "try_again" };
  const { data, error } = await actor.supabase
    .from("fee_pay_claims")
    .select("id, student_id")
    .eq("id", id.toLowerCase())
    .eq("school_id", actor.schoolId)
    .maybeSingle();
  if (error) {
    console.error("[fees] reading a claim failed:", error.code ?? error);
    return { ok: false, error: "try_again" };
  }
  return data ? { ok: true, claim: data.id, student: data.student_id } : { ok: false, error: "not_yours" };
}

/** Confirms a family's "I've paid": the payment is recorded and its receipt printed. */
export async function confirmFeeClaim(slug: string, form: FormData): Promise<string> {
  const claimsPage = `/${slug}/fees/to-confirm`;
  const outcome = await confirm(slug, form);
  revalidatePath(claimsPage);
  // The page to open next (a full page load, #252); `n` is new on every save.
  const mark = { n: saveMark() };
  if (!outcome.ok) return `${claimsPage}?${new URLSearchParams({ error: outcome.error, ...mark })}`;
  if (outcome.print === "failed") return `${claimsPage}?${new URLSearchParams({ error: "not_printed", ...mark })}`;
  return `${claimsPage}?${new URLSearchParams({ confirmed: outcome.number, ...(outcome.print === "not_shown" ? { shown: "no" } : {}), ...mark })}`;
}

async function confirm(slug: string, form: FormData) {
  const me = await staffForAction(slug);
  if (!me.ok) return { ok: false as const, error: refusalOf(me.refusal) };
  const found = await claimHere(me.actor, text(form, "claim"));
  if (!found.ok) return { ok: false as const, error: found.error };
  const { claim, student } = found;
  const on = text(form, "received_on");
  if (on && !/^\d{4}-\d{2}-\d{2}$/.test(on)) return { ok: false as const, error: "day" as FeesClaimsError };
  const code = makeCheckCode();
  const { data, error } = await me.actor.supabase.rpc("fees_confirm_claim", {
    p_claim: claim,
    p_received_on: on || null,
    p_code_hash: hashCheckCode(code),
  });
  if (error) return { ok: false as const, error: claimRefused(error, "confirming a payment") };
  const made = data?.[0];
  if (!made) return { ok: false as const, error: "try_again" as FeesClaimsError };
  const admin = createAdminClient();
  const deps: FeePrintDeps = { admin, look: (schoolId) => readDocumentLook(admin, schoolId), print: printIssue, file: fileServerPdf };
  const print = await printFeeIssue(
    deps,
    { schoolId: me.actor.schoolId, userId: me.actor.userId, studentId: student },
    { id: made.receipt_id, number: made.number, issued_on: made.issued_on, code },
  );
  return { ok: true as const, number: made.number, print };
}

/** Marks a family's "I've paid" not received, with an optional note for the family. */
export async function markFeeClaimNotReceived(slug: string, form: FormData): Promise<string> {
  const toldPage = `/${slug}/fees/to-confirm`;
  const error = await notReceived(slug, form);
  revalidatePath(toldPage);
  return `${toldPage}?${new URLSearchParams({ ...(error ? { error } : { told: "1" }), n: saveMark() })}`;
}

async function notReceived(slug: string, form: FormData): Promise<FeesClaimsError | null> {
  const me = await staffForAction(slug);
  if (!me.ok) return refusalOf(me.refusal);
  const found = await claimHere(me.actor, text(form, "claim"));
  if (!found.ok) return found.error;
  const { claim } = found;
  const note = text(form, "note");
  if (note.length > 300) return "note";
  const { error } = await me.actor.supabase.rpc("fees_claim_not_received", { p_claim: claim, p_note: note || null });
  return error ? claimRefused(error, "marking a payment not received") : null;
}
