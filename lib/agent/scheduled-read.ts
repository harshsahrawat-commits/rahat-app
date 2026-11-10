/**
 * Reading a member of staff's scheduled tasks (the Rahat bar, step 16;
 * ./schedule.ts holds the pure rule of when one runs), under their own
 * sign-in, so the database decides what they find exactly as for their
 * screens (`rahat_scheduled_tasks_own`, migration 20261104120000): only
 * their own tasks, while they belong to the school.
 *
 * Also what decides when a task runs: the school's quiet hours (its
 * settings) and the days the whole school is closed (its calendar), read
 * under the same sign-in. The tools (tools/scheduled.ts), the card's server
 * half (changes/scheduled-run.ts) and the scheduled tasks view of Your chats
 * read through here, and the home page reads the answers of the person's
 * scheduled runs here (readTaskResults, step 16b).
 */

import { readSchoolCalendars } from "@/lib/calendar/read";
import { schoolDayIn, type DatedCalendar } from "@/lib/calendar/days";
import { readSchoolSettings } from "@/lib/settings/read";
import { readData } from "@/lib/supabase/read-guard";
import { TASK_RESULT_DAYS, type TaskResult } from "@/lib/waiting/rahat-task-items";
import { HANDED_TO_BACKUP, tookOver } from "./chat-read";
import type { ScheduleRules } from "./schedule";
import type { ServerSupabase } from "./tools/context";

/** One of the person's scheduled tasks, as their own read finds it. */
export type FoundTask = {
  id: string;
  title: string;
  words: string;
  /** 1 Monday to 7 Sunday; empty for a task on one date. */
  weekdays: number[];
  onDate: string | null;
  /** "15:30", Indian time. */
  at: string;
  nextRunAt: string | null;
  lastRunAt: string | null;
  /** The chat its latest run wrote in, while the chat is kept. */
  lastChatId: string | null;
  stoppedAt: string | null;
  createdAt: string;
  /** The skill each run follows, or null. */
  skillId: string | null;
};

/** The most scheduled tasks a person keeps running at once: roomy for a week's routine, and a stop on a loop. */
export const MAX_RUNNING_TASKS = 20;

/** Every scheduled task of the person's at the school on the staff side: running ones by their next run, then stopped ones, the latest first. */
export async function readScheduledTasks(db: ServerSupabase, schoolId: string, userId: string): Promise<FoundTask[]> {
  const rows =
    readData(
      await db
        .from("rahat_scheduled_tasks")
        .select("id, title, words, weekdays, on_date, at_time, next_run_at, last_run_at, last_run_id, stopped_at, created_at, skill_id")
        .eq("school_id", schoolId)
        .eq("user_id", userId)
        .eq("side", "staff"),
    ) ?? [];
  const runIds = rows.map((r) => r.last_run_id).filter((id): id is string => id !== null);
  const chats = new Map<string, string | null>();
  if (runIds.length > 0) {
    const runs = readData(await db.from("rahat_runs").select("id, chat_id").in("id", runIds)) ?? [];
    for (const r of runs) chats.set(r.id, r.chat_id);
  }
  const tasks = rows.map(
    (r): FoundTask => ({
      id: r.id,
      title: r.title,
      words: r.words,
      weekdays: [...r.weekdays].sort((a, b) => a - b),
      onDate: r.on_date,
      at: r.at_time.slice(0, 5),
      nextRunAt: r.next_run_at,
      lastRunAt: r.last_run_at,
      lastChatId: r.last_run_id ? (chats.get(r.last_run_id) ?? null) : null,
      stoppedAt: r.stopped_at,
      createdAt: r.created_at,
      skillId: r.skill_id ?? null,
    }),
  );
  return tasks.sort((a, b) => {
    if ((a.stoppedAt === null) !== (b.stoppedAt === null)) return a.stoppedAt === null ? -1 : 1;
    if (a.stoppedAt === null) return (a.nextRunAt ?? "9999").localeCompare(b.nextRunAt ?? "9999") || a.title.localeCompare(b.title, "en-IN");
    return b.stoppedAt!.localeCompare(a.stoppedAt!);
  });
}

/** Whether the whole school is closed on a date, by the calendar of the session it falls in (Sundays, Saturdays off, holidays and breaks). */
export function closedBy(calendars: readonly DatedCalendar[]): (date: string) => boolean {
  return (date) => !schoolDayIn(calendars, date, null).open;
}

