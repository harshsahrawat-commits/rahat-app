/**
 * The real reads, writes and run for a member of staff's due scheduled
 * tasks (./due.ts holds the rule; POST /api/rahat/due wires this).
 *
 * The due tasks, the calendar and the quiet hours are read under the
 * person's own sign-in, so only their own tasks are found. Moving a task's
 * next run on and keeping its last run are Rahat's server's, with the
 * service role, which migration 20261104120000 lets change only those
 * columns. The run itself is the socket's, as for a question the person
 * typed (staffAsker and ask), so it reads and proposes exactly as they may;
 * a task's skill is read under their sign-in too (skills-read.ts,
 * readSkillInUse), and the socket hands the run its version in use. Whether
 * a skill they can't read is still in use, and only waits for its line of
 * School rules, is the service role's to say (readSkillsWaiting).
 * Rahat's clock uses the same deps while the person is away (./away-deps.ts,
 * with awayAsker): the run is then kept as started "while_away".
 */

import { readData } from "@/lib/supabase/read-guard";
import type { createAdminClient } from "@/lib/supabase/admin";
import type { DueDeps, DueMode, DueTask } from "./due";
import { readScheduleRules } from "./scheduled-read";
import { readSkillInUse, readSkillsWaiting } from "./skills-read";
import { ask, type Asker, type SocketDeps } from "./socket";
import type { AnyRahatTool } from "./tools";
import type { ServerSupabase } from "./tools/context";

type Admin = ReturnType<typeof createAdminClient>;

export function realDueDeps(who: { db: ServerSupabase; asker: Asker; deps: SocketDeps; tools: AnyRahatTool[] }, mode: DueMode = "on_arrival"): DueDeps {
  const { db, asker } = who;
  let made: Promise<Admin> | null = null;
  const service = () => (made ??= import("@/lib/supabase/admin").then((m) => m.createAdminClient()));
  return {
    async due(now) {
      const rows =
        readData(
          await db
            .from("rahat_scheduled_tasks")
            .select("id, title, words, weekdays, on_date, at_time, next_run_at, skill_id")
            .eq("school_id", asker.schoolId)
            .eq("user_id", asker.userId)
            .eq("side", "staff")
            .is("stopped_at", null)
            .lte("next_run_at", now.toISOString())
            .order("next_run_at"),
        ) ?? [];
      return rows
        .filter((r) => r.next_run_at !== null)
        .map(
          (r): DueTask => ({
            id: r.id,
            title: r.title,
            words: r.words,
            weekdays: r.weekdays,
            onDate: r.on_date,
            at: r.at_time.slice(0, 5),
            nextRunAt: r.next_run_at!,
            skillId: r.skill_id ?? null,
          }),
        );
    },
    rules: () => readScheduleRules(db, asker.schoolId),
    skillInUse: async (skillId) => (await readSkillInUse(db, asker.schoolId, skillId)) !== null,
    skillWaits: async (skillId) => (await readSkillsWaiting(await service(), asker.schoolId, [skillId])).has(skillId),
    async claim(taskId, was, next, stop) {
      const admin = await service();
      const moved = await admin
        .from("rahat_scheduled_tasks")
        .update({ next_run_at: next?.toISOString() ?? null, ...(stop ? { stopped_at: new Date().toISOString() } : {}) })
        .eq("id", taskId)
        .eq("next_run_at", was)
        .is("stopped_at", null)
        .select("id");
      if (moved.error) throw new Error(`claim scheduled task: ${moved.error.message}`);
      return (moved.data ?? []).length === 1;
    },
    async run(task, requestKey) {
      let runId: string | null = null;
      for await (const event of ask({ asker, words: task.words, chatId: null, place: null, requestKey, tools: who.tools, scheduled: { taskId: task.id, title: task.title, startedBy: mode, skillId: task.skillId } }, who.deps)) {
        if (event.type === "start") runId = event.runId;
      }
      return runId;
    },
    async ran(taskId, runId, at) {
      const admin = await service();
      const done = await admin.from("rahat_scheduled_tasks").update({ last_run_at: at.toISOString(), last_run_id: runId }).eq("id", taskId);
      if (done.error) throw new Error(`keep a scheduled task's run: ${done.error.message}`);
    },
    now: () => new Date(),
  };
}
