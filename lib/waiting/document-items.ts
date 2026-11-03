/**
 * A child's documents as items of a parent's "For your information" (the
 * documents' core, pull request 10, part c): a note that the school issued a
 * document for the child and showed it to the family, or that it corrected
 * one the family already had, one item a document, kept 30 days or until the
 * parent clears it. Never waiting for them: a document asks nothing of the
 * family (signing, when it comes, will).
 *
 * A correction says what it corrects only when the family saw the earlier
 * copy too (parent_child_documents() names it only then); otherwise it is
 * simply new to them. The earlier copy stays on the child's page, marked
 * Replaced (the owner's answer of 3 November 2026).
 *
 * A report card says so with its term, "Aarav's report card for Term II is
 * ready" (the brief's Q3 a): it reaches the family when the Class teacher
 * shares the meeting's remarks (pull request 11, part c).
 *
 * Pure: no Supabase, no React.
 */

import { istDayOf } from "@/lib/admissions/status-view";
import { addDays } from "@/lib/attendance/register";
import { formatDate } from "@/lib/dates";
import type { ChildDocumentRow } from "@/lib/parent/documents";
import { INFO_DAYS, type InfoItem } from "./information";

export const DOCUMENT_ITEM_COPY = {
  issued: (child: string, title: string) => `A document for ${child}: ${title}`,
  corrected: (child: string, title: string) => `A corrected document for ${child}: ${title}`,
  card: (child: string, term: string) => `${child}'s report card for ${term} is ready`,
  cardCorrected: (child: string, term: string) => `${child}'s corrected report card for ${term} is ready`,
  issuedDetail: (number: string, day: string) => `${number} · Issued ${day}`,
  correctedDetail: (number: string, old: string) => `${number} replaces ${old}`,
  open: "See the document",
} as const;

const COPY = DOCUMENT_ITEM_COPY;

/** What the note says: a report card by its term, anything else by its title. */
function what(child: string, d: ChildDocumentRow): string {
  if (d.kind === "report_card" && d.term) return d.replaces ? COPY.cardCorrected(child, d.term) : COPY.card(child, d.term);
  return d.replaces ? COPY.corrected(child, d.title) : COPY.issued(child, d.title);
}

/** A parent's notes about one child's documents: one for each shown to the family in the last 30 days. */
export function documentItems(
  child: { id: string; fullName: string },
  documents: readonly ChildDocumentRow[],
  today: string,
): InfoItem[] {
  const first = addDays(today, -(INFO_DAYS - 1));
  return documents.flatMap((d) => {
    if (istDayOf(d.shownAt) < first) return [];
    return [
      {
        key: `document:${d.id}`,
        what: what(child.fullName, d),
        detail: d.replaces ? COPY.correctedDetail(d.number, d.replaces) : COPY.issuedDetail(d.number, formatDate(d.issuedOn)),
        arrivedAt: d.shownAt,
        href: `/parent/children/${encodeURIComponent(child.id)}#documents`,
        action: COPY.open,
      },
    ];
  });
}
