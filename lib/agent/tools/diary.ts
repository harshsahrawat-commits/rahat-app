/**
 * The diary, for every member of staff: Rahat proposes an entry in the
 * person's own diary at this school (My memory), a promise with the day it
 * is due or a note, as a card. It writes nothing itself: the card waits for
 * Approve, Edit or Decline, and only an approved version is written, under
 * the person's own sign-in (lib/agent/changes/diary.ts, ./carry-out.ts in
 * that folder).
 *
 * The register's tools, the other half of the plan's "the register and the
 * diary" (pull request 9), are in ./register.ts.
 */

import { z } from "zod";
import { CARD_WAITING } from "../cards";
import { DIARY_TOOL, diaryChange, DiaryEntry } from "../changes/diary";
import type { StaffToolContext } from "./context";
import type { AnyRahatTool, RahatTool } from "./shape";

export function diaryTools(ctx: StaffToolContext): AnyRahatTool[] {
  const addToDiary: RahatTool<{ words: string; dueOn: string | null }> = {
    name: DIARY_TOOL,
    does: "draft",
    description:
      "Proposes an entry in the person's own diary at this school, which only they read: a promise with the day it is due (\"Call Aarav's mother\", due 6 November 2026), or a note with no day. Use it when they ask Rahat to remind them of something or to note something down. It writes nothing: the person sees a card and presses Approve, Edit or Decline. Write the words short, as the person would write them, in English.",
    input: z.object({
      words: z.string().min(1).max(500).describe("What to write in the diary, in the person's own voice"),
      dueOn: z.iso.date().nullable().describe("The day it is due, YYYY-MM-DD, for a promise; null for a note"),
    }),
    async run(input) {
      const entry = DiaryEntry.safeParse(input);
      if (!entry.success) return { output: { notProposed: "Give the words to write, and a due day as YYYY-MM-DD or null." }, line: "Nothing to propose" };
      if (entry.data.dueOn !== null && entry.data.dueOn < ctx.today) {
        return { output: { notProposed: `That day has passed (today is ${ctx.today}). Ask the person which day they mean.` }, line: "The day has passed" };
      }
      return {
        output: { waiting: CARD_WAITING },
        line: "Card waiting: add to diary",
        card: { tool: DIARY_TOOL, title: diaryChange.title, proposal: entry.data, cannotUndo: false },
      };
    },
  };
  return [addToDiary];
}
