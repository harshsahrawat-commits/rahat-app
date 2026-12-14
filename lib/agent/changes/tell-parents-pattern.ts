/**
 * "Tell the parents?" for a pattern line: the card Rahat puts in the child's
 * Class teacher's "Waiting for you" when its nightly checks found a line about
 * how the child is doing, such as "English fell in each of Aarav's last three
 * tests: 52, 44, 38" (the memory page plan, DB4 and check 8; Harsh's answer
 * (b), 14 December 2026; docs/memory.md). A plain fact about attendance goes
 * to the family directly; this card carries a marks line, or any line while
 * the school's direct sending is closed. The Class teacher chooses: send it
 * as it is, put it in her own words first, or decline, and the parents hear
 * nothing.
 *
 * The card names the child and shows what Rahat found and the words the
 * family would read, which Edit opens. The record of the telling (the
 * pattern_tellings row of migration 20261214070000) is the card's `telling`;
 * declining drops it there by itself. What was sent can't be called back, so
 * Approve says so before the tap.
 *
 * Pure, so the card in the browser draws and checks an edit with the rule
 * the server checks it with.
 */

import { z } from "zod";
import type { ChangeSpec } from "./spec";

export const TELL_PARENTS_PATTERN_TOOL = "tell_parents_pattern";

/** The longest words the record takes for a family (pattern_tellings_words_check). */
export const TELL_PARENTS_PATTERN_MAX = 2000;

export const TellParentsPattern = z.object({
  /** The telling Rahat recorded, which the Class teacher's Send turns into a sent one. */
  telling: z.guid(),
  /** The child the line is about, by name ("Aarav Mehta"), whole: the database writes students.full_name, which has no limit, so no cap here. */
  child: z.object({ id: z.guid(), name: z.string().trim().min(1) }),
  /** The line as Rahat found it, from the child's numbers and dates. */
  line: z.string().trim().min(1).max(TELL_PARENTS_PATTERN_MAX),
  /** What the family reads: the line until the Class teacher edits it. */
  words: z.string().trim().min(1).max(TELL_PARENTS_PATTERN_MAX),
});
export type TellParentsPattern = z.infer<typeof TellParentsPattern>;

export const TELL_PARENTS_PATTERN_WORDS = {
  title: "Tell the parents?",
  theyRead: (words: string) => `They would read: ${words}`,
  found: (line: string) => `Rahat found: ${line}`,
  field: "Message",
  hint: "Only the child's parents on Rahat see this, under For your information, with your name.",
  approve: "Tell parents",
  cannotUndo: "Once it is sent, it can't be called back.",
} as const;

export const tellParentsPatternChange: ChangeSpec<TellParentsPattern> = {
  tool: TELL_PARENTS_PATTERN_TOOL,
  title: TELL_PARENTS_PATTERN_WORDS.title,
  schema: TellParentsPattern,
  lines: (p) => [TELL_PARENTS_PATTERN_WORDS.theyRead(p.words), TELL_PARENTS_PATTERN_WORDS.found(p.line)],
  fields: [{ key: "words", label: TELL_PARENTS_PATTERN_WORDS.field, kind: "long", hint: TELL_PARENTS_PATTERN_WORDS.hint }],
  approve: { label: () => TELL_PARENTS_PATTERN_WORDS.approve, cannotUndo: TELL_PARENTS_PATTERN_WORDS.cannotUndo },
};

/** At most 300 characters, as `rahat_steps.summary` keeps them. */
const within = (line: string) => (line.length <= 300 ? line : `${line.slice(0, 299)}…`);

/** "What Rahat did for you": "Told Aarav Mehta's parents what the numbers show". */
export function tellParentsPatternSummary(p: Pick<TellParentsPattern, "child">): string {
  return within(`Told ${p.child.name}'s parents what the numbers show`);
}
