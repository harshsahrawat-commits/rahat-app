/**
 * "Tell the parent?": the card Rahat puts in the writer's "Waiting for you"
 * when it judged a note on record to be one the child's parents might hear
 * about, but only with the writer's say (memory's idea B; decision 22, the
 * owner's answer 6a of 9 November 2026; docs/memory.md, section 8). "Aarav
 * is finding fractions hard" may be meant for colleagues only, such as the
 * physics teacher, so the writer chooses: send it as it is, put it in their
 * own words first, or decline, and the parents hear nothing.
 *
 * The card names the child and shows the note as written, and the words the
 * family would read, which Edit opens. The record of the telling (the
 * note_tellings row of migration 20261111040000) is the card's
 * `telling`; declining drops it there by itself. What was sent can't be
 * called back, so Approve says so before the tap.
 *
 * Pure, so the card in the browser draws and checks an edit with the rule
 * the server checks it with.
 */

import { z } from "zod";
import type { ChangeSpec } from "./spec";

export const TELL_PARENT_TOOL = "tell_parent";

/** The longest words the record takes for a family (note_tellings_words_check). */
export const TELL_PARENT_MAX = 2000;

export const TellParent = z.object({
  /** The telling Rahat recorded, which the writer's Send turns into a sent one. */
  telling: z.guid(),
  /** The child the note is about, by name ("Aarav Mehta"), whole: the card carries students.full_name, which has no limit, so no cap here (#1413). */
  child: z.object({ id: z.guid(), name: z.string().trim().min(1) }),
  /** The note as the writer wrote it, for colleagues. */
  note: z.string().trim().min(1).max(TELL_PARENT_MAX),
  /** What the family reads: the note's words until the writer edits them. */
  words: z.string().trim().min(1).max(TELL_PARENT_MAX),
});
export type TellParent = z.infer<typeof TellParent>;

export const TELL_PARENT_WORDS = {
  title: "Tell the parent?",
  /** The card's title for one child, imperative like every card's ("Mark 3 absent in 3-A"), since "Waiting for you" follows it with the card's first line. */
  titleFor: (child: string) => `Tell ${child}'s parents about your note`,
  yourNote: (note: string) => `Your note: ${note}`,
  theyRead: (words: string) => `They would read: ${words}`,
  field: "Message",
  hint: "Only the child's parents on Rahat see this, under For your information, with your name.",
  approve: (child: string) => `Tell ${child}'s parents now`,
  cannotUndo: "Once it is sent, it can't be called back.",
} as const;

export const tellParentChange: ChangeSpec<TellParent> = {
  tool: TELL_PARENT_TOOL,
  title: TELL_PARENT_WORDS.title,
  schema: TellParent,
  lines: (p) => [TELL_PARENT_WORDS.theyRead(p.words), TELL_PARENT_WORDS.yourNote(p.note)],
  fields: [{ key: "words", label: TELL_PARENT_WORDS.field, kind: "long", hint: TELL_PARENT_WORDS.hint }],
  approve: { label: (p) => TELL_PARENT_WORDS.approve(p.child.name), cannotUndo: TELL_PARENT_WORDS.cannotUndo },
};

/** At most 300 characters, as `rahat_steps.summary` keeps them. */
const within = (line: string) => (line.length <= 300 ? line : `${line.slice(0, 299)}…`);

/** "What Rahat did for you": "Told Aarav Mehta's parents about your note". */
export function tellParentSummary(p: Pick<TellParent, "child">): string {
  return within(`Told ${p.child.name}'s parents about your note`);
}
