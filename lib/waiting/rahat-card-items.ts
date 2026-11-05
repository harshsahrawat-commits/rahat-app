/**
 * Rahat's cards waiting for the person, as items of "Waiting for you" and
 * the bell (docs/rahat-bar.md, decision 17 and answer 8; the Rahat bar, pull
 * request 8b): a change Rahat proposed in a chat ("Add to your diary: Call
 * Aarav's mother") is work like any other, tagged "From Rahat". It counts
 * in the bell from the day it was proposed, as an undated item a person
 * sent does, and leaves the list once it is decided anywhere (the chat, the
 * panel, Your chats) or expires after its 7 days.
 *
 * The card opens Your chats, where every waiting card can be decided
 * (components/app/YourChats.tsx).
 *
 * Pure: no Supabase, no React.
 */

import { istDayOf } from "@/lib/admissions/status-view";
import type { ShownCard } from "@/lib/agent/cards";
import { changeSpec } from "@/lib/agent/changes";
import type { WaitingItem } from "./items";

export const RAHAT_CARD_ITEM_COPY = {
  action: "Review",
} as const;

/** One of the person's waiting cards, as lib/agent/chat-read.ts reads it. */
export type WaitingRahatCard = { card: ShownCard; createdAt: string };

/** How much of the card's first line the item shows. */
const SHOWN = 120;

function short(line: string): string {
  const one = line.split("\n")[0]!.trim();
  return one.length > SHOWN ? `${one.slice(0, SHOWN - 1).trimEnd()}…` : one;
}

/** The card's own lines, as the card draws them; none for a change Rahat no longer has. */
function linesOf(card: ShownCard): string[] {
  const spec = changeSpec(card.tool);
  if (!spec || !spec.schema.safeParse(card.proposal).success) return [];
  return spec.lines(card.proposal);
}

export function rahatCardItem(slug: string, { card, createdAt }: WaitingRahatCard): WaitingItem {
  const [first, second] = linesOf(card);
  return {
    key: `rahat-card:${card.id}`,
    what: first ? `${card.title}: ${short(first)}` : card.title,
    detail: second ?? null,
    dueOn: null,
    arrivedOn: istDayOf(createdAt),
    // A card from a run Rahat's clock made while the person was away says so (the Rahat bar, step 18a).
    arrived: card.awayAt ? "Prepared while you were away" : "Proposed",
    urgent: false,
    href: `/${slug}/chats`,
    action: RAHAT_CARD_ITEM_COPY.action,
    fromRahat: true,
  };
}
