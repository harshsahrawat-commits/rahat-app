/**
 * A child collected early in the Class teacher's "For your information"
 * (./information.ts; docs/early-collection.md; office release A5b: "3-A's
 * Class teacher is told at once"): "Aarav left early at 11:42 am, collected
 * by Ramesh Kumar (grandfather)", and, when the office says it was a wrong
 * entry, "Aarav's early collection at 11:42 am was a wrong entry" in its
 * place, so a teacher who saw the first, or cleared it, knows it was wrong. Each stays 30 days, or
 * until cleared, and opens early collection on the child's record.
 *
 * Only the child's Class teacher of that day is told
 * (early_collections_to_tell_me()); the principal, the office and the admin
 * read every collection on the child's record without an item for each.
 *
 * Pure: no Supabase, no React.
 */

import { timeInIndia } from "@/lib/agent/cards";
import { firstNameOf } from "@/lib/requests/absence";
import type { InfoItem } from "./information";

/** One collection the person is told of, as early_collections_to_tell_me() answers it. */
export type CollectionNews = {
  id: string;
  studentId: string;
  studentName: string;
  collectedAt: string;
  collectorName: string;
  collectorRelation: string | null;
  inErrorAt: string | null;
};

export const EARLY_COLLECTION_NEWS = {
  left: (child: string, time: string, who: string) => `${child} left early at ${time}, collected by ${who}`,
  checked: "The office checked an ID at reception.",
  wrongEntry: (child: string, time: string) => `${child}'s early collection at ${time} was a wrong entry`,
  notCollected: (child: string) => `The office says ${child} was not collected.`,
  action: "Open record",
} as const;

const N = EARLY_COLLECTION_NEWS;
const after = (at: string | null, since: string): at is string => at !== null && Date.parse(at) >= Date.parse(since);

export function earlyCollectionItems(slug: string, news: readonly CollectionNews[], since: string): InfoItem[] {
  return news.flatMap((c): InfoItem[] => {
    const child = firstNameOf(c.studentName) || "A child";
    const time = timeInIndia(new Date(c.collectedAt));
    const base = { href: `/${slug}/students/${c.studentId}#early-collection`, action: N.action };
    const items: InfoItem[] = [];
    // A wrong entry takes the first item away, and says so under a key of its own, so a teacher who cleared the first still learns of it.
    if (c.inErrorAt === null && after(c.collectedAt, since)) {
      const who = c.collectorRelation ? `${c.collectorName} (${c.collectorRelation.toLowerCase()})` : c.collectorName;
      items.push({ ...base, key: `early-collection:${c.id}`, what: N.left(child, time, who), detail: N.checked, arrivedAt: c.collectedAt });
    }
    if (after(c.inErrorAt, since)) {
      items.push({ ...base, key: `early-collection:${c.id}:wrong-entry`, what: N.wrongEntry(child, time), detail: N.notCollected(child), arrivedAt: c.inErrorAt });
    }
    return items;
  });
}
