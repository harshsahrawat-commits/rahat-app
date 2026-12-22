/**
 * The public check of an issued document (the documents' core, pull request
 * 10, part a; docs/documents.md, section 4, "The check page"): for a
 * code from the strip along the bottom of an issued document, the school, the
 * kind, the number, the date, and whether it is still valid or a correction
 * replaced it. Nothing about the child, ever.
 *
 * verify_document() hashes the code and answers for a printed issue, and,
 * since signing (20261111060000), for one still collecting signatures
 * ("being signed, not issued yet") or whose signing was withdrawn ("withdrawn
 * before it was issued"), neither of which is ever valid; and it lists a
 * form's signed copies, each with the day it completed and its fingerprint
 * (the signing tail's S2). A fee certificate for income tax that counted a
 * payment since returned or cancelled answers "lapsed": no longer valid
 * (docs/fees.md, part 9). The page never says why, since that is the
 * family's own matter. It is open to Rahat's server alone (the service
 * role), as the public admission page's function is, so no full-power
 * function is open to anyone on the internet.
 */

import { createAdminClient } from "@/lib/supabase/admin";
import { normalizeCheckCode } from "./issue";

/** A family's signed copy of a form: the day it completed in India, and the sha-256 of its bytes. */
export type SignedCopy = { completedOn: string; sha256: string };

/** What the page says of any document it found: the school, the kind, the number and the date. */
type About = { schoolName: string; kind: string; number: string; issuedOn: string };
/** An issued document: what replaced it, if anything, and a form's signed copies. */
type Issued = About & { replacedBy: string | null; signedCopies: SignedCopy[] };

export type CheckAnswer =
  | { state: "not_a_code" }
  | { state: "not_found" }
  | { state: "failed" }
  | ({ state: "valid" } & Issued)
  | ({ state: "replaced" } & Issued)
  // Sent for signing and not complete, or withdrawn before it completed: never issued, so never valid.
  | ({ state: "waiting" } & About)
  | ({ state: "withdrawn" } & About)
  // A fee certificate for income tax that no longer stands (docs/fees.md, part 9).
  | ({ state: "lapsed" } & About);

const SHA256 = /^[0-9a-f]{64}$/;

/** The signed copies as verify_document() lists them; anything else is left out. */
function signedCopiesOf(raw: unknown): SignedCopy[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((c) =>
    c && typeof c.completed_on === "string" && typeof c.sha256 === "string" && SHA256.test(c.sha256)
      ? [{ completedOn: c.completed_on, sha256: c.sha256 }]
      : [],
  );
}

export async function checkIssuedDocument(input: unknown): Promise<CheckAnswer> {
  const code = normalizeCheckCode(input);
  if (!code) return { state: "not_a_code" };
  const { data, error } = await createAdminClient().rpc("verify_document", { p_code: code });
  if (error) {
    console.error("[check] verify_document failed:", error);
    return { state: "failed" };
  }
  const row = (Array.isArray(data) ? data[0] : data) as
    | {
        school_name: string;
        kind: string;
        number: string;
        issued_on: string;
        status: string;
        replaced_by: string | null;
        signed_copies?: unknown;
      }
    | undefined;
  if (!row) return { state: "not_found" };
  const about = { schoolName: row.school_name, kind: row.kind, number: row.number, issuedOn: row.issued_on };
  if (row.status === "valid" || row.status === "replaced") {
    return { state: row.status, ...about, replacedBy: row.replaced_by, signedCopies: signedCopiesOf(row.signed_copies) };
  }
  if (row.status === "waiting" || row.status === "withdrawn" || row.status === "lapsed") return { state: row.status, ...about };
  // An answer this page has no words for checks as nothing, never as valid.
  return { state: "not_found" };
}
