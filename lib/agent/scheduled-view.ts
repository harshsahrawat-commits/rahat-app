/**
 * The scheduled tasks view of Your chats (the Rahat bar, step 16; the
 * owner's answer 2a, recommended and built while he was away: reached from
 * Your chats and from each "Schedule it" card, with no side-menu row of its
 * own): each of the person's tasks with its time in words, its next run, its
 * last run (opening the chat it wrote in) and Stop.
 *
 * A task that follows a skill names it, while the skill is in use; once it
 * is not (stopped by the person, or the school's by the admin), the task
 * says so and Rahat stops it at its next time instead of running it. While
 * the skill only waits for its line of School rules, the task says that, and
 * Rahat moves it on, or stops it when it was for one date (./due.ts). The
 * Rahat bar answers the same (./tools/scheduled.ts).
 *
 * GET /api/rahat/scheduled answers the tasks shaped here; Stop is
 * POST /api/rahat/scheduled/stop, the person's own press, which
 * rahat_stop_task() carries out under their sign-in.
 *
 * Pure, so the browser shares the words and the shape: no Supabase, no React.
 */

import { dateWords, runWords, whenWords } from "./schedule";
import type { FoundTask } from "./scheduled-read";
import { todayInIndia } from "@/lib/attendance/register";

/** A task as the view draws it. */
export type ShownTask = {
  id: string;
  title: string;
  words: string;
  when: string;
  /** "Friday, 6 November 2026 at 3 pm"; null once stopped, or when it has no next run. */
  nextRun: string | null;
  lastRun: string | null;
  /** The chat its last run wrote in, while the chat is kept. */
  lastChatId: string | null;
  /** "Thursday, 5 November 2026": the day it was stopped; null while it runs. */
  stoppedOn: string | null;
  /** The skill it follows, while that skill is in use; null otherwise. */
  skill: string | null;
  /** It follows a skill that is no longer in use, so it won't run again. */
  skillGone: boolean;
  /** Its skill came with a line of School rules the person does not have now, so it waits for that. */
  skillWaits: boolean;
  /** It is for one date, so it has no later time to wait for. */
  oneDate: boolean;
};

/**
 * A task as the view draws it. `skills` names the skills the person can use
 * now, by id (their own in use and the school's approved, readShelf);
 * `waiting` holds those that only wait for their line of School rules
 * (readSkillsWaiting).
 */
export function shownTask(t: FoundTask, skills: ReadonlyMap<string, string>, waiting: ReadonlySet<string>): ShownTask {
  const skill = t.skillId === null ? null : (skills.get(t.skillId) ?? null);
  const waits = t.skillId !== null && skill === null && waiting.has(t.skillId);
  const skillGone = t.skillId !== null && skill === null && !waits;
  return {
    id: t.id,
    title: t.title,
    words: t.words,
    when: whenWords(t),
    nextRun: t.stoppedAt === null && t.nextRunAt && !skillGone && !waits ? runWords(new Date(t.nextRunAt)) : null,
    lastRun: t.lastRunAt ? runWords(new Date(t.lastRunAt)) : null,
    lastChatId: t.lastChatId,
    stoppedOn: t.stoppedAt ? dateWords(todayInIndia(new Date(t.stoppedAt))) : null,
    skill,
    skillGone,
    skillWaits: waits && t.stoppedAt === null,
    oneDate: t.onDate !== null,
  };
}

/** The task as the view draws it from the moment it is stopped, on `day` ("YYYY-MM-DD"): it runs no more and waits for nothing. */
export function stoppedNow(task: ShownTask, day: string): ShownTask {
  return { ...task, nextRun: null, skillWaits: false, stoppedOn: dateWords(day) };
}

/** What a task that waits for its line of School rules says, or null when it waits for nothing. One for one date is promised no later run. */
export function waitWords(task: Pick<ShownTask, "skillWaits" | "oneDate">): string | null {
  if (!task.skillWaits) return null;
  return task.oneDate ? SCHEDULED_WORDS.skillWaitsOnce : SCHEDULED_WORDS.skillWaits;
}

export const SCHEDULED_WORDS = {
  title: "Scheduled tasks",
  intro:
    "What Rahat does for you by itself, at the times you asked. It skips days the school is closed, and its answer waits on your home page, tagged From Rahat. To add one, ask Rahat: every Friday at 3 pm, tell me whose marks are still missing.",
  loading: "Reading your scheduled tasks…",
  none: "You have no scheduled tasks yet. Ask Rahat for one from the box at the top of any page.",
  running: "Running",
  stopped: "Stopped",
  next: "Next:",
  noNext: "No day the school is open in the coming year.",
  last: "Last run:",
  openChat: "Open chat",
  stoppedOn: (day: string) => `Stopped on ${day}.`,
  follows: (name: string) => `Follows the skill "${name}".`,
  skillGone: "Its skill is no longer in use, so Rahat won't run it again.",
  skillWaits: "Its rule isn't in School rules for you now. Rahat will run it again once it is.",
  skillWaitsOnce: "Its rule isn't in School rules for you now. Rahat will run it only if the rule is back by then.",
  stop: "Stop",
  stopLabel: (title: string) => `Stop: ${title}`,
  sure: "Stop it for good? Rahat won't run it again; you can ask for a new one.",
  stopIt: "Stop it",
  keep: "Keep it",
  stopping: "Stopping…",
  /** On a "Schedule it" card once it is done (rahat-card.tsx). */
  see: "Scheduled tasks",
  /** The refusals Stop can meet. */
  notYours: "This scheduled task is not yours to stop.",
  alreadyStopped: "This scheduled task was already stopped.",
} as const;

/** The view's address on Your chats. */
export const scheduledHref = (school: string) => `/${school}/chats?view=scheduled`;
