/**
 * The small decisions of the progress card page and its ways in (review of
 * #2023), kept apart from the page so a test reads them as the page does: how
 * many of the term's cards Share would send, which card opens on the right and
 * what the form is given, and where Your Class and Report cards lead to it.
 *
 * Only a finished card is ever shared (share_progress_cards()), so a shared
 * card counts as finished too, and Share counts only the finished ones not yet
 * shared. The form gets the moment the card was last saved (seen), which its
 * save sends back so a save over a colleague's newer one is refused, and a
 * shared card is shown as it was, never as a form, under words saying when
 * it went to the family and who wrote it (the one who shared it can be
 * someone else: a new Class teacher, or the admin with last year's cards). The way in shows only in a
 * Class that keeps a progress card and always names the Section, since the
 * page also lists last year's Sections, so one Section here can be one of two
 * there.
 */

import { todayInIndia } from "@/lib/attendance/register";
import { cardFinished } from "@/lib/progress-card/areas";
import { dayInWords } from "@/lib/school/dates";
import { PROGRESS_CARD_COPY as COPY } from "./copy";
import type { ChildCard } from "./read";

export type CardPageView = {
  /** Cards with a level in each of the six areas, which every shared card has. */
  finished: number;
  shared: number;
  /** Finished cards not shared yet: what Share sends. */
  ready: number;
  /** Children whose card is not finished. */
  unfinished: number;
  /** The child whose card is open on the right: the one asked for, else the first. */
  open: ChildCard;
  /** What the open card's form (CardForm) is given, as it is. */
  form: {
    studentId: string;
    childName: string;
    areas: NonNullable<ChildCard["card"]>["areas"];
    /** When the card was last saved, or null for no card yet. */
    seen: string | null;
    /** Once shared, the words over it, and it is shown and never changed; null while open. */
    shared: string | null;
  };
};

/** "12 March 2027", the day in India a moment fell on. */
export const dayOf = (moment: string) => dayInWords(todayInIndia(new Date(moment))) ?? "";

/** The page's numbers and its open card, for a term's children read in order (at least one). */
export function cardPageView(rows: readonly ChildCard[], askedChild: string | undefined): CardPageView {
  const finished = rows.filter((r) => r.card !== null && cardFinished(r.card.areas));
  const open = rows.find((r) => r.studentId === askedChild) ?? rows[0]!;
  return {
    finished: finished.length,
    shared: rows.filter((r) => r.card?.sharedAt).length,
    ready: finished.filter((r) => !r.card!.sharedAt).length,
    unfinished: rows.length - finished.length,
    open,
    form: {
      studentId: open.studentId,
      childName: open.name,
      areas: open.card?.areas ?? {},
      seen: open.card?.savedAt ?? null,
      shared: open.card?.sharedAt ? COPY.sharedCard(dayOf(open.card.sharedAt), open.card.writerName || null) : null,
    },
  };
}

/** The progress card page of a Section, for a term when one is named; null where its Class keeps no progress card. */
export function progressCardWayIn(school: string, sectionId: string, covered: boolean, termId?: string): string | null {
  if (!covered) return null;
  return `/${school}/your-class/progress-card?section=${sectionId}${termId ? `&term=${termId}` : ""}`;
}
