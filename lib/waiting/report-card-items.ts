/**
 * Report cards in "Waiting for you" (the documents' core, pull request 11,
 * part b; the brief's story: "the principal sees 'Report cards for 8-B: 35
 * to issue' in Waiting for you"):
 *   - for whoever issues them (the principal for the children, and the
 *     school's admin): one card per Section and term, "Report cards for 4-A:
 *     3 to issue", with the term, who sent them and their note, from the day
 *     the first was sent until none is waiting; it opens the Section's cards
 *     (app/[school]/report-cards/[sectionId]);
 *   - for the Class teacher, when the principal sent cards back: "Sent back:
 *     1 report card for 4-A", with the principal's note, until she sends them
 *     again; it opens the first of them in Your Class › Report cards.
 *
 * A sent card has no deadline, so its item counts in the bell from the day
 * it arrived and says how long it has waited (lib/waiting/items.ts).
 *
 * Pure: no Supabase, no React.
 */

import { istDayOf } from "@/lib/admissions/status-view";
import type { WaitingItem } from "./items";

export const REPORT_CARD_ITEM_COPY = {
  toIssue: (label: string, n: number) => `Report cards for ${label}: ${n} to issue`,
  sentBy: (name: string) => `Sent by ${name}`,
  openAndIssue: "Open and issue",
  sentBack: (label: string, n: number) => (n === 1 ? `Sent back: 1 report card for ${label}` : `Sent back: ${n} report cards for ${label}`),
  open: "Open",
} as const;

/** How much of a note or a reply the card shows. */
const SHOWN = 120;

const quote = (words: string) => `“${words.length > SHOWN ? `${words.slice(0, SHOWN - 1).trimEnd()}…` : words}”`;

/** A Section's cards for a term, waiting for the person to issue. */
export type CardsToIssue = {
  sectionId: string;
  label: string;
  termId: string;
  termName: string;
  count: number;
  /** The newest sending's note and sender. */
  note: string | null;
  sentByName: string;
  /** When the first of them was sent. */
  firstSentAt: string;
};

export function cardsToIssueItem(slug: string, c: CardsToIssue): WaitingItem {
  const w = REPORT_CARD_ITEM_COPY;
  return {
    key: `report-cards:${c.sectionId}:${c.termId}`,
    what: w.toIssue(c.label, c.count),
    detail: [c.termName, w.sentBy(c.sentByName), c.note ? quote(c.note) : null].filter(Boolean).join(" · "),
    dueOn: null,
    arrivedOn: istDayOf(c.firstSentAt),
    arrived: "Sent",
    urgent: false,
    href: `/${slug}/report-cards/${c.sectionId}?term=${c.termId}`,
    action: w.openAndIssue,
  };
}

/** A Section's cards for a term that came back to its Class teacher. */
export type CardsSentBack = {
  sectionId: string;
  label: string;
  termId: string;
  termName: string;
  count: number;
  /** The newest reply and who wrote it. */
  reply: string | null;
  repliedByName: string;
  lastRepliedAt: string;
  /** The child whose card came back first in roll order, opened on the right. */
  firstChildId: string;
};

export function cardsSentBackItem(slug: string, c: CardsSentBack): WaitingItem {
  const w = REPORT_CARD_ITEM_COPY;
  return {
    key: `report-cards:${c.sectionId}:${c.termId}:sent-back`,
    what: w.sentBack(c.label, c.count),
    detail: [c.termName, c.reply ? `${c.repliedByName}: ${quote(c.reply)}` : null].filter(Boolean).join(" · "),
    dueOn: null,
    arrivedOn: istDayOf(c.lastRepliedAt),
    arrived: "Sent back",
    urgent: false,
    href: `/${slug}/your-class/report-cards?section=${c.sectionId}&term=${c.termId}&child=${c.firstChildId}`,
    action: w.open,
  };
}
