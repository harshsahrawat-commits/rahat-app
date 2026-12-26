/**
 * "For your information": anything new related to the person that asks
 * nothing of them, the home page's second section beside "Waiting for you",
 * and the bell's list under what is waiting (docs/build-plan.md, step 1,
 * decision 3; the owner, 26 and 27 October 2026). The bell counts only what
 * is waiting; these items never add to it.
 *
 * WHAT IS IN IT: each source makes this one kind of item; the staff list's
 * sources are named in app/[school]/information.ts (among them the children
 * new to the person's classes, ./new-child-item.ts, and a colleague's new
 * note on a child's record, ./note-item.ts), and the parent's in
 * lib/parent/waiting.ts.
 *
 * HOW LONG (Q4, option (a), 27 October 2026): an item stays 30 days or until
 * the person clears it. A cleared item is remembered by its key in
 * cleared_items (migration 20261027120000), so the key must stay the same for
 * the same piece of news. Each item that arrived since the person's previous
 * visit carries a "New" tag; where the tags start is person_state.new_since,
 * which note_visit() answers (a visit ends after an hour away). Before a
 * person's first visit has ended, everything is new.
 *
 * Pure: no Supabase, no React.
 */

import { formatDate } from "@/lib/dates";

/** How long an item stays, in days, when it is not cleared. */
export const INFO_DAYS = 30;

export type InfoItem = {
  /** Stable for the same piece of news, so a person's clearing can name it: "new-child:<id>:joined:2026-10-03". */
  key: string;
  /** What it is, in a line: "Riya Sharma joined 4-A". */
  what: string;
  /** A second line, when there is more to say: "Your class · Joined 6 Oct 2026". */
  detail: string | null;
  /** More lines, each on its own, when one line would run them together: the days a child's bus is changed. */
  lines?: readonly string[];
  /** When it reached the person, an ISO time: for the order and the "New" tag. */
  arrivedAt: string;
  /** Where to see more. */
  href: string;
  /** The link's words, such as "Open record". */
  action: string;
  /** Rahat's own work for the person, such as a scheduled task's answer: tagged "From Rahat" (./rahat-task-items.ts). */
  fromRahat?: boolean;
  /** Something may still need putting right, such as a mark to change today: only its own Clear takes it away, never Clear all (./clear-all.ts). */
  keptByClearAll?: boolean;
};

/** Whether the item carries a "New" tag: it arrived after the person's previous visit ended, or there is none yet. */
export function isNewTo(item: Pick<InfoItem, "arrivedAt">, newSince: string | null): boolean {
  return newSince === null || Date.parse(item.arrivedAt) > Date.parse(newSince);
}

/**
 * The day an item arrived, India's day, in words ("21 Dec 2026"): what a
 * parent's item shows in place of a "New" tag, because Rahat records nothing
 * about when a parent looks at things (audit F-076, the owner, 5 December 2026).
 */
export function arrivedOn(arrivedAt: string): string {
  // An unreadable time shows nothing rather than breaking the page it is drawn on.
  if (Number.isNaN(Date.parse(arrivedAt))) return "";
  return formatDate(new Date(Date.parse(arrivedAt) + 5.5 * 3600_000).toISOString().slice(0, 10));
}

/** The items the person has not cleared, the newest first, a new array. */
export function infoInOrder<T extends InfoItem>(items: readonly T[], cleared: ReadonlySet<string>): T[] {
  return items
    .filter((i) => !cleared.has(i.key))
    .sort(
      (a, b) =>
        Date.parse(b.arrivedAt) - Date.parse(a.arrivedAt) ||
        a.what.localeCompare(b.what, "en", { numeric: true }) ||
        a.key.localeCompare(b.key),
    );
}

/** A part of an item's line: `whole` when it is a word to keep on one line. */
export type LinePart = { text: string; whole: boolean };

/**
 * An item's line in parts, each word with a hyphen inside it ("mid-session",
 * "4-A") marked to be kept whole, so a narrow row, as in the bell's panel,
 * never breaks it at the hyphen across two lines (the owner, 28 October
 * 2026). The parts join back into the line unchanged.
 */
export function keepHyphenatedWhole(text: string): LinePart[] {
  return text
    .split(/(\S+-\S+)/)
    .filter((part) => part !== "")
    .map((part) => ({ text: part, whole: /\S-\S/.test(part) }));
}

/** The section's words, shared by the home page and the bell. */
export const INFO_COPY = {
  heading: "For your information",
  /** A quiet day, for a screen reader; what is seen is the tick and `quiet`. */
  none: "Nothing new for you.",
  quiet: "Nothing new",
  /** The tag on what arrived since the person's previous visit. */
  newTag: "New",
  clear: "Clear",
  clearLabel: (what: string) => `Clear: ${what}`,
  clearing: "Clearing…",
  /** The bell's part when the list could not be read: never "nothing new". */
  failed: "Couldn't load your information. Reload the page to try again.",
} as const;
