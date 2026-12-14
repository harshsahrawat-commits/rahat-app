/**
 * The nightly checks for Part B of a staff member's page on Rahat's clock (the
 * memory page plan, task P5; docs/memory.md): what /api/clock runs each hour,
 * as service_role. staff_patterns_to_check() lists the members of staff still
 * at the school not yet checked today in India, with their work records of
 * the last 120 days and nothing else; findStaffLines() (./learned.ts) finds
 * each one's lines in plain code; staff_patterns_record() keeps them, ends any
 * not found again and never writes back a line she deleted. So each person is
 * checked once a day, whichever hour reaches them.
 *
 * Counts only, never a name or an id. Nothing here throws: a refused person
 * is counted once and logged, passed over for the rest of the run (the list
 * would name her first again), and listed next hour.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { findStaffLines, type LearnedRegister, type LearnedReply, type LearnedSubstitution } from "./learned";

type Db = SupabaseClient<Database>;

/** People one call lists; each is one staff_patterns_record() call. A school has far fewer staff than children. */
export const STAFF_PER_CALL = 100;

/** The most staff_patterns_to_check() lists in one call (its own cap). */
const LIST_CAP = 500;

/** How long the checks keep starting new people, from their start. */
export const LEARNED_BUDGET_MS = 15_000;

export type LearnedClockCounts = {
  /** People checked and recorded, lines they hold, and people refused. */
  staff: number;
  found: number;
  failed: number;
  /** Calls to staff_patterns_to_check(), and those that failed. */
  calls: number;
  callsFailed: number;
  /** People were left for the next hour because the time ran out. */
  behind: boolean;
};

export type LearnedClockOptions = {
  now?: () => number;
  budgetMs?: number;
  /** No person starts at or after this moment (ms). */
  stopBy?: number;
};

type Listed = { school_id: string; staff_id: string; substitutions: unknown; registers: unknown; replies: unknown };

const list = <T>(v: unknown) => (Array.isArray(v) ? v : []) as T[];

export async function runLearnedClock(db: Db, options: LearnedClockOptions = {}): Promise<LearnedClockCounts> {
  const now = options.now ?? Date.now;
  const deadline = Math.min(now() + (options.budgetMs ?? LEARNED_BUDGET_MS), options.stopBy ?? Infinity);
  const counts: LearnedClockCounts = { staff: 0, found: 0, failed: 0, calls: 0, callsFailed: 0, behind: false };

  const refused = new Set<string>();
  for (;;) {
    if (now() >= deadline) {
      counts.behind = true;
      return counts;
    }
    const limit = STAFF_PER_CALL + refused.size;
    if (limit > LIST_CAP) {
      counts.behind = true;
      return counts;
    }
    counts.calls += 1;
    const { data, error } = await db.rpc("staff_patterns_to_check", { p_limit: limit });
    if (error) {
      counts.callsFailed += 1;
      console.error("[clock] staff_patterns_to_check failed:", error.code, error.message);
      return counts;
    }
    const listed = list<Listed>(data);
    for (const person of listed.filter((p) => !refused.has(p.staff_id))) {
      if (now() >= deadline) {
        counts.behind = true;
        return counts;
      }
      const found = findStaffLines({
        substitutions: list<LearnedSubstitution>(person.substitutions),
        registers: list<LearnedRegister>(person.registers),
        replies: list<LearnedReply>(person.replies),
      });
      const recorded = await db.rpc("staff_patterns_record", {
        p_school: person.school_id,
        p_staff: person.staff_id,
        p_found: found as unknown as Json,
      });
      if (recorded.error) {
        counts.failed += 1;
        refused.add(person.staff_id);
        console.error("[clock] staff_patterns_record failed:", recorded.error.code, recorded.error.message);
        continue;
      }
      counts.staff += 1;
      counts.found += found.length;
    }
    // A short list means everyone waiting today was listed.
    if (listed.length < limit) return counts;
  }
}

/** The run's outcome for clock_runs, the same three words as the other parts'. */
export function learnedOutcome(counts: LearnedClockCounts): "ok" | "partial" | "failed" {
  if (counts.callsFailed > 0 && counts.staff === 0) return "failed";
  if (counts.callsFailed > 0 || counts.failed > 0 || counts.behind) return "partial";
  return "ok";
}
