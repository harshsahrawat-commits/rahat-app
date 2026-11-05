/**
 * "Let Rahat work while I'm gone" (the Rahat bar, step 17b; docs/agent-plan.md,
 * decision 5): Rahat's clock runs a member of staff's scheduled tasks on time
 * while they are away. POST /api/clock/tasks calls this when the database's
 * five-minute job has found work (migration 20261105200000, rahat_away_due).
 *
 * The database chooses who: people with the switch on at that school, a live
 * remembered sign-in, and still on its staff, with a task due. For each such
 * person, in the order of their earliest task:
 *   - Make a one-minute pass in their name (./away-pass.ts) and a client
 *     that speaks with it, so every read is decided by the database's own
 *     rules for them, exactly as on their screens.
 *   - Read who they are at the school under that pass (staffActorAt), and
 *     build their tools and briefing as for a question they typed. The tools
 *     only read and draft: a change waits as a card for their tap, and no
 *     note goes into their diary.
 *   - Run their due tasks with the rule of an arrival (./due.ts), marked as
 *     prepared while they were away, keeping the quiet hours.
 * Someone the database no longer finds on the staff under their own pass is
 * left for the next call; a failure for one person never stops the others.
 *
 * No new person is started after `stopBy`, so the call ends inside the
 * route's time. The reads, the pass and the run are handed in, so the tests
 * run without a database, a key or a model.
 */

import type { DueOutcome } from "./due";

/** One due task as the clock's own read finds it (rahat_away_due). */
export type AwayDue = { taskId: string; schoolId: string; userId: string; nextRunAt: string };

export type AwayDeps = {
  /** The due tasks of people Rahat may work for now, the earliest first. */
  due(now: Date): Promise<AwayDue[]>;
  /** Runs one person's due tasks at one school under their pass; "not_staff" when their pass finds them on no staff there. */
  runFor(who: { userId: string; schoolId: string }): Promise<DueOutcome | "not_staff">;
  now(): Date;
};

/** What one call did, in counts only: never a name, a task or a person's id. */
export type AwayOutcome = { people: number; ran: number; skipped: number; held: number; notStaff: number; failed: number; left: number };

export async function runAway(deps: AwayDeps, o: { stopBy: number }): Promise<AwayOutcome> {
  const out: AwayOutcome = { people: 0, ran: 0, skipped: 0, held: 0, notStaff: 0, failed: 0, left: 0 };
  const due = await deps.due(deps.now());
  // One visit per person and school, in the order of their earliest task.
  const people: { userId: string; schoolId: string }[] = [];
  for (const d of due) {
    if (!people.some((p) => p.userId === d.userId && p.schoolId === d.schoolId)) people.push({ userId: d.userId, schoolId: d.schoolId });
  }
  for (const [i, who] of people.entries()) {
    if (deps.now().getTime() >= o.stopBy) {
      out.left = people.length - i;
      break;
    }
    out.people += 1;
    try {
      const done = await deps.runFor(who);
      if (done === "not_staff") {
        out.notStaff += 1;
        continue;
      }
      out.ran += done.ran;
      out.skipped += done.skipped;
      out.held += done.held;
    } catch (error) {
      out.failed += 1;
      console.error("[clock/tasks] a person's tasks could not be run:", error instanceof Error ? error.message : "error");
    }
  }
  return out;
}

/** One word for the call, as clock_runs keeps it: failed only when nobody's tasks could run, ok only when everyone's did. */
export function awayOutcome(o: AwayOutcome): "ok" | "partial" | "failed" {
  if (o.failed > 0 && o.failed === o.people) return "failed";
  return o.failed === 0 && o.left === 0 ? "ok" : "partial";
}
