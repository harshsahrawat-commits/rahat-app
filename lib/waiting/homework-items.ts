/**
 * A piece of homework as an item of a parent's "Waiting for you"
 * (lib/parent/waiting.ts): one for each piece, for each child (Harsh, 22
 * December 2026: "one notification for each piece of homework"). On Monday
 * Aarav's mother reads "Hindi homework for Aarav Mehta", Mrs Rao's words and
 * the day it is due, and the bell counts it from the day it was set, however
 * far ahead the due day is.
 *
 * It leaves when she clears it, alone or with Clear all (./clear-all.ts), once
 * she has handed the piece in through Rahat, or once the due day has passed;
 * the homework itself stays on the child's page.
 * There is nothing to agree to: Harsh turned down an "I know" here the same
 * day. A correction shows its new words but is the same notification, so it
 * never comes back to someone who has cleared it.
 *
 * What it reads is parent_child_homework() and parent_child_handed_in()
 * (docs/homework.md), which carry the confirmation gate and answer only the
 * child's own classes.
 *
 * Pure: no Supabase, no React.
 */

import { todayInIndia } from "@/lib/attendance/register";
import type { HomeworkRow } from "@/lib/parent/homework";
import { INFO_COPY } from "./information";
import type { WaitingItem } from "./items";

export const HOMEWORK_ITEM_COPY = {
  what: (subject: string, child: string) => `${subject} homework for ${child}`,
  /** The plain link beside it, to the child's page where the homework is. */
  open: "Homework",
} as const;

const COPY = HOMEWORK_ITEM_COPY;

/** As many characters of the teacher's words as fit the card's second line. */
const WORDS_MAX = 120;

/** The key a cleared item is remembered by: one per child and piece, so twins in one class clear their own. */
export const homeworkKey = (childId: string, homeworkId: string) => `homework:${childId}:${homeworkId}`;

/** The teacher's words on one line, cut at a word when they are long. */
function inShort(body: string): string {
  const line = body.replace(/\s+/g, " ").trim();
  if (line.length <= WORDS_MAX) return line;
  const cut = line.slice(0, WORDS_MAX + 1);
  const space = cut.lastIndexOf(" ");
  return `${space > 0 ? cut.slice(0, space) : cut.slice(0, WORDS_MAX)}…`;
}

/** One item for each piece of the child's still to be done, today's included. */
export function homeworkWaiting(child: { id: string; fullName: string }, homework: readonly HomeworkRow[], today: string): WaitingItem[] {
  return homework
    .filter((h) => h.dueOn >= today && h.handedIn === null)
    .map((h) => {
      const setOn = todayInIndia(new Date(h.setAt));
      return {
        key: homeworkKey(child.id, h.homeworkId),
        what: COPY.what(h.subject, child.fullName),
        detail: inShort(h.body),
        dueOn: h.dueOn,
        arrivedOn: setOn,
        arrived: null,
        // It counts in the bell from the day it was set, not two days before it is due.
        startsOn: setOn,
        urgent: false,
        href: `/parent/children/${encodeURIComponent(child.id)}#homework`,
        action: INFO_COPY.clear,
        clears: true,
        clearsWithAll: true,
        alsoOpens: COPY.open,
      };
    });
}
