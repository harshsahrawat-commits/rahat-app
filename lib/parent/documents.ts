/**
 * A child's documents as the parent endpoints hand them on (the documents'
 * core, pull request 10, part c): the contract of GET
 * /api/parent/children/[studentId]/documents, which the web app's child page
 * and, later, the phone apps read.
 *
 * The family sees what the school issued for the child and showed them: a
 * certificate or a letter once the issuer presses "Show family", a report
 * card after the parent-teacher meeting. A corrected
 * document keeps its earlier copy, right below it, marked "Replaced by" its
 * correction's number and still there to download (the owner's answer of
 * 3 November 2026, "Both, old one marked replaced").
 *
 * Beside them, the forms the family signed for the child (the signing tail's
 * S4b; decision 9): each finished signed copy, with the answers given, to
 * download from ../signed/[copyId]/pdf.
 *
 * Built field by field from `parent_child_documents()` and
 * `child_signed_copies()`, so a function that grows a column never widens
 * what a family is sent; the file's place in the bucket stays on the server,
 * which hands the PDF over itself (./[issueId]/pdf).
 */

import type { Database } from "@/lib/supabase/database.types";
import { correctionsTogether } from "@/lib/documents/corrections";

type DocumentsRpcRow = Database["public"]["Functions"]["parent_child_documents"]["Returns"][number];
type SignedRpcRow = Database["public"]["Functions"]["child_signed_copies"]["Returns"][number];

/** One issued document, as a family sees it. */
export type ChildDocumentRow = {
  id: string;
  kind: string;
  number: string;
  title: string;
  issuedOn: string;
  /** When the family first saw it, an ISO time. */
  shownAt: string;
  /** The number of the earlier copy, seen by the family, that this one corrects. */
  replaces: string | null;
  /** The number of the correction that replaced it. */
  replacedBy: string | null;
  /** A report card's term, by its name ("Term II"); null for any other document. */
  term: string | null;
  /** False only for a fee certificate for income tax that counted a payment since returned or cancelled (docs/fees.md, part 9). */
  stands: boolean;
};

/** A form the family signed for the child, once their signed copy is finished. */
export type SignedCopyRow = {
  /** The signed copy's id, for its download. */
  id: string;
  number: string;
  title: string;
  /** When the copy was finished, an ISO time. */
  completedAt: string;
  /** Each signature's answer, in order: "consent" or "no_consent". */
  answers: string[];
  /**
   * Set for a slip the family signed in ink that the school recorded (a80,
   * migration 20261223060000): the id is the record's, the time is when it
   * was recorded, and the download is the slip's photo.
   */
  paper?: true;
  /** On a slip signed in ink: whether the person may mark it recorded beside the wrong child (whoever recorded it, or the admin). */
  canMarkMistake?: true;
  /**
   * On a slip signed in ink: a newer slip not marked a mistake stands for the
   * family's answer instead. Only whoever may mark it a mistake is shown one,
   * so a wrong child's slip recorded before the right one can be marked.
   */
  replaced?: true;
  /**
   * On the slip that stands, for whoever may record the family's slip while
   * the notice still takes one: the notice, so "Signed on paper" records it
   * again with the right answer (#1779, migration 20261224175500).
   */
  recordAgain?: { noticeId: string };
};

export type ChildDocuments = {
  /** Newest first, each replaced copy right below its correction. */
  documents: ChildDocumentRow[];
  /** Finished signed copies, newest first. */
  signed: SignedCopyRow[];
};

export function toChildDocuments(rows: readonly DocumentsRpcRow[], signedRows: readonly SignedRpcRow[] = []): ChildDocuments {
  return {
    signed: toSignedCopies(signedRows),
    documents: correctionsTogether(
      rows.map((r) => ({
        id: r.id,
        kind: r.kind,
        number: r.number,
        title: r.title,
        issuedOn: r.issued_on,
        shownAt: r.shown_at,
        replaces: r.replaces ?? null,
        replacedBy: r.replaced_by ?? null,
        term: r.term ?? null,
        stands: r.stands !== false,
      })),
    ),
  };
}

/** Only finished copies with their bytes kept: one still waiting for a signature is on its notice, not here. */
export function toSignedCopies(rows: readonly SignedRpcRow[]): SignedCopyRow[] {
  return rows
    .filter((r): r is SignedRpcRow & { completed_at: string } => r.completed_at !== null && r.storage_path !== null)
    .map((r) => ({
      id: r.copy_id,
      number: r.issue_number,
      title: r.issue_title,
      completedAt: r.completed_at,
      answers: (r.answers ?? []).filter((a): a is string => typeof a === "string"),
    }));
}
