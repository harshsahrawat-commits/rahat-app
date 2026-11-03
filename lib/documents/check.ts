/**
 * The public check of an issued document (the documents' core, pull request
 * 10, part a; docs/documents-plan.md, decision 9's verification page): for a
 * code from the strip along the bottom of an issued document, the school, the
 * kind, the number, the date, and whether it is still valid or a correction
 * replaced it. Nothing about the child, ever.
 *
 * verify_document() hashes the code and answers only for a printed issue. It
 * is open to Rahat's server alone (the service role), as the public
 * admission page's function is, so no full-power function is open to
 * anyone on the internet.
 */

import { createAdminClient } from "@/lib/supabase/admin";
import { normalizeCheckCode } from "./issue";

export type CheckAnswer =
  | { state: "not_a_code" }
  | { state: "not_found" }
  | { state: "failed" }
  | {
      state: "valid" | "replaced";
      schoolName: string;
      kind: string;
      number: string;
      issuedOn: string;
      replacedBy: string | null;
    };

export async function checkIssuedDocument(input: unknown): Promise<CheckAnswer> {
  const code = normalizeCheckCode(input);
  if (!code) return { state: "not_a_code" };
  const { data, error } = await createAdminClient().rpc("verify_document", { p_code: code });
  if (error) {
    console.error("[check] verify_document failed:", error);
    return { state: "failed" };
  }
  const row = (Array.isArray(data) ? data[0] : data) as
    | { school_name: string; kind: string; number: string; issued_on: string; status: string; replaced_by: string | null }
    | undefined;
  if (!row) return { state: "not_found" };
  return {
    state: row.status === "replaced" ? "replaced" : "valid",
    schoolName: row.school_name,
    kind: row.kind,
    number: row.number,
    issuedOn: row.issued_on,
    replacedBy: row.replaced_by,
  };
}
