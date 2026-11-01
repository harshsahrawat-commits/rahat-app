// Search by meaning and "Related" on My memory (the memory plan, pull
// request 8; "Taken without asking": every result is read again through
// Rahat's rules before it shows). Supermemory answers which versions are
// alike; these pure parts keep only the rows the reader's own reads already
// returned, so nothing Supermemory holds shows unless the database lets this
// reader see it today, and a child the reader no longer reaches drops out.
//
// Ordinary code, no Supabase and no Supermemory: lib/memory/operations.ts
// does the reads and the searches.

import type { CopyHit } from "./copy.mjs";

/** The closest likeness of each version found, from one or more searches. */
export function likeness(...lists: readonly (readonly CopyHit[])[]): Map<string, number> {
  const best = new Map<string, number>();
  for (const list of lists) for (const hit of list) best.set(hit.entryId, Math.max(best.get(hit.entryId) ?? 0, hit.similarity));
  return best;
}

/** How many related entries show under one. */
export const RELATED_SHOWN = 3;

/** A row a related entry may come from: one current version the reader's own read returned. */
type Candidate = { entry_id: string; chain_id: string; kind: string; until_on: string | null; noted_at: string };

/**
 * The entries related to one, the closest first, at most `shown`: rows the
 * reader's own read returned (`candidates`) that Supermemory found alike,
 * never the entry itself or another version of it, never what is no longer
 * true, and never a preference, which is about the person rather than the
 * work.
 */
export function relatedFrom<T extends Candidate>(
  candidates: readonly T[],
  alike: ReadonlyMap<string, number>,
  self: { chainId: string },
  shown: number = RELATED_SHOWN,
): T[] {
  return candidates
    .filter((c) => c.chain_id !== self.chainId && c.until_on === null && c.kind !== "preference" && alike.has(c.entry_id))
    .sort((a, b) => alike.get(b.entry_id)! - alike.get(a.entry_id)! || b.noted_at.localeCompare(a.noted_at))
    .slice(0, shown);
}
