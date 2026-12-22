/**
 * Running a member of staff's due scheduled tasks when they next open Rahat
 * (the Rahat bar, step 16b; docs/rahat-bar.md, decision 5, "prepare on
 * arrival"): until "while I'm gone" exists, and whenever its switch is off,
 * Rahat does a task's work the first time the person is in Rahat after the
 * task's time. POST /api/rahat/due calls this once per visit.
 *
 * For each of the person's tasks whose next run has come:
 *   - Claim it first. Its next run moves on only while it still holds the
 *     moment read (a compare-and-set by Rahat's server), so two tabs, or two
 *     pages opened at once, never run it twice.
 *   - A task missed several times runs once, for the latest; a task on one
 *     date runs once and is then stopped. A run is skipped when none of the
 *     task's days since it fell due had the school open (the calendar may
 *     have closed the day since the task was kept).
 *   - A task that follows a skill no longer in use (the person stopped it,
 *     or the admin stopped the school's) is stopped instead of run: its
 *     job was the skill's. A school skill that came with a line of School
 *     rules is still in use while the admin has the line out, or has it for
 *     other people, so its task only moves on to its next time without a
 *     run, and runs again once the person reads the line again.
 *   - Run it as a question the person asked, under their own sign-in, with
 *     the task's words, in a new chat named after the task, marked as
 *     prepared on arrival and tied to the task (socket.ts), following the
 *     version of its skill in use at that moment, if it has one. Its request key
 *     is made from the task and the moment it fell due, so the same due run
 *     starts once whatever happens.
 *   - Record it on the task: when it ran last, and the run.
 * Runs on arrival ignore the quiet hours, because the person is there.
 *
 * Rahat's clock uses the same rule for a person who is away, with "Let Rahat
 * work while I'm gone" on (step 17b; lib/agent/away.ts): one task at a time,
 * marked as prepared while they were away, and keeping the quiet hours. A
 * task due inside them (the admin moved them over its time after it was
 * kept) is held to their end, without a run, and the clock runs it then.
 *
 * Its answer reaches the home page as "For your information", tagged "From
 * Rahat" (lib/waiting/rahat-task-items.ts); a card it proposed waits in
 * "Waiting for you" as any card does.
 *
 * The reads, writes and the run are handed in, so the tests run without a
 * database or a model.
 */

import { createHash } from "node:crypto";
import { nextRun, quietEndAfter, type ScheduleRules } from "./schedule";

/** One of the person's tasks whose time has come, as their own read finds it. */
export type DueTask = {
  id: string;
  title: string;
  words: string;
  weekdays: readonly number[];
  onDate: string | null;
  /** "15:30", Indian time. */
  at: string;
  /** The moment it fell due, exactly as stored: the claim compares against it. */
  nextRunAt: string;
  /** The skill each run follows, or null. */
  skillId: string | null;
};

export type DueDeps = {
  /** The person's own tasks that are due now and not stopped, the earliest first. */
  due(now: Date): Promise<DueTask[]>;
  rules(): Promise<ScheduleRules>;
  /**
   * Moves the task's next run on, only while it still holds `was` and is not
   * stopped; `stop` ends a task on one date. False when another visit claimed it first.
   */
  claim(taskId: string, was: string, next: Date | null, stop: boolean): Promise<boolean>;
  /** Whether a skill is still one the person can use (their own in use, or the school's approved). */
  skillInUse(skillId: string): Promise<boolean>;
  /** For a skill they can't use: whether the school still has it in use, and it only waits for its line of School rules to be theirs again. */
  skillWaits(skillId: string): Promise<boolean>;
  /** Runs the task's words as the person's question; answers the run's id, or null when none started. */
  run(task: DueTask, requestKey: string): Promise<string | null>;
  /** Keeps the run on the task: when it ran last, and which run. */
  ran(taskId: string, runId: string, at: Date): Promise<void>;
  now(): Date;
};

/** The most due tasks one visit runs; any more wait for the next visit. */
export const MAX_DUE_RUNS = 3;

/** A uuid made from words, the same each time: the request key of a run Rahat starts by itself, so it starts once. */
export function keyFrom(seed: string): string {
  const hex = createHash("sha256").update(seed).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${((parseInt(hex[16]!, 16) & 0x3) | 0x8).toString(16)}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** The request key of a task's run for the moment it fell due: a uuid made from both, the same each time. */
export function dueRunKey(taskId: string, dueAt: string): string {
  return keyFrom(`rahat-scheduled-run:${taskId}:${new Date(dueAt).toISOString()}`);
}

/**
 * What one visit (or one call of the clock) did: how many tasks ran, how
 * many were moved on without a run, and how many the clock held to the end
 * of the quiet hours.
 */
export type DueOutcome = { ran: number; skipped: number; held: number };

/** On arrival (the person is there), or while they are away (Rahat's clock, which keeps the quiet hours). */
export type DueMode = "on_arrival" | "while_away";

export async function runDue(deps: DueDeps, mode: DueMode = "on_arrival"): Promise<DueOutcome> {
  const now = deps.now();
  const due = (await deps.due(now)).slice(0, MAX_DUE_RUNS);
  if (due.length === 0) return { ran: 0, skipped: 0, held: 0 };
  const rules = await deps.rules();
  let ran = 0;
  let skipped = 0;
  let held = 0;
  const quietEnd = mode === "while_away" ? quietEndAfter(now, rules.quiet) : null;
  for (const task of due) {
    const when = { weekdays: task.weekdays, onDate: task.onDate, at: task.at };
    const once = task.onDate !== null;
    // A task whose skill is no longer in use is stopped, not run, also inside quiet hours; one whose skill only waits
    // for its line of School rules moves on, unless it was for one date.
    if (task.skillId !== null && !(await deps.skillInUse(task.skillId))) {
      const over = once || !(await deps.skillWaits(task.skillId));
      if (await deps.claim(task.id, task.nextRunAt, over ? null : nextRun(now, when, rules), over)) skipped += 1;
      continue;
    }
    if (quietEnd !== null) {
      if (await deps.claim(task.id, task.nextRunAt, quietEnd, false)) held += 1;
      continue;
    }
    // Did one of its days come, with the school open, between falling due and now?
    // Quiet hours do not hold back a run on arrival.
    const open = { closed: rules.closed, quiet: null };
    // From a day before it fell due, so a time the quiet hours moved to the
    // next morning still finds its own day.
    const since = new Date(new Date(task.nextRunAt).getTime() - 86_400_000);
    const first = nextRun(since, when, open);
    const runs = first !== null && first.getTime() <= now.getTime();
    const next = once ? null : nextRun(now, when, rules);
    if (!(await deps.claim(task.id, task.nextRunAt, next, once))) continue;
    if (!runs) {
      skipped += 1;
      continue;
    }
    const runId = await deps.run(task, dueRunKey(task.id, task.nextRunAt));
    if (runId === null) continue;
    await deps.ran(task.id, runId, now);
    ran += 1;
  }
  return { ran, skipped, held };
}
