/**
 * A child collected early in the Class teacher's "For your information"
 * (./information.ts; docs/early-collection.md; office release A5b: "3-A's
 * Class teacher is told at once"): "Aarav left early on 22 Dec 2026 at
 * 11:42 am, collected by Ramesh Kumar (grandfather)", and, when the office
 * says it was a wrong entry, "Aarav's early collection on 22 Dec 2026 at
 * 11:42 am was a wrong entry" in its place, so a teacher who saw the first,
 * or cleared it, knows it was wrong. The line names the day because the
 * staff list shows none of its own. Each stays 30 days, or until cleared,
 * and opens early collection on the child's record.
 *
 * Only the child's Class teacher of that day is told
 * (early_collections_to_tell_me()); the principal, the office and the admin
 * read every collection on the child's record without an item for each.
 *
 * Pure: no Supabase, no React.
 */

import { timeInIndia } from "@/lib/agent/cards";
import { istDayOf } from "@/lib/admissions/status-view";
import { formatDate } from "@/lib/dates";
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

/**
 * Each line names its day as well as its time, because the staff list shows no day of its own and a line stays 30
 * days. A wrong entry says only that: the office may have marked it to record the right person or ID next, so it
 * never says the child was not collected (the review of #1696).
 */
export const EARLY_COLLECTION_NEWS = {
  left: (child: string, day: string, time: string, who: string) => `${child} left early on ${day} at ${time}, collected by ${who}`,
  checked: "The office checked an ID at reception.",
  wrongEntry: (child: string, day: string, time: string) => `${child}'s early collection on ${day} at ${time} was a wrong entry`,
  markedWrong: "The office marked it a wrong entry.",
  action: "Open record",
} as const;

const N = EARLY_COLLECTION_NEWS;
const after = (at: string | null, since: string): at is string => at !== null && Date.parse(at) >= Date.parse(since);

export function earlyCollectionItems(slug: string, news: readonly CollectionNews[], since: string): InfoItem[] {
  return news.flatMap((c): InfoItem[] => {
    const child = firstNameOf(c.studentName) || "A child";
    const time = timeInIndia(new Date(c.collectedAt));
    const day = formatDate(istDayOf(c.collectedAt));
    const base = { href: `/${slug}/students/${c.studentId}#early-collection`, action: N.action };
    const items: InfoItem[] = [];
    // A wrong entry takes the first item away, and says so under a key of its own, so a teacher who cleared the first still learns of it.
    if (c.inErrorAt === null && after(c.collectedAt, since)) {
      const who = c.collectorRelation ? `${c.collectorName} (${c.collectorRelation.toLowerCase()})` : c.collectorName;
      items.push({ ...base, key: `early-collection:${c.id}`, what: N.left(child, day, time, who), detail: N.checked, arrivedAt: c.collectedAt });
    }
    if (after(c.inErrorAt, since)) {
      items.push({ ...base, key: `early-collection:${c.id}:wrong-entry`, what: N.wrongEntry(child, day, time), detail: N.markedWrong, arrivedAt: c.inErrorAt });
    }
    return items;
  });
}
