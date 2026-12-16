/**
 * Adding to a parent's own diary at their child's school (My memory on the
 * parent side; docs/memory.md, decision 5): "Note that Aarav's fees are due
 * on Friday" becomes a card, "Add to your diary: Aarav's fees are due on
 * Friday. A note about Aarav Mehta", and once approved an entry like one the
 * parent writes in the note box on My memory.
 *
 * A parent's diary holds notes and preferences only, never a promise with a
 * day it is due (the database refuses one on the parent side), so a parent's
 * card has no day: it keeps the words, whether they are a note or something
 * the parent prefers, and which of their children it is about, if any. The
 * child is shown and kept but not edited on the card: a parent who meant
 * another child declines it and asks again.
 *
 * Its way back is the staff diary's: Undo deletes the entry, as Delete on My
 * memory does, unless the parent has changed it since (./parent-diary-run.ts).
 */

import { z } from "zod";
import { MEMORY_MAX } from "@/lib/memory/limits";
import type { ChangeSpec } from "./spec";

export const PARENT_DIARY_TOOL = "add_note_to_diary";

export const ParentNote = z.object({
  words: z.string().trim().min(1).max(MEMORY_MAX),
  /** A note, or something the parent prefers ("Call me after 5 pm"). */
  kind: z.enum(["note", "preference"]),
  /** The child it is about, one of the parent's own at this school; null for none. */
  child: z.object({ id: z.guid(), name: z.string().trim().min(1) }).nullable(), // the name as recorded, which has no limit (#1413)
});
export type ParentNote = z.infer<typeof ParentNote>;

/** "A note about Aarav Mehta", "Something you prefer". */
function kindLine(p: ParentNote): string {
  const about = p.child ? ` about ${p.child.name}` : "";
  return p.kind === "preference" ? `Something you prefer${about}` : `A note${about}`;
}

export const parentDiaryChange: ChangeSpec<ParentNote> = {
  tool: PARENT_DIARY_TOOL,
  title: "Add to your diary",
  schema: ParentNote,
  lines: (p) => [p.words, kindLine(p)],
  fields: [
    { key: "words", label: "Note", kind: "text" },
    {
      key: "kind",
      label: "Kind",
      kind: "choice",
      options: [
        { value: "note", label: "A note" },
        { value: "preference", label: "Something you prefer" },
      ],
    },
  ],
};

/** The line "What Rahat did for you" keeps for it (`rahat_steps.summary`, at most 300 characters). */
export function parentDiarySummary(p: ParentNote): string {
  const head = "Added to your diary: ";
  const words = p.words.replace(/\s+/g, " ").trim();
  const room = 300 - head.length;
  return `${head}${words.length <= room ? words : `${words.slice(0, room - 1).trimEnd()}…`}`;
}
