import type { ChildDocumentRow, ChildDocuments, SignedCopyRow } from "@/lib/parent/documents";
import { formatDate } from "@/lib/dates";
import { FAMILY_SIGNING_SCREEN_WORDS, FAMILY_SIGNING_WORDS } from "@/lib/documents/words";
import { PARENT_COPY } from "./copy";

export type { ChildDocumentRow, ChildDocuments, SignedCopyRow };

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

/**
 * "Replaced by …", "No longer valid …" for a fee certificate that counted a
 * payment since returned, or "Corrects …"; null for a document with none of
 * them.
 */
export function correctionLine(doc: ChildDocumentRow): string | null {
  if (doc.replacedBy) return COPY.replacedBy(doc.replacedBy);
  if (!doc.stands) return COPY.lapsed;
  if (doc.replaces) return COPY.replaces(doc.replaces);
  return null;
}

/** The day in India of an ISO time, as YYYY-MM-DD: a form finished at 11 pm UTC was signed the next morning in India. */
const indiaDay = (iso: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));

/** "DPS/CF/2026-27/0004 · Signed 12 Nov 2026", or "Signed on paper" for a slip the school recorded, the day in India. */
export function signedLine(copy: SignedCopyRow): string {
  return (copy.paper ? FAMILY_SIGNING_SCREEN_WORDS.paperLine : FAMILY_SIGNING_SCREEN_WORDS.signedLine)(copy.number, formatDate(indiaDay(copy.completedAt)));
}

/** "Answer: I give consent", or both answers of a two-signature form in order; null when none is known. */
export function answersLine(copy: SignedCopyRow): string | null {
  const words = copy.answers.map((a) => FAMILY_SIGNING_WORDS.answers[a]).filter((w): w is string => typeof w === "string");
  return words.length ? FAMILY_SIGNING_SCREEN_WORDS.answersLine(words) : null;
}
