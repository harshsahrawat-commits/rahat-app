/**
 * Adding to the person's own diary at the school (My memory; docs/memory.md):
 * "Remind me to call Aarav's mother on Friday" becomes a card, "Add to your
 * diary: Call Aarav's mother. A promise, due Friday, 6 November 2026", and
 * once approved an entry like one written on My memory. A promise with a
 * date then shows in "Waiting for you" from two days before it is due, as
 * every promise does (lib/waiting/promise-items.ts).
 *
 * The first change Rahat can make (the Rahat bar, pull request 8), because
 * its way back is clean: Undo deletes the entry, as Delete on My memory does,
 * unless the person has changed it since.
 */

import { z } from "zod";
import { MEMORY_MAX } from "@/lib/memory/limits";
import { dayInWords } from "../cards";
import type { ChangeSpec } from "./spec";

export const DIARY_TOOL = "add_to_diary";

export const DiaryEntry = z.object({
  words: z.string().trim().min(1).max(MEMORY_MAX),
  /** The day a promise is due, YYYY-MM-DD; null for a note. */
  dueOn: z.iso.date().nullable(),
});
export type DiaryEntry = z.infer<typeof DiaryEntry>;

export const diaryChange: ChangeSpec<DiaryEntry> = {
  tool: DIARY_TOOL,
  title: "Add to your diary",
  schema: DiaryEntry,
  lines: (p) => [p.words, p.dueOn ? `A promise, due ${dayInWords(p.dueOn)}` : "A note, with no day it is due"],
  fields: [
    { key: "words", label: "What to write", kind: "text" },
    { key: "dueOn", label: "Due on", kind: "date", optional: true, hint: "Leave it empty for a note with no day it is due." },
  ],
};

/** The line "What Rahat did for you" keeps for it (`rahat_steps.summary`, at most 300 characters). */
export function diarySummary(p: DiaryEntry): string {
  const due = p.dueOn ? `, due ${dayInWords(p.dueOn)}` : "";
  const room = 300 - "Added to your diary: ".length - due.length;
  const words = p.words.replace(/\s+/g, " ").trim();
  return `Added to your diary: ${words.length <= room ? words : `${words.slice(0, room - 1).trimEnd()}…`}${due}`;
}
