/**
 * A child's documents as the parent endpoints hand them on (the documents'
 * core, pull request 10, part c): the contract of GET
 * /api/parent/children/[studentId]/documents, which the web app's child page
 * and, later, the phone apps read.
 *
 * The family sees what the school issued for the child and showed them: a
 * certificate or a letter once the issuer leaves "Show it to the family"
 * ticked, a report card after the parent-teacher meeting. A corrected
 * document keeps its earlier copy, right below it, marked "Replaced by" its
 * correction's number and still there to download (the owner's answer of
 * 3 November 2026, "Both, old one marked replaced").
 *
 * Built field by field from `parent_child_documents()`, so a function that
 * grows a column never widens what a family is sent; the file's place in the
 * bucket stays on the server, which hands the PDF over itself
 * (./[issueId]/pdf).
 */

import type { Database } from "@/lib/supabase/database.types";
import { correctionsTogether } from "@/lib/documents/corrections";

type DocumentsRpcRow = Database["public"]["Functions"]["parent_child_documents"]["Returns"][number];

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
};

export type ChildDocuments = {
  /** Newest first, each replaced copy right below its correction. */
  documents: ChildDocumentRow[];
};

export function toChildDocuments(rows: readonly DocumentsRpcRow[]): ChildDocuments {
  return {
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
      })),
    ),
  };
}
