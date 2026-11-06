/**
 * Reminders, for every member of staff: when the person asks Rahat to
 * remind them ("remind me to call Aarav's mother on Friday at 4 pm"), Rahat
 * sets a reminder, which at its time shows on whatever Rahat page they have
 * open and in "Waiting for you" until Done (the owner, 6 November 2026,
 * answering #622; lib/agent/changes/reminders.ts).
 *
 * It goes off once unless the words say every day, week or month. One that
 * goes off once is set as soon as the card is kept, with Undo for 30
 * minutes (CardProposal.setAtOnce); one that repeats waits for Approve.
 * With no time named it goes off at 8 am that day. A time that has passed is
 * refused, and Rahat asks for another. A reminder about a child the person
 * may write about, or that child's parent, is filed under the child, by the
 * diary's own rule (./diary.ts, childToFileUnder).
 *
 * The tool writes nothing itself: the reminder is set by the change's
 * server half, under the person's own sign-in. The reads are handed in, so
 * the tests run without a database.
 */

import { z } from "zod";
import { CARD_WAITING } from "../cards";
import { DEFAULT_AT, firstAt, reminderChange, REMINDER_WORDS_MAX, SET_REMINDER_TOOL, SetReminder } from "../changes/reminders";
import { clockInIndia, clockWords, readClock } from "../schedule";
import type { StaffToolContext } from "./context";
import { childToFileUnder, REAL_DIARY_READS, type DiaryReads } from "./diary";
import type { AnyRahatTool, RahatTool } from "./shape";

export type ReminderReads = DiaryReads & { now(): Date };

const REAL: ReminderReads = { ...REAL_DIARY_READS, now: () => new Date() };

/** How long ago a time may be and still set (rahat_set_reminder allows five minutes): "remind me now". */
const SLACK_MS = 4 * 60_000;

type Input = { words: string; on: string | null; at: string | null; repeats: "daily" | "weekly" | "monthly" | null; child: string | null };

export function reminderTools(ctx: StaffToolContext, reads: ReminderReads = REAL): AnyRahatTool[] {
  const setReminder: RahatTool<Input> = {
    name: SET_REMINDER_TOOL,
    does: "draft",
    description:
      "Sets a reminder for the person: at its time it shows on whatever Rahat page they have open, and in Waiting for you, until they press Done. Use it whenever they ask Rahat to remind them of something (\"remind me to call Aarav's mother on Friday at 4 pm\"). Give the day as YYYY-MM-DD (null for today) and the time as they said it (null when they named none: it then goes off at 8 am that day). It goes off once unless their words say every day, every week or every month: then give repeats, and it starts on the day given. When the words are about a child, or a child's parent, give that child's name in child, as the person wrote it; when it answers that more than one child fits, ask which. A reminder that goes off once is set as soon as you call this, with Undo on its card for 30 minutes; one that repeats shows a card that waits for Approve, Edit or Decline. Write the words short, as the person would write them, in English, without the time.",
    input: z.object({
      words: z.string().min(1).max(REMINDER_WORDS_MAX).describe("What to remind them of, in their own voice, without the day or time (\"Call Aarav's mother\")"),
      on: z.iso.date().nullable().describe("The day it first goes off, YYYY-MM-DD; null for today"),
      at: z.string().trim().min(1).max(20).nullable().describe("The time of day as the person said it (\"4 pm\", \"16:00\"); null when they named none"),
      repeats: z.enum(["daily", "weekly", "monthly"]).nullable().describe("Only when their words say every day, every week or every month; null for once"),
      child: z
        .string()
        .trim()
        .min(1)
        .max(80)
        .nullable()
        .describe("The child it is about, or whose parent it is about, by name or admission number as the person wrote it; null when it is about no child"),
    }),
    async run(input) {
      const on = input.on ?? ctx.today;
      const at = input.at === null ? DEFAULT_AT : input.at;
      const clock = readClock(at);
      if (!clock) return { output: { notProposed: `"${at}" is not a time of day Rahat can read. Ask the person for one, such as 4 pm or 7:30 am.` }, line: "Which time?" };
      const checked = SetReminder.safeParse({ words: input.words, on, at: clockWords(clock), repeats: input.repeats });
      if (!checked.success) return { output: { notProposed: "Give the words, the day as YYYY-MM-DD or null, and the time or null." }, line: "Nothing to propose" };
      const when = firstAt(checked.data);
      const now = reads.now();
      if (!when || when.getTime() < now.getTime() - SLACK_MS) {
        const named = input.at === null ? `${clockWords(clock)}, the time a reminder takes when none is named,` : clockWords(clock);
        return {
          output: { notProposed: `${named} on ${on} has passed (it is now ${clockWords(clockInIndia(now))} on ${ctx.today}). Ask the person for a time still to come.` },
          line: "The time has passed",
        };
      }

      let proposal: SetReminder = checked.data;
      let notFiled: string | undefined;
      if (input.child) {
        const filed = await childToFileUnder(ctx, reads, input.child, "reminder");
        if (!filed.ok) return filed.outcome;
        if (filed.child) proposal = { ...proposal, ...filed.child };
        notFiled = filed.notFiled;
      }
      return {
        // A reminder set at once has this replaced by what came of it (../socket.ts).
        output: { waiting: CARD_WAITING, ...(notFiled ? { notFiled } : {}) },
        line: proposal.repeats ? "Card waiting: set a repeating reminder" : "Reminder to set",
        card: { tool: SET_REMINDER_TOOL, title: reminderChange.title, proposal, cannotUndo: false, setAtOnce: proposal.repeats === null },
      };
    },
  };
  return [setReminder];
}
