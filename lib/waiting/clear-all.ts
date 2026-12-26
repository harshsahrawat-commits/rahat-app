/**
 * "Clear all" beside the heading of "Waiting for you" and "For your
 * information", on a home page and in the bell (Harsh, 22 December 2026: a
 * parent just clears notifications, one or all, with nothing to agree to).
 *
 * It clears what is shown under its heading and is only news. In "Waiting
 * for you" that is the items that say so (`clearsWithAll`): each piece of
 * homework, and a notice with no deadline that asks the family for no reply
 * (lib/notices/parent-items.ts), so never something that needs an answer, nor
 * a child marked absent today. In "For your information" it is
 * every item but an earlier absence the family may still explain (`absence`,
 * lib/parent/waiting.ts) and one that may still need putting right
 * (`keptByClearAll`: a child on leave marked absent today, a leave corrected
 * after its month was paid, a payment the school didn't receive). Each of
 * those keeps a Clear of its own: nobody waves one away with the rest before
 * reading it.
 *
 * Clearing is only this person's own list (cleared_items): the homework
 * stays on the child's page.
 *
 * Pure: no Supabase, no React.
 */

import type { InfoItem } from "./information";
import type { WaitingItem } from "./items";

/** As many items as one press sends; the server refuses more. */
export const CLEAR_ALL_MAX = 200;

export const CLEAR_ALL_COPY = {
  label: "Clear all",
  /** For a screen reader, naming the list. */
  labelFor: (heading: string) => `Clear all: ${heading}`,
} as const;

/** What Clear all takes from the items of "Waiting for you" that are shown. */
export function clearedByAll<T extends WaitingItem>(shown: readonly T[]): T[] {
  return shown.filter((i) => i.clears && i.clearsWithAll);
}

/** What Clear all takes from the items of "For your information" that are shown. */
export function newsClearedByAll<T extends InfoItem>(shown: readonly T[]): T[] {
  return shown.filter((i) => !i.keptByClearAll && !("absence" in i && i.absence));
}

/** Worth a button only for two or more: a single item has its own Clear. */
export const showsClearAll = (items: readonly unknown[]) => items.length >= 2;

/** What one press sends. Of more than that, the rest stay shown and keep the button. */
export const inOnePress = <T>(items: readonly T[]): T[] => items.slice(0, CLEAR_ALL_MAX);
