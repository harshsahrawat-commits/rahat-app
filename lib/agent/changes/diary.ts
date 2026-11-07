/**
 * Adding to the person's own diary at the school (My memory; docs/memory.md):
 * "Note that I promised to call Aarav's mother on Friday" becomes a card, "Add to your
 * diary: Call Aarav's mother. A promise, due Friday, 6 November 2026", and
 * once approved an entry like one written on My memory. A promise with a
 * date then shows in "Waiting for you" from two days before it is due, as
 * every promise does (lib/waiting/promise-items.ts). "Remind me" sets a
 * reminder instead, which goes off at a time (./reminders.ts; the owner,
 * 6 November 2026, answering #622).
 *
 * The first change Rahat can make (the Rahat bar, pull request 8), because
 * its way back is clean: Undo deletes the entry, as Delete on My memory does,
 * unless the person has changed it since.
 *
 * When the words are about a child the person may write about, or that
 * child's parent ("Call Aarav's mother"), the entry is filed under the child,
 * so it shows on the child's card in My memory, and the card says "About
 * Aarav Sharma, 4-A"; Edit can take the child off (the owner, 6 November
 * 2026, answering #622). Cards proposed before then name no child.
 */

import { z } from "zod";
import { MEMORY_MAX } from "@/lib/memory/limits";
import { dayInWords } from "../cards";
import type { ChangeField, ChangeSpec } from "./spec";

export const DIARY_TOOL = "add_to_diary";

export const DiaryEntry = z.object({
  words: z.string().trim().min(1).max(MEMORY_MAX),
  /** The day a promise is due, YYYY-MM-DD; null for a note. */
  dueOn: z.iso.date().nullable(),
  /** The child it is filed under; null or absent for none (absent on a card about no child, as on every card before 6 November 2026). */
  studentId: z.guid().nullable().optional(),
  /** That child as the card names them, "Aarav Sharma, 4-A". */
  about: z.string().trim().min(1).max(120).nullable().optional(),
});
export type DiaryEntry = z.infer<typeof DiaryEntry>;

const BASE_FIELDS: readonly ChangeField[] = [
  { key: "words", label: "What to write", kind: "text" },
  { key: "dueOn", label: "Due on", kind: "date", optional: true, hint: "Leave it empty for a note with no day it is due." },
];

/** The card's "About" line, while the entry is filed under a child. */
export const aboutLine = (p: Pick<DiaryEntry, "studentId" | "about">) => (p.studentId && p.about ? `About ${p.about}` : null);

export const diaryChange: ChangeSpec<DiaryEntry> = {
  tool: DIARY_TOOL,
  title: "Add to your diary",
  schema: DiaryEntry,
  lines: (p) => {
    const about = aboutLine(p);
    return [p.words, ...(about ? [about] : []), p.dueOn ? `A promise, due ${dayInWords(p.dueOn)}` : "A note, with no day it is due"];
  },
  fields: (p) =>
    p.studentId
      ? [
          ...BASE_FIELDS,
          {
            key: "studentId",
            label: "About",
            kind: "choice",
            optional: true,
            options: [
              { value: p.studentId, label: p.about ?? "The child Rahat found" },
              { value: "", label: "Not about a child" },
            ],
            hint: "It shows on this child's card in My memory.",
          },
        ]
      : BASE_FIELDS,
};

/** The line "What Rahat did for you" keeps for it (`rahat_steps.summary`, at most 300 characters). */
export function diarySummary(p: Pick<DiaryEntry, "words" | "dueOn">): string {
  const due = p.dueOn ? `, due ${dayInWords(p.dueOn)}` : "";
  const room = 300 - "Added to your diary: ".length - due.length;
  const words = p.words.replace(/\s+/g, " ").trim();
  return `Added to your diary: ${words.length <= room ? words : `${words.slice(0, room - 1).trimEnd()}…`}${due}`;
}
