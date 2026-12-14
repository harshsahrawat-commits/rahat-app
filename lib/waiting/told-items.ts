/**
 * What the school told a family about a note on their child, as items of a
 * parent's "For your information" (lib/parent/waiting.ts; memory's idea B,
 * decision 22, the owner's answer 6a of 9 November 2026; docs/memory.md,
 * section 8): a teacher's words, sent from their "Tell the parent?" card
 * under their name, or a plain fact about what the school does for the child
 * that Rahat sent on its own, "From Rahat, for 4-A's school team". Read by
 * notes_told_to_my_family() (migration 20261111040000), which shows a parent
 * only what reached their own children; each stays 30 days, or until the
 * parent clears it, and asks nothing of them. A line of what the numbers show
 * (the memory page, Harsh's answer (b) of 14 December 2026) comes the same
 * way, from patterns_told_to_my_family() (migration 20261214070000): a plain
 * fact about attendance from Rahat, or a marks line from the Class teacher.
 *
 * The words themselves are the item's second line: the family reads them
 * here, and on the child's page, where the same list shows.
 *
 * Pure: no Supabase, no React.
 */

import { addDays } from "@/lib/attendance/register";
import { istDayOf } from "@/lib/admissions/status-view";
import type { ToldToFamily } from "@/lib/memory/tellings";
import { INFO_DAYS, type InfoItem } from "./information";

export const TOLD_ITEM_COPY = {
  /** A teacher's words: "A note about Aarav Mehta from Ritu Sharma". */
  fromTeacher: (child: string, teacher: string) => `A note about ${child} from ${teacher}`,
  /** Rahat's, under the "From Rahat" tag: "A note about Aarav Mehta, for 4-A's school team". */
  fromRahat: (child: string, section: string | null) =>
    section ? `A note about ${child}, for ${section}'s school team` : `A note about ${child}, for the school team`,
  /** A pattern line the Class teacher sent: "What the numbers show for Aarav Mehta, from Ritu Sharma". */
  patternFromTeacher: (child: string, teacher: string) => `What the numbers show for ${child}, from ${teacher}`,
  /** One Rahat sent on its own: "What the numbers show for Aarav Mehta, for 4-A's school team". */
  patternFromRahat: (child: string, section: string | null) =>
    section ? `What the numbers show for ${child}, for ${section}'s school team` : `What the numbers show for ${child}, for the school team`,
  /** A teacher whose name was not kept. */
  someone: "the school",
  open: (child: string) => `Open ${child}'s page`,
} as const;

const COPY = TOLD_ITEM_COPY;

/** The key a cleared item is remembered by: one per telling. */
export const toldKey = (tellingId: string) => `told:${tellingId}`;

/** The item's first line: what it is about, and from whom. */
function whatOf(t: ToldToFamily, child: string): string {
  const teacher = t.sentByName ?? COPY.someone;
  if (t.about === "pattern") return t.fromRahat ? COPY.patternFromRahat(child, t.sectionLabel) : COPY.patternFromTeacher(child, teacher);
  return t.fromRahat ? COPY.fromRahat(child, t.sectionLabel) : COPY.fromTeacher(child, teacher);
}

/** A parent's notes about one child: one for each thing the school told them in the last 30 days. */
export function toldItems(child: { id: string; fullName: string }, told: readonly ToldToFamily[], today: string): InfoItem[] {
  const first = addDays(today, -(INFO_DAYS - 1));
  return told.flatMap((t) => {
    if (t.studentId !== child.id || istDayOf(t.sentAt) < first) return [];
    return [
      {
        key: toldKey(t.id),
        what: whatOf(t, child.fullName),
        detail: t.words,
        arrivedAt: t.sentAt,
        href: `/parent/children/${encodeURIComponent(child.id)}#for-your-information`,
        action: COPY.open(child.fullName),
        ...(t.fromRahat ? { fromRahat: true } : {}),
      },
    ];
  });
}
