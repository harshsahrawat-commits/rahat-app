/**
 * A child's issued documents, as the staff side's child page lists them
 * (the documents' core, pull request 10, part c): every printed issue filed
 * on the child, the newest first, each replaced copy right below the
 * correction that replaced it (./corrections.ts), with who issued it,
 * whether the family sees it, and the numbers of the copy it corrects and
 * of the correction that replaced it. A fee certificate for income tax that
 * counted a payment since returned or cancelled says it no longer stands, as
 * the family's list and the check page do.
 *
 * Every read is the signed-in person's own, so row-level security decides
 * which come back (issued_document_readable(): staff who may see the
 * child's details, the issuer, the admin). A failed read throws (readData),
 * so the page shows "couldn't load" rather than a child with nothing issued.
 * An issue still being printed, or whose printing failed, is not listed: it
 * was never issued.
 *
 * Beside them, the forms the child's family signed (the signing tail's S4c;
 * decision 9): each finished signed copy the person may read
 * (child_signed_copies(), migration 20261111060000, which asks
 * signed_copy_readable() of each), with the family's answers, to download
 * from /api/signed/<copy>/pdf, and each slip the family signed in ink that
 * the school recorded (child_forms_signed_on_paper(), a80, migration
 * 20261223060000), the newest for each notice, its photo from
 * /api/paper/<record>.
 *
 * And the files the child's family uploaded in answer to notices (S6), "from
 * the family", each family's newest upload to each notice
 * (./signing/family-file-reads.ts), to download from
 * /api/notices/<notice>/files/<row>.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { readData } from "@/lib/supabase/read-guard";
import { toSignedCopies, type SignedCopyRow } from "@/lib/parent/documents";
import { paperFormsOf, toPaperForms, withPaperForms } from "@/lib/documents/signing/paper-forms";
import { correctionsTogether } from "./corrections";
import { readChildFamilyFiles, type ChildFamilyFile } from "./signing/family-file-reads";
import { namesFor } from "./reads";

type Db = SupabaseClient<Database>;

export type ChildDocument = {
  id: string;
  kind: string;
  number: string;
  title: string;
  issuedOn: string;
  /** "you" for the person reading, else their colleague's name; null when that account is gone. */
  issuedByName: string | null;
  shownToFamily: boolean;
  /** The Workspace document it was issued from. */
  sourceDocumentId: string | null;
  /** The number of the earlier copy it corrects, or null. */
  replaces: string | null;
  /** The number of the printed correction that replaced it, or null. */
  replacedBy: string | null;
  /** False only for a fee certificate for income tax that counted a payment since returned or cancelled (docs/fees.md, part 9). */
  stands: boolean;
};

export type ChildDocuments = {
  documents: ChildDocument[];
  /** Whether the person may issue some kind of document for this child. */
  mayIssue: boolean;
  /**
   * The kinds the person may issue for this child (each kind has its own tick,
   * migration 20261221230000): a copy of one of these may be corrected or shown
   * to the family, and a certificate made.
   */
  kinds: string[];
  /** The family's finished signed copies and slips signed on paper the person may read, newest first. */
  signed: SignedCopyRow[];
  /** The files the family uploaded in answer to notices, newest first. */
  family: ChildFamilyFile[];
};

/** One child's issued documents, as the person may read them. */
export async function readChildDocuments(
  db: Db,
  r: { schoolId: string; studentId: string; userId: string },
): Promise<ChildDocuments> {
  const [issued, may, kindsMay, reportCardsMay, signedCopies, family, papers] = await Promise.all([
    db
      .from("issued_documents")
      .select("id, kind, number, title, issued_on, issued_by, family_visible_from, source_document_id, replaces_id")
      .eq("school_id", r.schoolId)
      .eq("student_id", r.studentId)
      .not("pdf_file_id", "is", null)
      .order("issued_at", { ascending: false })
      .order("number", { ascending: false }),
    db.rpc("documents_may_issue", { s: r.schoolId, p_student: r.studentId }),
    db.rpc("documents_kinds_i_issue", { s: r.schoolId, p_student: r.studentId }),
    // Report cards have their own tick too; the Issue panel never offers them, so the list above leaves them out.
    db.rpc("documents_may_issue_kind", { s: r.schoolId, p_student: r.studentId, p_kind: "report_card", p_about_staff: false }),
    db.rpc("child_signed_copies", { p_student: r.studentId }),
    readChildFamilyFiles(db, r.studentId),
    db.rpc("child_forms_signed_on_paper", { p_student: r.studentId }),
  ]);
  const rows = readData(issued) ?? [];
  const mayIssue = readData(may) === true;
  const kinds = [...(readData(reportCardsMay) === true ? ["report_card"] : []), ...((readData(kindsMay) as string[] | null) ?? [])];
  const paperRows = readData(papers) ?? [];
  const signed = withPaperForms(toSignedCopies(readData(signedCopies) ?? []), await recordAgain(db, r.studentId, paperRows, toPaperForms(paperRows)));
  if (rows.length === 0) return { documents: [], mayIssue, kinds, signed, family };

  const names = await namesFor(db, r.schoolId, rows.map((x) => x.issued_by));
  // A returned cheque ends the certificate that counted it, which the row
  // itself cannot say (child_certificates_lapsed(), 20261222230000).
  const lapsed = new Set(
    rows.some((x) => x.kind === "fee_tax_certificate") ? (readData(await db.rpc("child_certificates_lapsed", { p_student: r.studentId })) ?? []) : [],
  );
  const numberOf = new Map(rows.map((x) => [x.id, x.number]));
  // Each listed copy's correction: the printed issue naming it (one at most).
  const correctionOf = new Map(rows.filter((x) => x.replaces_id !== null).map((x) => [x.replaces_id as string, x.number]));
  return {
    mayIssue,
    kinds,
    signed,
    family,
    documents: correctionsTogether(
      rows.map((x) => ({
        id: x.id,
        kind: x.kind,
        number: x.number,
        title: x.title,
        issuedOn: x.issued_on,
        issuedByName: x.issued_by === null ? null : x.issued_by === r.userId ? "you" : (names.get(x.issued_by) ?? null),
        shownToFamily: x.family_visible_from !== null,
        sourceDocumentId: x.source_document_id,
        replaces: x.replaces_id ? (numberOf.get(x.replaces_id) ?? null) : null,
        replacedBy: correctionOf.get(x.id) ?? null,
        stands: !lapsed.has(x.id),
      })),
    ),
  };
}

/**
 * The child's slips that stand, each marked with its notice where this person
 * may record the family's slip again because the notice still takes one
 * (paper_form_families()'s record_again, #1779), so a slip saved with the
 * wrong answer is corrected from the child's page, as by a Class teacher who
 * did not send the notice. Asked only when a slip stands.
 */
async function recordAgain(
  db: Db,
  studentId: string,
  rows: readonly { paper_id: string; notice_id: string; replaced: boolean }[],
  slips: SignedCopyRow[],
): Promise<SignedCopyRow[]> {
  const standing = rows.filter((x) => !x.replaced);
  if (standing.length === 0) return slips;
  const { again } = await paperFormsOf(db, [...new Set(standing.map((x) => x.notice_id))], studentId);
  const noticeOf = new Map(standing.filter((x) => again.get(x.notice_id)?.has(studentId)).map((x) => [x.paper_id, x.notice_id]));
  return slips.map((slip) => (noticeOf.has(slip.id) ? { ...slip, recordAgain: { noticeId: noticeOf.get(slip.id)! } } : slip));
}
