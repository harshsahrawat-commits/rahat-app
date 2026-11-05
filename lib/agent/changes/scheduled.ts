/**
 * Scheduled tasks (the Rahat bar, step 16; docs/rahat-bar.md, decision 17):
 * "Every Friday at 3 pm, tell me whose marks are still missing" becomes a
 * card, "Schedule it", that reads its name, what Rahat does each time and
 * when, and that it is skipped when the school is closed. Once approved,
 * Rahat keeps the task and runs it at its time; its answer waits on the
 * person's home page, tagged "From Rahat".
 *
 * Undo, for 30 minutes, takes the task away while it has not run, and stops
 * it once it has (a run already made stays in Your chats).
 *
 * A task can follow one of the person's skills ("every Friday at 3 pm, do my
 * Friday absences"): the card names the skill, and each run takes the
 * skill's version in use at that moment, so a change to its steps reaches
 * the schedule (docs/rahat-bar.md, section 7). Once the skill is no
 * longer in use, the task stops at its next time instead of running.
 *
 * Stopping a task is its own card, for good: a stopped task can't be started
 * again, so the card says it cannot be undone. The person can ask for a new
 * one.
 *
 * Pure, so the card in the browser draws and checks an edit with the same
 * rule the server checks it with (./scheduled-run.ts holds the server's
 * half).
 */

import { z } from "zod";
import { DAY_NAMES, readClock, TASK_DAYS, whenWords, weekdaysOf, type TaskDay } from "../schedule";
import { SKILL_NAME_MAX } from "../skills";
import type { ChangeField, ChangeSpec } from "./spec";

export const SCHEDULE_TOOL = "schedule_task";
export const STOP_TASK_TOOL = "stop_scheduled_task";

/** A task's name on the scheduled tasks page ("Friday marks"); rahat_scheduled_tasks allows 120. */
export const TASK_TITLE_MAX = 80;
/** What Rahat does each time, in the person's words; the table allows 2000, and the bar's question 4000. */
export const TASK_WORDS_MAX = 1000;

const Days = z.object(Object.fromEntries(TASK_DAYS.map((d) => [d, z.boolean()])) as Record<TaskDay, z.ZodBoolean>);

/** The skill a task follows, as the card names it; the server checks it is still one the person can use. */
export const TaskSkill = z.object({ id: z.guid(), name: z.string().trim().min(1).max(SKILL_NAME_MAX) });
export type TaskSkill = z.infer<typeof TaskSkill>;

export const ScheduleTask = z
  .object({
    title: z.string().trim().min(1).max(TASK_TITLE_MAX),
    words: z.string().trim().min(1).max(TASK_WORDS_MAX),
    /** The days of a weekly task, Monday to Saturday; null for a task on one date. */
    days: Days.nullable(),
    onDate: z.iso.date().nullable(),
    /** The time as the person reads it ("3 pm"); Edit takes any way of writing one ("15:00", "3.30pm"). */
    at: z
      .string()
      .trim()
      .min(1)
      .max(20)
      .refine((s) => readClock(s) !== null, "A time of day, such as 3 pm or 7:30 am."),
    /** The skill each run follows; left out for a task that follows none. Edit does not change it. */
    skill: TaskSkill.optional(),
  })
  .refine((p) => (p.days === null) !== (p.onDate === null), "Either days of the week or one date.")
  .refine((p) => p.days === null || TASK_DAYS.some((d) => p.days![d]), "At least one day of the week.");
export type ScheduleTask = z.infer<typeof ScheduleTask>;

/** The task's days, date and time, as the weekdays and at_time columns keep them. */
export function taskWhen(p: Pick<ScheduleTask, "days" | "onDate" | "at">): { weekdays: number[]; onDate: string | null; at: string } {
  return { weekdays: p.days ? weekdaysOf(p.days) : [], onDate: p.onDate, at: readClock(p.at) ?? p.at };
}

export const SCHEDULE_WORDS = {
  skipped: "Skipped on days the school is closed",
  answer: "Its answer waits on your home page, tagged From Rahat",
  follows: (name: string) => `Follows the skill "${name}"`,
} as const;

const scheduleFields = (p: ScheduleTask): readonly ChangeField[] => [
  { key: "title", label: "Its name", kind: "text", hint: "As it shows on your scheduled tasks, such as Friday marks." },
  { key: "words", label: "What Rahat does each time", kind: "long" },
  ...(p.days !== null
    ? TASK_DAYS.map((d): ChangeField => ({ key: `days.${d}`, label: DAY_NAMES[d], kind: "check" }))
    : [{ key: "onDate", label: "On", kind: "date" } satisfies ChangeField]),
  { key: "at", label: "At", kind: "text", hint: "A time of day, such as 3 pm or 7:30 am." },
];

export const scheduleChange: ChangeSpec<ScheduleTask> = {
  tool: SCHEDULE_TOOL,
  title: "Schedule it",
  schema: ScheduleTask,
  lines: (p) => [
    `"${p.title}"`,
    whenWords(taskWhen(p)),
    p.words,
    ...(p.skill ? [SCHEDULE_WORDS.follows(p.skill.name)] : []),
    SCHEDULE_WORDS.skipped,
    SCHEDULE_WORDS.answer,
  ],
  fields: scheduleFields,
};

/** Stop one of the person's scheduled tasks, for good. */
export const StopTask = z.object({
  taskId: z.guid(),
  title: z.string().min(1).max(200),
  /** When it runs, in words, as the card shows it. */
  when: z.string().min(1).max(200),
});
export type StopTask = z.infer<typeof StopTask>;

export const stopTaskChange: ChangeSpec<StopTask> = {
  tool: STOP_TASK_TOOL,
  title: "Stop a scheduled task",
  schema: StopTask,
  lines: (p) => [`"${p.title}"`, p.when, "Rahat won't run it again; you can ask for a new one"],
  fields: [],
};

const shortTitle = (title: string) => (title.length <= 200 ? title : `${title.slice(0, 199)}…`);

/** The line "What Rahat did for you" keeps for each (`rahat_steps.summary`, at most 300 characters). */
export const taskSummary = {
  scheduled: (title: string, when: string) => `Scheduled ${shortTitle(title)}: ${when.charAt(0).toLowerCase()}${when.slice(1)}`.slice(0, 300),
  stopped: (title: string) => `Stopped the scheduled task ${shortTitle(title)}`,
};

export const SCHEDULED_CHANGES = [scheduleChange, stopTaskChange] as const;
