/**
 * Making a child's yearly fee certificate for income tax (docs/fees.md, part
 * 9), for the family's Fees page and the child's fees page Accounts opens.
 * The person's own call asks the database for it
 * (fees_make_tax_certificate()): the one that is still right comes back as it
 * is, so asking twice never makes two, or a new one is numbered with the hash
 * of a check code made here, and Rahat's server prints it, files it and shows
 * it to the family (lib/fees/receipts.ts).
 *
 * Nothing here throws. One whose printing fails stays numbered and is never
 * valid; after two minutes the database numbers another when it is asked
 * again.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { hashCheckCode, makeCheckCode } from "@/lib/documents/issue-print";
import type { Database } from "@/lib/supabase/database.types";
import { printAndShow, showToFamily, type FeePrintDeps, type FeePrintOutcome } from "./receipts";
import { taxCertificatePage, taxCertificateTitle, type TaxCertificateData } from "./tax-page";

/** Why no certificate was made, by the database's hint (fees_make_tax_certificate()); each screen has its own words. */
export type TaxRefusal = "not_yours" | "heads" | "nothing" | "making" | "no_prefix" | "try_again";

const REFUSALS: Record<string, TaxRefusal> = {
  fees_not_yours: "not_yours",
  fees_tax_heads: "heads",
  fees_tax_nothing: "nothing",
  fees_tax_making: "making",
  documents_no_prefix: "no_prefix",
};

export type TaxMade = { ok: true; id: string; number: string; print: FeePrintOutcome } | { ok: false; error: TaxRefusal };

/** `db` is the person's own client, so the database decides whether they may; `deps` are Rahat's server's own steps. */
export async function makeTaxCertificate(
  db: SupabaseClient<Database>,
  deps: () => FeePrintDeps,
  d: { schoolId: string; userId: string; studentId: string; year: number },
): Promise<TaxMade> {
  const code = makeCheckCode();
  const { data, error } = await db.rpc("fees_make_tax_certificate", {
    p_school: d.schoolId,
    p_student: d.studentId,
    p_year: d.year,
    p_code_hash: hashCheckCode(code),
  });
  if (error) {
    const known = error.hint ? REFUSALS[error.hint] : undefined;
    if (!known) console.error("[fees] making a fee certificate for income tax failed:", error.code, error.hint ?? error.message);
    return { ok: false, error: known ?? "try_again" };
  }
  const made = data?.[0];
  if (!made) return { ok: false, error: "try_again" };
  const what = "a fee certificate for income tax";
  const server = deps();
  // One already printed is shown again too: showing it may have failed when it was made.
  const print: FeePrintOutcome = !made.is_new
    ? (await showToFamily(server.admin, made.id, what))
      ? "printed"
      : "not_shown"
    : await printAndShow(server, d, { id: made.id, number: made.number, issued_on: made.issued_on, code }, what, async () => {
        const got = await server.admin.rpc("fees_tax_certificate_data", { p_issue: made.id });
        const page = got.data as unknown as TaxCertificateData | null;
        if (got.error || !page) {
          console.error(`[fees] reading what ${what} prints failed:`, got.error?.code, got.error?.message);
          return null;
        }
        return { title: taxCertificateTitle(page), body: taxCertificatePage(page) };
      });
  return { ok: true, id: made.id, number: made.number, print };
}
