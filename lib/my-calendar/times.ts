/**
 * When a person's repeating things happen inside the days My calendar shows
 * (lib/my-calendar/build.ts; the My calendar plan, pull request 1): each time
 * a reminder goes off, and each run of a scheduled task. The database keeps
 * only the next time of each (rahat_reminders.due_at, the task's
 * next_run_at), so the calendar works the later ones out by the same rules.
 *
 * A reminder's rule is rahat_reminder_next() (migration 20261106210000),
 * written again here: its first time plus whole days, weeks or months in
 * Indian time, a monthly one keeping its date where the month has it (the
 * 31st becomes the 30th in November). India keeps one clock all year, so a
 * day or a week is always the same number of hours. A task's rule is
 * nextRun() (lib/agent/schedule.ts), used as it is: its days when the
 * school is open, at its time, or at the end of the quiet hours.
 *
 * Pure: no Supabase, no React.
 */

import { nextRun, type ScheduleRules, type TaskWhen } from "@/lib/agent/schedule";
import type { FoundReminder, ReminderRepeats } from "@/lib/reminders/view";

/** India is five and a half hours ahead of UTC, all year. */
const INDIA_MS = 330 * 60_000;
const DAY_MS = 86_400_000;

/** The most times one reminder or task puts on the calendar: a month's grid of daily ones, with room. */
const MOST_TIMES = 62;

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
}

/** The first moment n months after a first time, in Indian time, on the same date or the month's last. */
function monthsOn(first: Date, n: number): Date {
  const local = new Date(first.getTime() + INDIA_MS);
  const months = local.getUTCMonth() + n;
  const year = local.getUTCFullYear() + Math.floor(months / 12);
  const month = ((months % 12) + 12) % 12;
  const date = Math.min(local.getUTCDate(), daysInMonth(year, month));
  const at = Date.UTC(year, month, date, local.getUTCHours(), local.getUTCMinutes(), local.getUTCSeconds(), local.getUTCMilliseconds());
  return new Date(at - INDIA_MS);
}

/**
 * The first time a repeating reminder goes off after a moment, as
 * rahat_reminder_next() answers it: the first time itself when it is still
 * to come.
 */
export function nextReminderTime(first: Date, repeats: ReminderRepeats, after: Date): Date {
  if (first.getTime() > after.getTime()) return first;
  if (repeats === "monthly") {
    const local = new Date(first.getTime() + INDIA_MS);
    const later = new Date(after.getTime() + INDIA_MS);
    // Straight to a month before the moment, then on, as the database counts.
    let n = Math.max(0, (later.getUTCFullYear() - local.getUTCFullYear()) * 12 + later.getUTCMonth() - local.getUTCMonth() - 1);
    for (;;) {
      const next = monthsOn(first, n);
      if (next.getTime() > after.getTime()) return next;
      n += 1;
    }
  }
  const step = repeats === "daily" ? DAY_MS : 7 * DAY_MS;
  let n = Math.floor((after.getTime() - first.getTime()) / step);
  for (;;) {
    const next = new Date(first.getTime() + n * step);
    if (next.getTime() > after.getTime()) return next;
    n += 1;
  }
}

/** How a reminder stands at one of its times: showing now, still to come, or finished. */
export type ReminderState = "due" | "set" | "done";

export type ReminderTime = { at: Date; state: ReminderState };

/**
 * The times a reminder goes off from `from` up to (not including) `to`.
 * A set reminder shows at its next time (due_at, which "In an hour" may have
 * moved), and a repeating one at every later time of its rule still to
 * come: one left showing since Monday moves on from now when Done is
 * pressed (rahat_reminder_done()), so Tuesday's time never comes. A one-off
 * that is done shows at the time it was set for, as done. A stopped one, and
 * a repeating one's times already passed, show nothing: the database keeps
 * no record of each past time, so the calendar does not guess them.
 */
export function reminderTimes(r: FoundReminder, from: Date, to: Date, now: Date): ReminderTime[] {
  if (r.stoppedAt !== null) return [];
  const inside = (at: Date) => at.getTime() >= from.getTime() && at.getTime() < to.getTime();
  if (r.dueAt === null) {
    const first = new Date(r.firstAt);
    return r.repeats === null && r.doneAt !== null && inside(first) ? [{ at: first, state: "done" }] : [];
  }
  const due = new Date(r.dueAt);
  const times: ReminderTime[] = inside(due) ? [{ at: due, state: due.getTime() <= now.getTime() ? "due" : "set" }] : [];
  if (r.repeats === null) return times;
  const first = new Date(r.firstAt);
  // The rule's times after the next one and after now, from the first day shown.
  let after = new Date(Math.max(due.getTime(), now.getTime(), from.getTime() - 1));
  for (let i = 0; i < MOST_TIMES; i++) {
    const next = nextReminderTime(first, r.repeats, after);
    if (next.getTime() >= to.getTime()) break;
    times.push({ at: next, state: "set" });
    after = next;
  }
  return times;
}

/** A scheduled task as the calendar needs it (FoundTask, lib/agent/scheduled-read.ts). */
export type TaskForCalendar = TaskWhen & { stoppedAt: string | null; createdAt: string };

/**
 * The runs of a task from `from` up to (not including) `to`, by its rule:
 * none for a stopped task, and none before the task was made. The rule says
 * when Rahat runs it, not that it ran (away mode may have held a run), so
 * the calendar shows its days the way the scheduled tasks list says them.
 */
export function taskRuns(task: TaskForCalendar, from: Date, to: Date, rules: ScheduleRules): Date[] {
  if (task.stoppedAt !== null) return [];
  const runs: Date[] = [];
  let after = new Date(Math.max(from.getTime(), Date.parse(task.createdAt)) - 1);
  for (let i = 0; i < MOST_TIMES; i++) {
    const next = nextRun(after, task, rules);
    if (!next || next.getTime() >= to.getTime()) break;
    runs.push(next);
    after = next;
  }
  return runs;
}
