/**
 * "Clear all" beside the heading of "Waiting for you" and "For your
 * information", on a home page and in the bell (Harsh, 22 December 2026: a
 * parent just clears notifications, one or all, with nothing to agree to).
 *
 * It clears what is shown under its heading and is only news: every item of
 * "For your information", and in "Waiting for you" the items that say so
 * (`clearsWithAll`, today each piece of homework). It never takes something
 * that needs an answer, nor a child marked absent today, who keeps a Clear of
 * their own: a parent must not wave that one away with the rest.
 *
 * Clearing is only this person's own list (cleared_items): the homework
 * stays on the child's page.
 *
 * Pure: no Supabase, no React.
 */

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

/** Worth a button only for two or more: a single item has its own Clear. */
export const showsClearAll = (items: readonly unknown[]) => items.length >= 2;

/** What one press sends. Of more than that, the rest stay shown and keep the button. */
export const inOnePress = <T>(items: readonly T[]): T[] => items.slice(0, CLEAR_ALL_MAX);
