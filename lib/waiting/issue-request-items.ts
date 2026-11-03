/**
 * Documents sent to be issued, in "Waiting for you" and "For your
 * information" (the documents' core, pull request 10, part b; mock-up
 * https://claude.ai/artifact/WTtkEQLemC2prGiL4zw9bZ, picture 5):
 *   - for whoever may issue it (the principal for the child, and the
 *     school's admin): "Issue: Bonafide certificate, Aarav Test", sent by
 *     whom and with their note, from the day it was sent until it is issued,
 *     sent back or taken back (issue_requests_waiting());
 *   - for its sender, when it was sent back: "Sent back: …" with the reply,
 *     until they send it again, delete it, or 30 days have passed;
 *   - for its sender, once it is issued, an item of "For your information":
 *     "Issued: …" with its number, for 30 days or until they clear it.
 * Each opens the document's page, where it is issued, sent back or sent again.
 *
 * A sent document has no deadline, so its item counts in the bell from the
 * day it arrived and says how long it has waited ("Sent 2 days ago"), as the
 * list does for anything a person sends (lib/waiting/items.ts).
 *
 * Pure: no Supabase, no React.
 */

import { istDayOf } from "@/lib/admissions/status-view";
import { INFO_DAYS, type InfoItem } from "./information";
import type { WaitingItem } from "./items";

export const ISSUE_REQUEST_ITEM_COPY = {
  toIssue: (title: string) => `Issue: ${title}`,
  sentBy: (name: string) => `Sent by ${name}`,
  openAndIssue: "Open and issue",
  sentBack: (title: string) => `Sent back: ${title}`,
  open: "Open",
  issued: (title: string) => `Issued: ${title}`,
  issuedAs: (number: string | null, by: string) => (number ? `As ${number}, by ${by}` : `By ${by}`),
  openDocument: "Open the document",
} as const;

/** How much of a note or a reply the card shows. */
const SHOWN = 120;

const quote = (words: string) => `“${words.length > SHOWN ? `${words.slice(0, SHOWN - 1).trimEnd()}…` : words}”`;

const documentHref = (slug: string, documentId: string) => `/${slug}/workspace/${documentId}`;

/** A request waiting for the person to issue it. */
export type RequestToIssue = { id: string; documentId: string; title: string; note: string | null; sentByName: string; sentAt: string };

export function toIssueItem(slug: string, r: RequestToIssue): WaitingItem {
  const c = ISSUE_REQUEST_ITEM_COPY;
  return {
    key: `issue-request:${r.id}`,
    what: c.toIssue(r.title),
    detail: [c.sentBy(r.sentByName), r.note ? quote(r.note) : null].filter(Boolean).join(" · "),
    dueOn: null,
    arrivedOn: istDayOf(r.sentAt),
    arrived: "Sent",
    urgent: false,
    // Issue opens at once beside the page (DocumentPage.tsx, openIssue).
    href: `${documentHref(slug, r.documentId)}?issue=1`,
    action: c.openAndIssue,
  };
}

/** One of the person's own requests, as their news reads it. */
export type MyRequest = {
  id: string;
  documentId: string;
  title: string;
  sentAt: string;
  closedAt: string | null;
  outcome: "issued" | "sent_back" | "taken_back" | null;
  reply: string | null;
  closedByName: string;
  /** The issue's number, when the person may read the issued document. */
  number: string | null;
  /** The document is still there for the person: not deleted, still theirs or shared with them. */
  documentOpen: boolean;
};

/**
 * What the person's own requests of the last 30 days say: each document's
 * newest request, when it was sent back, waits for them; every request that
 * was issued is news. A document sent again, deleted or no longer theirs to
 * open waits for nothing.
 */
export function myRequestNews(
  slug: string,
  requests: readonly MyRequest[],
  today: string,
): { waiting: WaitingItem[]; information: InfoItem[] } {
  const c = ISSUE_REQUEST_ITEM_COPY;
  const cutoff = Date.parse(`${today}T00:00:00+05:30`) - INFO_DAYS * 86_400_000;
  const recent = requests.filter((r) => r.closedAt !== null && Date.parse(r.closedAt) >= cutoff);
  const newest = new Map<string, MyRequest>();
  for (const r of requests) {
    const seen = newest.get(r.documentId);
    if (!seen || r.sentAt > seen.sentAt) newest.set(r.documentId, r);
  }
  const waiting = recent
    .filter((r) => r.outcome === "sent_back" && r.reply && r.documentOpen && newest.get(r.documentId)?.id === r.id)
    .map(
      (r): WaitingItem => ({
        key: `issue-request:${r.id}:sent-back`,
        what: c.sentBack(r.title),
        detail: `${r.closedByName}: ${quote(r.reply!)}`,
        dueOn: null,
        arrivedOn: istDayOf(r.closedAt!),
        arrived: "Sent back",
        urgent: false,
        href: documentHref(slug, r.documentId),
        action: c.open,
      }),
    );
  const information = recent
    .filter((r) => r.outcome === "issued")
    .map(
      (r): InfoItem => ({
        key: `issue-request:${r.id}:issued`,
        what: c.issued(r.title),
        detail: c.issuedAs(r.number, r.closedByName),
        arrivedAt: r.closedAt!,
        href: documentHref(slug, r.documentId),
        action: c.openDocument,
      }),
    );
  return { waiting, information };
}
