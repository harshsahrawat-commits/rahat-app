/**
 * Scheduled tasks, for every member of staff (the Rahat bar, step 16; the
 * agent plan, decision 17): the person's scheduled tasks, a "Schedule it"
 * card for a new one ("every Friday at 3 pm, tell me whose marks are still
 * missing") and a card to stop one.
 *
 * Each time a task is due, Rahat asks itself the task's words as the person,
 * in a new chat named after the task, and its answer waits on their home
 * page tagged "From Rahat" (step 16b). Tasks run only on days the whole
 * school is open and never start inside the school's quiet hours, so a time
 * inside them, a day the school is closed and a date that has passed are
 * refused here, before any card, with what to do instead.
 *
 * The reads are the person's own (lib/agent/scheduled-read.ts). The cards
 * write nothing: the task is kept, or stopped, only once they approve
 * (lib/agent/changes/scheduled.ts and scheduled-run.ts).
 */

import { z } from "zod";
import { CARD_WAITING } from "../cards";
import { SCHEDULE_TOOL, scheduleChange, STOP_TASK_TOOL, stopTaskChange, TASK_TITLE_MAX, TASK_WORDS_MAX, type ScheduleTask } from "../changes/scheduled";
import { clockWords, insideQuiet, nextRun, readClock, runWords, TASK_DAYS, whenWords, type TaskDay } from "../schedule";
import { MAX_RUNNING_TASKS, readScheduledTasks, readScheduleRules, type FoundTask, type ScheduleFacts } from "../scheduled-read";
import type { StaffToolContext } from "./context";
import type { AnyRahatTool, RahatTool } from "./shape";

/** What the tools read, handed in so the tests run without a database. */
export type ScheduledReads = {
  /** The person's own user, from their sign-in. */
  me(ctx: StaffToolContext): Promise<string | null>;
  tasks(ctx: StaffToolContext, userId: string): Promise<FoundTask[]>;
  rules(ctx: StaffToolContext): Promise<ScheduleFacts>;
  now(): Date;
};

const REAL_READS: ScheduledReads = {
  async me(ctx) {
    const {
      data: { user },
    } = await ctx.db.auth.getUser();
    return user?.id ?? null;
  },
  tasks: (ctx, userId) => readScheduledTasks(ctx.db, ctx.schoolId, userId),
  rules: (ctx) => readScheduleRules(ctx.db, ctx.schoolId),
  now: () => new Date(),
};

/** The days the model names, Monday to Sunday; Sunday is refused, since the school is never open on one by its own week. */
const WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;
const DAY_KEY: Record<Exclude<(typeof WEEKDAYS)[number], "sunday">, TaskDay> = {
  monday: "mon",
  tuesday: "tue",
  wednesday: "wed",
  thursday: "thu",
  friday: "fri",
  saturday: "sat",
};

const sameTitle = (a: string, b: string) => a.trim().replace(/\s+/g, " ").toLowerCase() === b.trim().replace(/\s+/g, " ").toLowerCase();

/** A task as the model reads it. */
function shown(t: FoundTask) {
  return {
    title: t.title,
    asks: t.words,
    when: whenWords(t),
    status: t.stoppedAt === null ? "running" : "stopped",
    nextRun: t.nextRunAt ? runWords(new Date(t.nextRunAt)) : null,
    lastRun: t.lastRunAt ? runWords(new Date(t.lastRunAt)) : null,
  };
}

