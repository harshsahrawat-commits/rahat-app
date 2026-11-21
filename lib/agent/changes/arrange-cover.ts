/**
 * "Arrange cover" from the Rahat bar (docs/timetable.md, "From the Rahat
 * bar"; the owner's timetable decisions of 15 November 2026, "Rahat
 * suggests, the in-charge confirms in one tap, nothing goes out
 * unconfirmed"): whoever arranges cover asks Rahat to cover a day's periods,
 * and Rahat proposes a cover for each period that needs one in the Classes
 * they arrange for, as the Cover page suggests it, or the colleague they
 * named for it. Approve is the Cover page's "Confirm covers": all or
 * nothing, through confirm_cover().
 *
 * The card names each period with its lesson, whose it is, who covers it and
 * how, with Rahat's one-line reason for its own suggestion as the page shows
 * it, and the periods it leaves for the Cover page because nobody is free
 * within the school's cover rules. Edit changes nothing: another choice is
 * another question to Rahat, or the Cover page.
 *
 * It cannot be undone from the bar: each teacher sees their cover on their
 * calendar at once, and a cover is called off on the Cover page, one by one,
 * as there (the card says so before the tap).
 *
 * Pure, so the card in the browser draws with the same rule the server
 * checks it with.
 */

import { z } from "zod";
import { coverCopy } from "@/app/[school]/cover/copy";
import { DEFAULT_TERMS } from "@/lib/terms";
import type { ChangeSpec } from "./spec";

export const ARRANGE_COVER_TOOL = "arrange_cover";

/** The most covers one card holds: the Cover page's own call takes 200, a day's absences far fewer. */
export const COVERS_ON_A_CARD = 40;

const C = coverCopy(DEFAULT_TERMS);

export const ArrangeCover = z.object({
  /** The day, YYYY-MM-DD. */
  day: z.iso.date(),
  /** The day in the card's words: "Tuesday, 17 November 2026". */
  when: z.string().trim().min(1).max(100),
  /** One cover for each period on the card, each lesson once, with the line the card reads for it. */
  covers: z
    .array(
      z.object({
        lessonId: z.guid(),
        kind: z.enum(["substitute", "supervision"]),
        staffId: z.guid(),
        line: z.string().trim().min(1).max(400),
        /** The cover that stood for a colleague who has since left the school, which this one replaces; null when none stood. */
        was: z.guid().nullable().optional(),
      }),
    )
    .min(1)
    .max(COVERS_ON_A_CARD)
    .refine((cs) => new Set(cs.map((c) => c.lessonId)).size === cs.length, "Each lesson once."),
  /** The periods needing cover that the card leaves for the Cover page, a line each. */
  left: z.array(z.string().trim().min(1).max(400)).max(COVERS_ON_A_CARD),
  /**
   * The time ("HH:MM", India) the first of the card's periods ends; once it
   * has passed on the card's day the card is out of date and confirms
   * nothing, as the Cover page refuses a period that is over.
   */
  overAt: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .nullable()
    .optional(),
});
export type ArrangeCover = z.infer<typeof ArrangeCover>;

export const ARRANGE_CARD_WORDS = {
  title: "Arrange substitutions",
  /** "Period 2, English, 3-A, Mrs Sharma's: Tarun Mehta teaches it (substitute)." */
  cover: (period: string, lesson: string, teacher: string, name: string, kind: "substitute" | "supervision") =>
    `${period}, ${lesson}, ${teacher}'s: ${name} ${kind === "substitute" ? "teaches it (substitute)" : "sits with the class (supervision)"}.`,
  /** Beside a colleague who already has as many covers that day as Rahat would suggest. */
  full: (n: number) => ` Already has ${C.choose.full(n)}.`,
  /** A period nobody is free for within the rules, left for the Cover page. */
  left: (period: string, lesson: string, teacher: string) =>
    `${period}, ${lesson}, ${teacher}'s: nobody is free within the school's substitution rules. Choose someone on the Substitution page, or name them to Rahat.`,
  /** A period whose suggestion the person put on another lesson then. */
  moved: (period: string, lesson: string, teacher: string, name: string, other: string) =>
    `${period}, ${lesson}, ${teacher}'s: Rahat suggested ${name}, whom you chose for ${other}. Choose someone on the Substitution page, or name them to Rahat.`,
  /** Beside a cover that replaces one by a colleague who has left. */
  replaces: (name: string) => ` ${name} has left the school.`,
  told: "Each teacher sees their substitution on their calendar at once.",
  cannotUndo: "Each teacher sees their substitution at once, so it can't be undone here. You can call a substitution off on the Substitution page.",
} as const;

export const arrangeCoverChange: ChangeSpec<ArrangeCover> = {
  tool: ARRANGE_COVER_TOOL,
  title: ARRANGE_CARD_WORDS.title,
  schema: ArrangeCover,
  lines: (p) => [p.when, ...p.covers.map((c) => c.line), ...p.left, ARRANGE_CARD_WORDS.told],
  fields: [],
  // The Cover page's own button, "Confirm 3 covers".
  approve: { label: (p) => C.confirm.button(p.covers.length), cannotUndo: ARRANGE_CARD_WORDS.cannotUndo },
};

/** The line "What Rahat did for you" keeps for it (`rahat_steps.summary`, at most 300 characters). */
export function arrangeSummary(p: Pick<ArrangeCover, "when" | "covers">): string {
  const n = p.covers.length;
  return `Confirmed ${n === 1 ? "1 substitution" : `${n} substitutions`} for ${p.when}`;
}
