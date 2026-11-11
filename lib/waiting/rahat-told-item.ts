/**
 * The writer told that Rahat told a family about their note on its own, as
 * an item of their "For your information" (memory's idea B; decision 22,
 * the owner's answer 6a of 9 November 2026; docs/memory.md, section 8):
 * "Rahat told Aarav Mehta's parents about your note", tagged "From Rahat",
 * with the words the family read beneath. It opens the notes on the child's
 * page, where "Shouldn't have gone" sits under the note
 * (components/memory/NoteItem.tsx). Read by readRahatToldMine
 * (lib/memory/tellings.ts); it stays 30 days, or until the writer clears it.
 *
 * Pure: no Supabase, no React.
 */

import type { RahatToldMine } from "@/lib/memory/tellings";
import type { InfoItem } from "./information";

export const RAHAT_TOLD_ITEM_COPY = {
  what: (child: string) => `Rahat told ${child}'s parents about your note`,
  wrong: (words: string) => `${words} (marked "shouldn't have gone")`,
  action: "See the note",
} as const;

/** The key it keeps in cleared_items: one per telling. */
export const rahatToldKey = (tellingId: string) => `rahat-told:${tellingId}`;

export function rahatToldItem(slug: string, told: RahatToldMine): InfoItem {
  return {
    key: rahatToldKey(told.tellingId),
    what: RAHAT_TOLD_ITEM_COPY.what(told.childName),
    detail: told.wrongAt ? RAHAT_TOLD_ITEM_COPY.wrong(told.words) : told.words,
    arrivedAt: told.sentAt,
    href: `/${slug}/students/${encodeURIComponent(told.studentId)}#notes`,
    action: RAHAT_TOLD_ITEM_COPY.action,
    fromRahat: true,
  };
}
