/**
 * The server's half of a scheduled task's cards (./scheduled.ts holds the
 * card's pure half): keeping the task the person approved, undoing it, and
 * stopping one.
 *
 * A scheduled task has no screen of its own that makes one: it is born from
 * Rahat's "Schedule it" card. So, as migration 20261104120000 sets out,
 * Rahat's server writes it with the service role, which may only insert and
 * remove tasks and move their run columns, after re-reading who approved
 * the card from their own sign-in: the card is read under that sign-in, so
 * only the person's own waiting card at the school is found, and the task
 * takes the card's school, person and side, never anything the model wrote.
 * Its first run is worked out then, from the school's calendar and quiet
 * hours read under the same sign-in (../schedule.ts): a time inside the
 * quiet hours, a date that has passed or a day the school is closed is
 * refused with nothing kept. A task that follows a skill keeps it only
 * while the skill is one the person can use, read under the same sign-in
 * (../skills-read.ts, readShelf): their own in use, or the school's approved.
 *
 * Undo, for 30 minutes, takes the task away while it has not run, and stops
 * it once it has; a task the person stopped since is left as it is.
 *
 * Stopping a task is the person's own tap, carried out under their sign-in
 * through rahat_stop_task(), which finds only their own; it cannot be
 * undone, as the card says.
 *
 * The writes are handed in, so the tests run without a database.
 */

import type { createAdminClient } from "@/lib/supabase/admin";
import { readData } from "@/lib/supabase/read-guard";
import { clockWords, insideQuiet, nextRun, whenWords } from "../schedule";
import { MAX_RUNNING_TASKS, readScheduledTasks, readScheduleRules, type ScheduleFacts } from "../scheduled-read";
import { readShelf } from "../skills-read";
import type { ServerSupabase } from "../tools/context";
import type { ChangeRuntime } from "./carry-out";
import { SCHEDULE_TOOL, ScheduleTask, STOP_TASK_TOOL, StopTask, taskSummary, taskWhen } from "./scheduled";

/** The task to keep: whose, at which school, from which card, and its first run. */
export type NewTask = {
  schoolId: string;
  userId: string;
  cardId: string;
  title: string;
  words: string;
  weekdays: number[];
  onDate: string | null;
  at: string;
  nextRunAt: Date;
  /** The skill each run follows, or null. */
  skillId: string | null;
};

export type TaskWrites = {
  /** Who is approving, re-read from their own sign-in; null when nobody is signed in. */
  user(db: ServerSupabase): Promise<string | null>;
  /** The card being carried out, read under the person's own sign-in: its school, person and side. */
  card(db: ServerSupabase, cardId: string): Promise<{ schoolId: string; userId: string; side: string } | null>;
  /** The school's quiet hours and closed days, under the same sign-in. */
  rules(db: ServerSupabase, schoolId: string): Promise<ScheduleFacts>;
  /** How many of the person's tasks are running now. */
  running(db: ServerSupabase, schoolId: string, userId: string): Promise<number>;
  /** Whether a skill is one the person can use now, under the same sign-in. */
  skillInUse(db: ServerSupabase, schoolId: string, userId: string, skillId: string): Promise<boolean>;
  /** Keeps the task; the one the same card already kept, when Approve reaches here twice. */
  keep(task: NewTask): Promise<{ ok: true; taskId: string } | { ok: false }>;
  /** The task as it is now, or null when it is gone. */
  read(taskId: string): Promise<{ lastRunAt: string | null; stoppedAt: string | null } | null>;
  remove(taskId: string): Promise<void>;
  /** Stops it with the service role: Undo of a task that has already run. */
  stop(taskId: string): Promise<void>;
  /** The person's own Stop, under their sign-in (rahat_stop_task); the database's refusal by its hint. */
  stopMine(db: ServerSupabase, taskId: string): Promise<{ ok: true } | { ok: false; hint: string | null }>;
  now(): Date;
};

type Admin = ReturnType<typeof createAdminClient>;

/**
 * The real writes. The service role's client is made on first use, by a
 * dynamic import, so this file loads where server-only modules cannot (the
 * card's pure half shares the list of runtimes' names with the browser's
 * tests).
 */
