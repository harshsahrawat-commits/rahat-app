/**
 * The cards of My memory (layout B, a card per child: the owner's choice of
 * 1 November 2026, over one long list, which looked cluttered): what one card
 * holds, on the staff side (components/memory/my-memory.ts) and the parent
 * side (app/parent/memory-view.ts) alike. A card shows its newest entries,
 * quietly, and a link to the rest, where each entry can be corrected, closed
 * or deleted.
 *
 * Pure, so a test can read it: vitest here cannot render a component.
 */

import { CARD_COPY } from "./copy";

/** How many of its newest entries a card shows. */
export const CARD_SHOWN = 2;

export type CardEntry = {
  entryId: string;
  body: string;
  /** The short line under the words: "Only you, noted Tuesday, 20 October 2026." Empty for none. */
  tag: string;
  closed: boolean;
};

export type MemoryCard = {
  key: string;
  heading: string;
  /** Under the heading: "8-B, 3 notes", "1 note". Empty for none. */
  sub: string;
  entries: CardEntry[];
  /**
   * The card's link: an address on the staff side; on the parent side, which
   * reads everything in the browser, no address, and the page opens the card
   * in place. Null when there is nothing more to see.
   */
  link: { text: string; href: string | null } | null;
  /** Said when the card holds nothing yet. */
  empty: string;
};

/** The link's words for a card of `n` entries, opened on My memory itself. */
export const openText = (n: number) => (n === 1 ? CARD_COPY.seeIt : CARD_COPY.seeAll(n));

/** The link's words for the preferences' card, which is also where one is added. */
export const addText = (n: number) => (n === 0 ? CARD_COPY.addOne : n === 1 ? CARD_COPY.seeItOrAdd : CARD_COPY.seeAllOrAdd(n));

/** A card's newest entries, as it shows them. */
export function cardEntries<T>(list: readonly T[], entry: (item: T) => CardEntry): CardEntry[] {
  return list.slice(0, CARD_SHOWN).map(entry);
}
