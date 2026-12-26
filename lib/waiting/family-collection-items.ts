/**
 * A child collected early in the family's "For your information"
 * (lib/parent/waiting.ts; docs/early-collection.md): "Ramesh Kumar
 * (grandfather) collected Aarav at 11:42 am", with the ID the office checked
 * and who recorded it, so a parent knows at once who took their child from
 * school; and, when the office says it was a wrong entry, a line saying so in
 * its place, under a key of its own. Each stays 30 days, or until cleared,
 * and opens the child's page at early collection.
 *
 * Pure: no Supabase, no React.
 */

import { timeInIndia } from "@/lib/agent/cards";
import { istDayOf } from "@/lib/admissions/status-view";
import { addDays } from "@/lib/attendance/register";
import { COLLECT_WORDS, isIdCheck, type IdCheck } from "@/lib/early-collection/collect";
import { firstNameOf } from "@/lib/requests/absence";
import { INFO_DAYS, type InfoItem } from "./information";

/** One of the family's children's collections, as early_collections' rule shows the family its own. */
export type FamilyCollection = {
  id: string;
  studentId: string;
  collectedAt: string;
  collectorName: string;
  collectorRelation: string | null;
  idChecked: IdCheck;
  recordedBy: string;
  inErrorAt: string | null;
};

export const FAMILY_COLLECTION_COPY = {
  collected: (who: string, child: string, time: string) => `${who} collected ${child} at ${time}`,
  checked: (id: IdCheck, by: string) => `${COLLECT_WORDS.idWords[id]} checked at reception by ${by}.`,
  wrongEntry: (child: string, time: string) => `The school's record that ${child} was collected at ${time} was a wrong entry`,
  /** Only that the entry was wrong: the office may have marked it to record the right person or ID next (the review of #1696). */
  markedWrong: "The office marked it a wrong entry.",
  open: (child: string) => `${firstNameOf(child)}'s page`,
} as const;

const COPY = FAMILY_COLLECTION_COPY;

export function familyCollectionItems(child: { id: string; fullName: string }, collections: readonly FamilyCollection[], today: string): InfoItem[] {
  const first = addDays(today, -(INFO_DAYS - 1));
  const recent = (at: string | null): at is string => at !== null && istDayOf(at) >= first;
  const name = firstNameOf(child.fullName) || child.fullName;
  const base = { href: `/parent/children/${encodeURIComponent(child.id)}#early-collection`, action: COPY.open(child.fullName) };
  return collections
    .filter((c) => c.studentId === child.id)
    .flatMap((c): InfoItem[] => {
      const time = timeInIndia(new Date(c.collectedAt));
      if (c.inErrorAt !== null) {
        return recent(c.inErrorAt)
          ? [{ ...base, key: `early-collection:${c.id}:wrong-entry`, what: COPY.wrongEntry(name, time), detail: COPY.markedWrong, arrivedAt: c.inErrorAt }]
          : [];
      }
      if (!recent(c.collectedAt)) return [];
      const who = c.collectorRelation ? `${c.collectorName} (${c.collectorRelation.toLowerCase()})` : c.collectorName;
      return [{ ...base, key: `early-collection:${c.id}`, what: COPY.collected(who, name, time), detail: COPY.checked(c.idChecked, c.recordedBy), arrivedAt: c.collectedAt }];
    });
}

/** The table's rows as collections; an ID this app does not know is left out rather than shown wrong. */
export function toFamilyCollections(
  rows: readonly {
    id: string;
    student_id: string;
    collected_at: string;
    collector_name: string;
    collector_relation: string | null;
    id_checked: string;
    recorded_by_name: string;
    in_error_at: string | null;
  }[],
): FamilyCollection[] {
  return rows.flatMap((r) =>
    isIdCheck(r.id_checked)
      ? [
          {
            id: r.id,
            studentId: r.student_id,
            collectedAt: r.collected_at,
            collectorName: r.collector_name,
            collectorRelation: r.collector_relation,
            idChecked: r.id_checked,
            recordedBy: r.recorded_by_name,
            inErrorAt: r.in_error_at,
          },
        ]
      : [],
  );
}