export function realTaskWrites(): TaskWrites {
  let made: Promise<Admin> | null = null;
  const service = () => (made ??= import("@/lib/supabase/admin").then((m) => m.createAdminClient()));
  return {
    async user(db) {
      const {
        data: { user },
      } = await db.auth.getUser();
      return user?.id ?? null;
    },
    async card(db, cardId) {
      const row = readData(await db.from("rahat_cards").select("school_id, user_id, side").eq("id", cardId).maybeSingle());
      return row ? { schoolId: row.school_id, userId: row.user_id, side: row.side } : null;
    },
    rules: (db, schoolId) => readScheduleRules(db, schoolId),
    async running(db, schoolId, userId) {
      return (await readScheduledTasks(db, schoolId, userId)).filter((t) => t.stoppedAt === null).length;
    },
    async skillInUse(db, schoolId, userId, skillId) {
      return (await readShelf(db, schoolId, userId)).some((s) => s.skillId === skillId);
    },
    async keep(task) {
      const admin = await service();
      // A second Approve of the same card finds the task the first one kept.
      const kept = readData(await admin.from("rahat_scheduled_tasks").select("id").eq("card_id", task.cardId).eq("school_id", task.schoolId).maybeSingle());
      if (kept) return { ok: true, taskId: kept.id };
      const added = await admin
        .from("rahat_scheduled_tasks")
        .insert({
          school_id: task.schoolId,
          user_id: task.userId,
          side: "staff",
          title: task.title,
          words: task.words,
          weekdays: task.weekdays,
          on_date: task.onDate,
          at_time: task.at,
          card_id: task.cardId,
          skill_id: task.skillId,
          next_run_at: task.nextRunAt.toISOString(),
        })
        .select("id")
        .single();
      if (added.error || !added.data) return { ok: false };
      return { ok: true, taskId: added.data.id };
    },
    async read(taskId) {
      const admin = await service();
      const row = readData(await admin.from("rahat_scheduled_tasks").select("last_run_at, stopped_at").eq("id", taskId).maybeSingle());
      return row ? { lastRunAt: row.last_run_at, stoppedAt: row.stopped_at } : null;
    },
    async remove(taskId) {
      const admin = await service();
      const done = await admin.from("rahat_scheduled_tasks").delete().eq("id", taskId);
      if (done.error) throw new Error(`remove scheduled task: ${done.error.message}`);
    },
    async stop(taskId) {
      const admin = await service();
      const done = await admin.from("rahat_scheduled_tasks").update({ stopped_at: new Date().toISOString(), next_run_at: null }).eq("id", taskId).is("stopped_at", null);
      if (done.error) throw new Error(`stop scheduled task: ${done.error.message}`);
    },
    async stopMine(db, taskId) {
      const r = await db.rpc("rahat_stop_task", { p_task: taskId });
      return r.error ? { ok: false, hint: r.error.hint ?? null } : { ok: true };
    },
    now: () => new Date(),
  };
}

const str = (v: unknown) => (typeof v === "string" ? v : null);

export const TASK_WORDS = {
  notValid: "The name, the days or the time were not right.",
  gone: "That card is no longer yours to approve.",
  quiet: (from: string, to: string) => `That time is inside the school's quiet hours, ${clockWords(from)} to ${clockWords(to)}, when Rahat starts no work. Pick another time in Edit.`,
  passed: "That day and time have already passed. Pick a later one in Edit.",
  closed: (why: string | null) => `The school is closed that day${why ? ` (${why})` : ""}, so Rahat would skip it. Pick another day in Edit.`,
  never: "The school isn't open on those days in the coming year, so it would never run.",
  tooMany: `You already have ${MAX_RUNNING_TASKS} scheduled tasks. Stop one before adding another.`,
  skillGone: "That skill is no longer in use, so Rahat can't schedule it. Ask Rahat again without it.",
  error: "Rahat could not keep the scheduled task. Try again.",
  lost: "Rahat can't find the scheduled task it kept.",
  notYours: "This scheduled task is not yours to stop.",
  alreadyStopped: "This scheduled task was already stopped.",
  stopError: "Rahat could not stop the scheduled task. Try again.",
  cannotUndo: "This can't be undone.",
} as const;