export function scheduledTools(ctx: StaffToolContext, reads: ScheduledReads = REAL_READS): AnyRahatTool[] {
  const myTasks: RahatTool<Record<string, never>> = {
    name: "my_scheduled_tasks",
    does: "read",
    description:
      "Lists the person's scheduled tasks: what Rahat does each time, when, the next and the last run, and whether each is running or stopped. Use it when they ask what Rahat does for them on a schedule, or before stopping one.",
    input: z.object({}),
    async run() {
      const userId = await reads.me(ctx);
      if (!userId) return { output: { notFound: "The person is not signed in." }, line: "Not signed in" };
      const tasks = await reads.tasks(ctx, userId);
      if (tasks.length === 0) return { output: { tasks: [], note: "The person has no scheduled tasks. They can ask for one: \"every Friday at 3 pm, tell me whose marks are still missing\"." }, line: "No scheduled tasks" };
      return { output: { tasks: tasks.map(shown) }, line: `${tasks.length} scheduled task${tasks.length === 1 ? "" : "s"}` };
    },
  };

  const schedule: RahatTool<{ title: string; words: string; days: (typeof WEEKDAYS)[number][]; onDate: string | null; at: string }> = {
    name: SCHEDULE_TOOL,
    does: "draft",
    description:
      "Proposes a scheduled task: something Rahat does for the person by itself at a time, every week on given days (\"every Friday at 3 pm, tell me whose marks are still missing\") or once on a date. Each time, Rahat asks itself the task's words as the person and puts the answer on their home page; a change it proposes waits for their Approve as a card. Write the words as the person would ask it at that moment, without the time (\"Tell me which of my tests still have missing marks\"). Name it in two to four words (\"Friday marks\"). Give days of the week, or one date, never both. It runs only on days the school is open and never inside the school's quiet hours. Not for a reminder to do something themselves: that goes in their diary. It writes nothing: the person sees a card and presses Approve, Edit or Decline.",
    input: z.object({
      title: z.string().min(1).max(TASK_TITLE_MAX).describe("Its name, two to four words: \"Friday marks\""),
      words: z.string().min(1).max(TASK_WORDS_MAX).describe("What Rahat asks itself each time, as the person would ask it, without the time"),
      days: z.array(z.enum(WEEKDAYS)).max(7).describe("The days of the week it runs on; empty for a task on one date"),
      onDate: z.string().nullable().describe("The one date it runs on, YYYY-MM-DD; null for a weekly task"),
      at: z.string().min(1).max(20).describe("The time of day, as the person said it: \"3 pm\", \"7:30 am\", \"15:00\""),
    }),
    async run(input) {
      const title = input.title.trim().replace(/\s+/g, " ");
      const words = input.words.trim();
      const days = [...new Set(input.days)];
      const once = input.onDate !== null && input.onDate.trim() !== "";
      if ((days.length > 0) === once) return { output: { notProposed: "Give the days of the week it runs on, or one date, not both." }, line: "Days or a date" };
      if (days.includes("sunday")) {
        return { output: { notProposed: "Rahat runs scheduled tasks only on days the school is open, so never on a Sunday. Ask the person for another day." }, line: "Not on Sundays" };
      }
      const at = readClock(input.at);
      if (!at) return { output: { notProposed: `"${input.at}" is not a time of day. Ask the person for one, such as 3 pm or 7:30 am.` }, line: "Not a time" };
      const onDate = once ? input.onDate!.trim() : null;
      const proposal: ScheduleTask = {
        title,
        words,
        days: once ? null : (Object.fromEntries(TASK_DAYS.map((d) => [d, days.some((n) => n !== "sunday" && DAY_KEY[n] === d)])) as Record<TaskDay, boolean>),
        onDate,
        at: clockWords(at),
      };
      if (!scheduleChange.schema.safeParse(proposal).success) {
        return { output: { notProposed: `Give a name of at most ${TASK_TITLE_MAX} characters, the words of at most ${TASK_WORDS_MAX}, and a date as YYYY-MM-DD.` }, line: "Nothing to propose" };
      }

      const userId = await reads.me(ctx);
      if (!userId) return { output: { notProposed: "The person is not signed in." }, line: "Not signed in" };
      const [rules, tasks] = await Promise.all([reads.rules(ctx), reads.tasks(ctx, userId)]);
      if (rules.quiet && insideQuiet(at, rules.quiet)) {
        return {
          output: { notProposed: `${clockWords(at)} is inside the school's quiet hours, ${clockWords(rules.quiet.from)} to ${clockWords(rules.quiet.to)}, when Rahat starts no work. Ask the person for another time.` },
          line: "Inside quiet hours",
        };
      }
      if (onDate !== null && rules.closed(onDate)) {
        const why = rules.why(onDate);
        return { output: { notProposed: `The school is closed on ${onDate}${why ? ` (${why})` : ""}, and Rahat runs scheduled tasks only on days it is open. Ask the person for another day.` }, line: "School closed that day" };
      }
      const running = tasks.filter((t) => t.stoppedAt === null);
      if (running.length >= MAX_RUNNING_TASKS) {
        return { output: { notProposed: `The person already has ${MAX_RUNNING_TASKS} scheduled tasks running, the most Rahat keeps. They can stop one first.` }, line: "Too many tasks" };
      }
      const taken = running.find((t) => sameTitle(t.title, title));
      if (taken) return { output: { notProposed: `The person already has a scheduled task called "${taken.title}". Ask them for another name, or whether to stop that one.` }, line: "Name in use" };
      const first = nextRun(reads.now(), { weekdays: once ? [] : days.map((n) => WEEKDAYS.indexOf(n) + 1), onDate, at }, rules);
      if (!first) {
        return {
          output: { notProposed: onDate !== null ? `${onDate} at ${clockWords(at)} has already passed. Ask the person for a later day or time.` : "The school isn't open on those days in the coming year, so it would never run." },
          line: onDate !== null ? "Already passed" : "Would never run",
        };
      }
      return {
        output: { waiting: CARD_WAITING, firstRun: runWords(first) },
        line: "Card waiting: schedule a task",
        card: { tool: SCHEDULE_TOOL, title: scheduleChange.title, proposal, cannotUndo: false },
      };
    },
  };

  const stop: RahatTool<{ title: string }> = {
    name: STOP_TASK_TOOL,
    does: "draft",
    description:
      "Proposes stopping one of the person's scheduled tasks, for good, when they ask to stop or delete it. A stopped task can't be started again; they can ask for a new one. It writes nothing: the person sees a card that says it cannot be undone, and presses Approve or Decline.",
    input: z.object({ title: z.string().min(1).max(200).describe("The scheduled task's name") }),
    async run(input) {
      const userId = await reads.me(ctx);
      if (!userId) return { output: { notProposed: "The person is not signed in." }, line: "Not signed in" };
      const running = (await reads.tasks(ctx, userId)).filter((t) => t.stoppedAt === null);
      const task = running.find((t) => sameTitle(t.title, input.title));
      if (!task) return { output: { notFound: `No running scheduled task called "${input.title}".`, tasks: running.map((t) => t.title) }, line: "No such task" };
      return {
        output: { waiting: CARD_WAITING },
        line: "Card waiting: stop a scheduled task",
        card: { tool: STOP_TASK_TOOL, title: stopTaskChange.title, proposal: { taskId: task.id, title: task.title, when: whenWords(task) }, cannotUndo: true },
      };
    },
  };

  return [myTasks, schedule, stop];
}
