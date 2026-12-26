"use server";

/**
 * Accounts' side of the yearly fee certificate for income tax (docs/fees.md,
 * part 9): on Kabir's fees page Mr Arun makes the certificate for a parent at
 * the window, or for a child who left longer ago than the school's days for a
 * family (90 unless it chose another number, #1187), whose family can no
 * longer open it themselves. Which fee heads count he marks on the Fee
 * plan page (markFeesForTax() in ./fees-plan.ts); it is not here, so that page
 * carries no printer.
 *
 * It answers the address of the page with what happened, which its SaveForm
 * opens as a full page load (#252): ?tax_made=<number> (with &shown=no when
 * the family couldn't be shown it) or ?tax_error (lib/fees/words.ts,
 * FEES_TAX_ERRORS). The database holds every rule: who may make a certificate
 * and what it counts (fees_make_tax_certificate(), migration 20261222230000).
 *
 * The school comes from the address (#34), and the person is re-read from
 * their sign-in (staffForAction, supabase.auth.getUser()).
 */

import { revalidatePath } from "next/cache";
import { saveMark } from "@/lib/fees/plan-form";
import { feePrintDeps } from "@/lib/fees/print-deps";
import { taxYearFrom } from "@/lib/fees/tax";
import { makeTaxCertificate } from "@/lib/fees/tax-certificate";
import type { FeesTaxError } from "@/lib/fees/words";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction, type StaffActor } from "@/lib/school/staff-actor";

type Stopped = "sign_in" | "try_again" | "not_yours";

async function who(slug: string): Promise<{ ok: true; actor: StaffActor } | { ok: false; error: Stopped }> {
  const got = await staffForAction(slug);
  if (got.ok) return got;
  return { ok: false, error: got.refusal === "sign_in" ? "sign_in" : got.refusal === "try_again" ? "try_again" : "not_yours" };
}

/** Makes the child's certificate for one year, or shows the family the one that is still right. */
export async function makeChildTaxCertificate(slug: string, form: FormData): Promise<string> {
  const raw = form.get("student");
  const student = typeof raw === "string" && isUuid(raw) ? raw.toLowerCase() : null;
  const page = student ? `/${slug}/fees/children/${student}` : `/${slug}/fees`;
  const made = await make(slug, student, taxYearFrom(form.get("year")));
  revalidatePath(page);
  const said: Record<string, string> = "error" in made ? { tax_error: made.error } : { tax_made: made.number, ...(made.shown ? {} : { shown: "no" }) };
  return `${page}?${new URLSearchParams(said)}&n=${saveMark()}`;
}

async function make(slug: string, student: string | null, year: number | null): Promise<{ number: string; shown: boolean } | { error: FeesTaxError }> {
  const me = await who(slug);
  if (!me.ok) return { error: me.error };
  if (!student || year === null) return { error: "try_again" };
  const { supabase, schoolId, userId } = me.actor;
  const made = await makeTaxCertificate(supabase, feePrintDeps, { schoolId, userId, studentId: student, year });
  if (!made.ok) return { error: made.error };
  if (made.print === "failed") return { error: "failed" };
  return { number: made.number, shown: made.print === "printed" };
}
