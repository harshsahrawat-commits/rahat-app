"use server";

/**
 * Online payments (docs/fees.md, part 7): the admin alone sets whether
 * families may pay the school directly from Rahat, by UPI (the UPI ID, name
 * and any merchant code from the school's own QR) or by bank transfer (the
 * account), through fees_set_pay_ways(), which holds every rule, refuses
 * anyone else (Harsh, 22 December 2026) and keeps each change. It
 * answers the form with the refusal in words (lib/fees/words.ts,
 * FEES_WAYS_ERRORS) or that it saved. The school comes from the address
 * (#34), and the person is re-read from their sign-in (staffForAction).
 */

import { revalidatePath } from "next/cache";
import { FEES_WAYS_ERRORS, type FeesWaysError } from "@/lib/fees/words";
import { staffForAction } from "@/lib/school/staff-actor";

const text = (form: FormData, name: string) => {
  const v = form.get(name);
  return typeof v === "string" ? v.trim() : "";
};

/** What Save answers the form: the refusal in words, or that it saved. */
export type PayWaysAnswer = { error: string | null; saved: boolean };

/**
 * Sets which ways families may pay, and the school's UPI and bank details.
 * It answers the form rather than reloading the page, so a refused field
 * leaves everything the admin typed or read from the QR where it was.
 */
export async function saveFeePayWays(slug: string, _before: PayWaysAnswer, form: FormData): Promise<PayWaysAnswer> {
  const error = await saveWays(slug, form);
  if (!error) revalidatePath(`/${slug}/fees/ways`);
  return { error: error ? FEES_WAYS_ERRORS[error] : null, saved: !error };
}

async function saveWays(slug: string, form: FormData): Promise<FeesWaysError | null> {
  const me = await staffForAction(slug);
  if (!me.ok) return me.refusal === "sign_in" ? "sign_in" : me.refusal === "try_again" ? "try_again" : "not_yours";
  const { error } = await me.actor.supabase.rpc("fees_set_pay_ways", {
    p_school: me.actor.schoolId,
    p_upi_on: form.get("upi_on") === "on",
    p_upi_id: text(form, "upi_id"),
    p_upi_name: text(form, "upi_name"),
    p_upi_merchant_code: text(form, "upi_merchant_code"),
    p_bank_on: form.get("bank_on") === "on",
    p_bank_holder: text(form, "bank_holder"),
    p_bank_account: text(form, "bank_account"),
    p_bank_ifsc: text(form, "bank_ifsc"),
    p_bank_name: text(form, "bank_name"),
  });
  if (!error) return null;
  const byHint: Record<string, FeesWaysError> = {
    fees_not_yours: "not_yours",
    fees_upi_id: "upi_id",
    fees_upi_name: "upi_name",
    fees_upi_code: "upi_code",
    fees_bank_holder: "bank_holder",
    fees_bank_account: "bank_account",
    fees_bank_ifsc: "bank_ifsc",
    fees_bank_name: "bank_name",
  };
  const known = error.hint ? byHint[error.hint] : undefined;
  if (known) return known;
  if (error.code === "42501") return "not_yours";
  console.error("[fees] saving the ways to pay failed:", error.code, error.hint ?? error);
  return "try_again";
}

