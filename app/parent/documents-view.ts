import type { ChildDocumentRow, ChildDocuments } from "@/lib/parent/documents";
import { formatDate } from "@/lib/dates";
import { PARENT_COPY } from "./copy";

export type { ChildDocumentRow, ChildDocuments };

const COPY = PARENT_COPY.documents;

/**
 * What a family sees of their child's documents (the documents' core, pull
 * request 10, part c): each one's title, its number and the day it was
 * issued, and for a corrected one, the number it corrects; the earlier copy
 * sits right below it, marked Replaced, with the newer copy's number (the
 * owner's answer of 3 November 2026, "Both, old one marked replaced").
 *
 * Pure: no fetching and no drawing, so a test pins every rule.
 */

/** "DPS/CT/2026-27/0001 · Issued 3 Nov 2026". */
export function documentLine(doc: ChildDocumentRow): string {
  return COPY.line(doc.number, formatDate(doc.issuedOn));
}

/** "Replaced by …" or "Corrects …", or null for a document neither corrected nor correcting. */
export function correctionLine(doc: ChildDocumentRow): string | null {
  if (doc.replacedBy) return COPY.replacedBy(doc.replacedBy);
  if (doc.replaces) return COPY.replaces(doc.replaces);
  return null;
}
