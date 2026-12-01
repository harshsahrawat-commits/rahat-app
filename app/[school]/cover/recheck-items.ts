/**
 * The cards Rahat raised because the calendar changed under a cover
 * (docs/recheck.md), as items in "Waiting for you" and the bell for whoever
 * arranges the cover: "Call off Ms Rao's substitution for Period 4, Maths, 4-A on
 * Friday 27 November?" while the day is closed, "Put … back?" once the
 * closure is taken back. Each is due on the cover's day and is answered in
 * place (WaitingItem.recheck), never cleared by hand.
 *
 * Pure: no Supabase, no React.
 */

import type { Terms } from "@/lib/terms";
import type { WaitingItem } from "@/lib/waiting/items";
import { coverCopy, listSaid, whenSaid } from "./copy";

/** An open card, with its cover in words (./recheck-read.ts). */
export type RecheckCardView = {
  id: string;
  step: "call_off" | "put_back";
  onDate: string;
  /** The day it was raised, in India. */
  raisedOn: string;
  /** Who covers (or covered) the lesson, and whose lesson it is. */
  substitute: string;
  teacher: string;
  period: string;
  /** "Maths, 4-A". */
  lesson: string;
  /** The Sections the lesson's group draws from: "4-A". */
  sections: string[];
  /** The lesson's teacher has left the school by that day: the cover has no absence behind it (L6b). */
  teacherLeft: boolean;
};

export function recheckWaitingItems(slug: string, cards: readonly RecheckCardView[], today: string, terms: Terms): WaitingItem[] {
  const w = coverCopy(terms).recheck;
  return cards.map((c) => {
    const when = whenSaid(c.onDate, today);
    const sections = c.sections.length > 0 ? listSaid(c.sections) : w.theClass;
    return {
      key: `recheck:${c.id}`,
      what: c.step === "call_off" ? w.callOff(c.substitute, c.period, c.lesson, when) : w.putBack(c.substitute, c.period, c.lesson, when),
      detail: c.step === "call_off" ? w.callOffDetail(sections) : w.putBackDetail(c.sections.length === 1 ? sections : null, c.teacher, c.teacherLeft),
      dueOn: c.onDate,
      arrivedOn: c.raisedOn,
      arrived: null,
      urgent: false,
      href: c.onDate === today ? `/${slug}/cover` : `/${slug}/cover?on=${c.onDate}`,
      action: w.action[c.step],
      recheck: { card: c.id, step: c.step },
      fromRahat: true,
    };
  });
}
