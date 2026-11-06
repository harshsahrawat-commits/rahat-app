/**
 * A reminder Rahat sets for the person (the owner, 6 November 2026,
 * answering #622): "Remind me to call Aarav's mother on Friday at 4 pm"
 * becomes a reminder that, at its time, shows across the top of whatever
 * Rahat page is open and in "Waiting for you" until Done
 * (lib/reminders/view.ts). A diary promise stays what it was: a day, no time.
 *
 * A reminder goes off once unless the person's words say daily, weekly or
 * monthly. One that goes off once is set at once: the card shows it done,
 * with Undo for 30 minutes (CardProposal.setAtOnce, ../socket.ts). One that
 * repeats waits for Approve first. With no time named it goes off at 8 am
 * that day, and it shows only from its own time.
 *
 * When the words are about a child the person may write about, or that
 * child's parent, it is filed under the child, as a diary entry is, and the
 * card says "About Aarav Sharma, 4-A"; Edit can take the child off.
 *
 * Pure, so the card in the browser draws and checks an edit with the same
 * rule the server checks it with (./reminders-run.ts holds the server's
 * half).
 */

import { z } from "zod";
import { reminderWhen } from "@/lib/reminders/view";
import { dateWords, inIndia, readClock } from "../schedule";
import { aboutLine } from "./diary";
import type { ChangeField, ChangeSpec } from "./spec";

export const SET_REMINDER_TOOL = "set_reminder";

/** The most a reminder says; rahat_reminders allows 500. */
export const REMINDER_WORDS_MAX = 500;

/** The time a reminder goes off when the person named none (the owner, 6 November 2026). */
export const DEFAULT_AT = "8 am";

export const SetReminder = z.object({
  words: z.string().trim().min(1).max(REMINDER_WORDS_MAX),
  /** The day it first goes off, YYYY-MM-DD in India. */
  on: z.iso.date(),
  /** Its time as the person reads it ("4 pm"); Edit takes any way of writing one ("16:00", "4.30pm"). */
  at: z
    .string()
    .trim()
    .min(1)
    .max(20)
    .refine((s) => readClock(s) !== null, "A time of day, such as 4 pm or 7:30 am."),
  /** Once (null), or every day, week or month from the first time. */
  repeats: z.enum(["daily", "weekly", "monthly"]).nullable(),
  /** The child it is filed under; null or absent for none. */
  studentId: z.guid().nullable().optional(),
  /** That child as the card names them, "Aarav Sharma, 4-A". */
  about: z.string().trim().min(1).max(120).nullable().optional(),
});
export type SetReminder = z.infer<typeof SetReminder>;

/** The moment it first goes off, from its day and time in India; null when the time is not one. */
export function firstAt(p: Pick<SetReminder, "on" | "at">): Date | null {
  const clock = readClock(p.at);
  if (!clock) return null;
  const at = inIndia(p.on, clock);
  return Number.isNaN(at.getTime()) ? null : at;
}

/** When it goes off, in words: "On Friday, 6 November 2026 at 4 pm", "Every Friday at 4 pm, from Friday, 6 November 2026". */
export function reminderWhenWords(p: Pick<SetReminder, "on" | "at" | "repeats">): string {
  const at = firstAt(p);
  if (!at) return `On ${dateWords(p.on)} at ${p.at}`;
  const when = reminderWhen({ firstAt: at.toISOString(), repeats: p.repeats });
  return p.repeats ? `${when}, from ${dateWords(p.on)}` : `On ${when}`;
}

export const REMINDER_CARD_WORDS = {
  title: "Set a reminder",
  shows: "At its time it shows on any Rahat page you have open, and in Waiting for you, until you press Done",
  repeatOptions: [
    { value: "", label: "Once" },
    { value: "daily", label: "Every day" },
    { value: "weekly", label: "Every week" },
    { value: "monthly", label: "Every month" },
  ],
} as const;

const BASE_FIELDS: readonly ChangeField[] = [
  { key: "words", label: "Remind you to", kind: "text" },
  { key: "on", label: "On", kind: "date" },
  { key: "at", label: "At", kind: "text", hint: "A time of day, such as 4 pm or 7:30 am." },
  { key: "repeats", label: "How often", kind: "choice", optional: true, options: REMINDER_CARD_WORDS.repeatOptions },
];

export const reminderChange: ChangeSpec<SetReminder> = {
  tool: SET_REMINDER_TOOL,
  title: REMINDER_CARD_WORDS.title,
  schema: SetReminder,
  lines: (p) => {
    const about = aboutLine(p);
    return [p.words, ...(about ? [about] : []), reminderWhenWords(p), REMINDER_CARD_WORDS.shows];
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
            hint: "The reminder is filed under this child.",
          },
        ]
      : BASE_FIELDS,
};

/** The line "What Rahat did for you" keeps for it (`rahat_steps.summary`, at most 300 characters). */
export function reminderSummary(p: Pick<SetReminder, "words" | "on" | "at" | "repeats">): string {
  const when = `, ${reminderWhenWords(p).replace(/^(Every|On)/, (w) => w.toLowerCase())}`;
  const room = 300 - "Set a reminder: ".length - when.length;
  const words = p.words.replace(/\s+/g, " ").trim();
  return `Set a reminder: ${words.length <= room ? words : `${words.slice(0, room - 1).trimEnd()}…`}${when}`;
}