/** The rules, and why the school is closed on a date (closedWhy), for a tool's answer. */
export type ScheduleFacts = ScheduleRules & { why(date: string): string | null };

/** The school's quiet hours and closed days, read under the person's own sign-in. */
export async function readScheduleRules(db: ServerSupabase, schoolId: string): Promise<ScheduleFacts> {
  const [settings, calendars] = await Promise.all([readSchoolSettings(db, schoolId), readSchoolCalendars(db, schoolId)]);
  return { quiet: settings.quietHours, closed: closedBy(calendars), why: (date) => closedWhy(calendars, date) };
}

/** Why the school is closed on a date, in a few words, for a tool's answer: "Second Saturday", "Diwali break", "Sunday". */
export function closedWhy(calendars: readonly DatedCalendar[], date: string): string | null {
  const answer = schoolDayIn(calendars, date, null);
  if (answer.open) return null;
  if (answer.why === "sunday" || answer.why === "no_calendar") return "Sunday";
  if (answer.why === "saturday_off") return `a Saturday off (Saturday ${answer.saturday} of the month)`;
  if (answer.why === "day") return answer.day.name;
  return null;
}

/** The most task answers the home page reads: three runs a visit, and a few visits a day, for a week. */
const TASK_RESULTS_MAX = 50;

/**
 * The answers of the person's scheduled runs at the school that ended in the
 * last 7 days, the newest first, for "For your information"
 * (lib/waiting/rahat-task-items.ts): only their own runs (rahat_runs_own),
 * read under their sign-in. Left out: a run whose chat has gone (nothing to
 * open), and one that proposed a card, which waits in "Waiting for you"
 * instead. A run of Claude's that handed its question to OpenAI's backup,
 * before it was removed on 10 November 2026, is left out too: the backup's
 * run holds the answer, and the cards Claude's steps proposed count as the
 * backup's (chat-read.ts, tookOver). A failed read throws.
 */
export async function readTaskResults(db: ServerSupabase, schoolId: string, now: Date = new Date()): Promise<TaskResult[]> {
  const since = new Date(now.getTime() - TASK_RESULT_DAYS * 86_400_000).toISOString();
  const runs = (
    readData(
      await db
        .from("rahat_runs")
        .select("id, chat_id, ended_at, started_by, started_at, reason")
        .eq("school_id", schoolId)
        .eq("side", "staff")
        .in("started_by", ["on_arrival", "while_away"])
        .not("scheduled_task_id", "is", null)
        .not("chat_id", "is", null)
        .gte("ended_at", since)
        .order("ended_at", { ascending: false })
        .limit(TASK_RESULTS_MAX),
    ) ?? []
  ).filter((r): r is typeof r & { chat_id: string; ended_at: string } => r.chat_id !== null && r.ended_at !== null);
  if (runs.length === 0) return [];
  const runIds = runs.map((r) => r.id);
  const [cards, messages, chats] = await Promise.all([
    db.from("rahat_cards").select("run_id").in("run_id", runIds),
    db.from("rahat_messages").select("run_id, n, body, parts").in("run_id", runIds).eq("author", "rahat"),
    db.from("rahat_chats").select("id, title").in("id", [...new Set(runs.map((r) => r.chat_id))]),
  ]);
  const carded = new Set((readData(cards) ?? []).map((c) => c.run_id));
  const titles = new Map((readData(chats) ?? []).map((c) => [c.id, c.title] as const));
  // Rahat's last message of each run: the answer, after any it wrote before a card or a page.
  const answers = new Map<string, { n: number; body: string }>();
  for (const m of readData(messages) ?? []) {
    if (m.run_id === null) continue;
    const kept = answers.get(m.run_id);
    if (!kept || m.n > kept.n) answers.set(m.run_id, { n: m.n, body: m.body });
    // A card of the Claude run the backup took over is this run's.
    if (tookOver(m.parts).some((id) => carded.has(id))) carded.add(m.run_id);
  }
  return runs
    .filter((r) => r.reason !== HANDED_TO_BACKUP && !carded.has(r.id) && titles.has(r.chat_id))
    .map((r) => ({
      runId: r.id,
      chatId: r.chat_id,
      title: titles.get(r.chat_id)!,
      answer: answers.get(r.id)?.body ?? "",
      endedAt: r.ended_at,
      awayAt: r.started_by === "while_away" ? r.started_at : null,
    }));
}
