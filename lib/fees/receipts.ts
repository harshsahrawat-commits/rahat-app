/**
 * Printing a fee receipt or its cancellation once the database has numbered
 * it (docs/fees.md, part 4). The person's own call numbers it
 * (fees_record_payment(), fees_cancel_payment(), fees_print_again()), with
 * the hash of a check code made here; then Rahat's server reads what it
 * prints (fees_receipt_data()), prints it in the school's own look with the
 * check strip (printIssue()), files the PDF (record_server_file(),
 * finish_issue()) and shows it to the family at once (fees_issue_shown()),
 * as the transfer package's clock does (lib/leaving/transfer-clock.ts).
 *
 * Nothing here throws. A receipt whose printing fails stays numbered and
 * unprinted: the payment stands, and ten minutes on whoever keeps fees
 * prints it again under a new number (fees_print_again()); the failed number
 * is never valid, and the database refuses to file it late.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { issuedFileName, issuedPath, type PrintInput, type printIssue } from "@/lib/documents/issuing";
import type { readDocumentLook } from "@/lib/documents/look-read";
import type { Database } from "@/lib/supabase/database.types";
import { feeIssuePage, feeIssueTitle, type ReceiptData } from "./receipt-page";

type Db = SupabaseClient<Database>;

export type FeePrintDeps = {
  /** The service-role client: fees_receipt_data(), finish_issue() and fees_issue_shown() are Rahat's server's alone. */
  admin: Db;
  /** readDocumentLook(), stood in for in tests. */
  look: (schoolId: string) => ReturnType<typeof readDocumentLook>;
  /** printIssue(), stood in for in tests. */
  print: typeof printIssue;
  /** fileServerPdf(), stood in for in tests. */
  file: (d: { schoolId: string; userId: string | null; path: string; bytes: Uint8Array; name: string }) => Promise<string>;
};

/** An issue a fee function numbered, with the check code whose hash it holds. */
export type NumberedFeeIssue = { id: string; number: string; issued_on: string; code: string };

/**
 * "printed" once the PDF is filed and shown to the family; "not_shown" when
 * it is filed but showing it failed three times (the admin can still show it
 * from the child's documents); "failed" when it was never filed.
 */
export type FeePrintOutcome = "printed" | "not_shown" | "failed";

export async function printFeeIssue(
  deps: FeePrintDeps,
  d: { schoolId: string; userId: string; studentId: string },
  issue: NumberedFeeIssue,
): Promise<FeePrintOutcome> {
  try {
    const got = await deps.admin.rpc("fees_receipt_data", { p_issue: issue.id });
    const data = got.data as unknown as ReceiptData | null;
    if (got.error || !data) {
      console.error("[fees] reading what a receipt prints failed:", got.error?.code, got.error?.message);
      return "failed";
    }
    const title = feeIssueTitle(data);
    const input: PrintInput = {
      schoolId: d.schoolId,
      userId: d.userId,
      kind: "other",
      title,
      studentId: d.studentId,
      layoutId: null,
      sourceDocumentId: null,
      replaces: null,
      termId: null,
      body: feeIssuePage(data),
      look: await deps.look(d.schoolId),
    };
    const bytes = await deps.print(input, issue);
    if (!bytes) return "failed";
    const fileId = await deps.file({
      schoolId: d.schoolId,
      userId: d.userId,
      path: issuedPath(d.schoolId, issue.id),
      bytes,
      name: issuedFileName(issue.number, title),
    });
    const finished = await deps.admin.rpc("finish_issue", { p_issue: issue.id, p_file: fileId });
    if (finished.error) {
      console.error("[fees] filing a receipt failed:", finished.error.code, finished.error.hint ?? finished.error.message);
      return "failed";
    }
  } catch (error) {
    console.error("[fees] printing a receipt failed:", error);
    return "failed";
  }
  // Once filed it is no longer due for printing, so try showing it here up to three times.
  for (let attempt = 1; ; attempt++) {
    const shown = await deps.admin.rpc("fees_issue_shown", { p_issue: issue.id });
    if (!shown.error) return "printed";
    console.error("[fees] showing a receipt to the family failed:", attempt, shown.error.code, shown.error.message);
    if (attempt === 3) return "not_shown";
  }
}