export function scheduleRuntime(writes: TaskWrites = realTaskWrites()): ChangeRuntime {
  return {
    async carryOut(final, ctx) {
      const parsed = ScheduleTask.safeParse(final);
      if (!parsed.success) return { ok: false, reason: "not_valid", words: TASK_WORDS.notValid };
      const p = parsed.data;
      const when = taskWhen(p);
      const [userId, card] = await Promise.all([writes.user(ctx.db), writes.card(ctx.db, ctx.cardId)]);
      // Only the person's own staff card is carried out, in its own school.
      if (!userId || !card || card.userId !== userId || card.side !== "staff") return { ok: false, reason: "not_yours", words: TASK_WORDS.gone };
      const [rules, running] = await Promise.all([writes.rules(ctx.db, card.schoolId), writes.running(ctx.db, card.schoolId, userId)]);
      if (running >= MAX_RUNNING_TASKS) return { ok: false, reason: "too_many", words: TASK_WORDS.tooMany };
      if (p.skill && !(await writes.skillInUse(ctx.db, card.schoolId, userId, p.skill.id))) return { ok: false, reason: "skill_gone", words: TASK_WORDS.skillGone };
      if (rules.quiet && insideQuiet(when.at, rules.quiet)) return { ok: false, reason: "quiet_hours", words: TASK_WORDS.quiet(rules.quiet.from, rules.quiet.to) };
      if (when.onDate !== null && rules.closed(when.onDate)) return { ok: false, reason: "closed_day", words: TASK_WORDS.closed(rules.why(when.onDate)) };
      const first = nextRun(writes.now(), when, rules);
      if (!first) return { ok: false, reason: when.onDate !== null ? "passed" : "never_open", words: when.onDate !== null ? TASK_WORDS.passed : TASK_WORDS.never };
      const kept = await writes.keep({ schoolId: card.schoolId, userId, cardId: ctx.cardId, title: p.title, words: p.words, ...when, nextRunAt: first, skillId: p.skill?.id ?? null });
      if (!kept.ok) return { ok: false, reason: "refused", words: TASK_WORDS.error };
      const whenSaid = whenWords(when);
      return {
        ok: true,
        summary: taskSummary.scheduled(p.title, whenSaid),
        before: null,
        after: { taskId: kept.taskId, title: p.title, when: whenSaid, nextRunAt: first.toISOString(), ...(p.skill ? { skill: p.skill.name } : {}) },
        undoWith: { task: kept.taskId },
      };
    },

    async undo(change) {
      const taskId = str(change.undoWith?.task);
      if (!taskId || !change.after) return { ok: false, words: TASK_WORDS.lost };
      const now = await writes.read(taskId);
      // Gone already, or stopped by the person since: left as it is.
      if (!now || now.stoppedAt !== null) return { ok: true, outcome: "changed_since" };
      // A task that has run keeps its record (its chat stays in Your chats), so it is stopped instead.
      if (now.lastRunAt !== null) await writes.stop(taskId);
      else await writes.remove(taskId);
      return { ok: true, outcome: "undone" };
    },
  };
}

export function stopTaskRuntime(writes: TaskWrites = realTaskWrites()): ChangeRuntime {
  return {
    async carryOut(final, ctx) {
      const p = StopTask.safeParse(final);
      if (!p.success) return { ok: false, reason: "not_valid", words: TASK_WORDS.notValid };
      const done = await writes.stopMine(ctx.db, p.data.taskId);
      if (!done.ok) {
        if (done.hint === "rahat_not_yours") return { ok: false, reason: "not_yours", words: TASK_WORDS.notYours };
        if (done.hint === "rahat_task_stopped") return { ok: false, reason: "already_stopped", words: TASK_WORDS.alreadyStopped };
        return { ok: false, reason: "refused", words: TASK_WORDS.stopError };
      }
      return { ok: true, summary: taskSummary.stopped(p.data.title), before: { stopped: false }, after: { taskId: p.data.taskId, stopped: true }, undoWith: {} };
    },
    // rahat_stop_task stops it for good, and nothing starts a stopped task again; the card says so before the tap.
    undo: async () => ({ ok: false, words: TASK_WORDS.cannotUndo }),
  };
}

/** Each scheduled task's change's server half, by the name its card keeps. */
export function scheduledRuntimes(): Record<string, ChangeRuntime> {
  return { [SCHEDULE_TOOL]: scheduleRuntime(), [STOP_TASK_TOOL]: stopTaskRuntime() };
}
