/**
 * The nightly checks' part of Rahat's clock (the child's memory page, Harsh
 * 14 December 2026; docs/memory.md): what /api/clock runs each hour, as
 * service_role. child_patterns_to_check() lists the children still at the
 * school not yet checked today in India, with their published marks and
 * recent attendance; child_attendance_rules_to_check() adds the attendance
 * rules of each one's Class with the marks they count; findPatterns()
 * (lib/memory/patterns.ts) finds each one's
 * patterns in plain code; child_patterns_record() keeps them and ends any not
 * found again. So each child is checked once a day, whichever hour reaches
 * them, and a school larger than one call is finished over the next hours.
 *
 * Counts only, never a name or an id. Nothing here throws: a refused child
 * is counted once and logged, skipped for the rest of the run (the list would
 * name her first again, as she has no check date), and listed next hour.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { todayInIndia } from "@/lib/attendance/register";
import { findPatterns, type PatternDay, type PatternMark, type PatternRule } from "./patterns";

type Db = SupabaseClient<Database>;

/**
 * Children one call lists. Each is one child_patterns_record() call, made one
 * after another (about 30 ms each), so a call's children take some seconds and
 * one hour's budget reaches several hundred children.
 */
export const CHILDREN_PER_CALL = 200;

/** The most child_patterns_to_check() lists in one call (its own cap). */
const LIST_CAP = 500;

/** How long the checks keep starting new children, from their start. */
export const PATTERNS_BUDGET_MS = 20_000;

export type PatternsClockCounts = {
  /** Children checked and recorded, patterns they hold, and children refused. */
  children: number;
  found: number;
  failed: number;
  /** Calls to child_patterns_to_check(), and the calls that failed (child_attendance_rules_to_check()'s too). */
  calls: number;
  callsFailed: number;
  /** Children were left for the next hour because the time ran out. */
  behind: boolean;
};

export type PatternsClockOptions = {
  now?: () => number;
  budgetMs?: number;
  /** No child starts at or after this moment (ms). */
  stopBy?: number;
  /** Today in India (YYYY-MM-DD), for the attendance rules; the real day when left out. */
  today?: string;
};

type Listed = { school_id: string; student_id: string; marks: unknown; attendance: unknown };
type RuleRow = { student_id: string; rule_id: string; min_percent: number; counted_until: string; attendance: unknown };

export async function runPatternsClock(db: Db, options: PatternsClockOptions = {}): Promise<PatternsClockCounts> {
  const now = options.now ?? Date.now;
  const deadline = Math.min(now() + (options.budgetMs ?? PATTERNS_BUDGET_MS), options.stopBy ?? Infinity);
  const today = options.today ?? todayInIndia();
  const counts: PatternsClockCounts = { children: 0, found: 0, failed: 0, calls: 0, callsFailed: 0, behind: false };

  // Children refused this run: the list names them first again, so each
  // further call asks for that many more and passes over them.
  const refused = new Set<string>();
  for (;;) {
    // Out of time before this call: children may still be waiting (none was
    // listed yet, or the last call was full).
    if (now() >= deadline) {
      counts.behind = true;
      return counts;
    }
    const limit = CHILDREN_PER_CALL + refused.size;
    if (limit > LIST_CAP) {
      // So many children refused that the list can name nobody new.
      counts.behind = true;
      return counts;
    }
    counts.calls += 1;
    const { data, error } = await db.rpc("child_patterns_to_check", { p_limit: limit });
    if (error) {
      counts.callsFailed += 1;
      console.error("[clock] child_patterns_to_check failed:", error.code, error.message);
      return counts;
    }
    const listed = (Array.isArray(data) ? data : []) as Listed[];
    const fresh = listed.filter((child) => !refused.has(child.student_id));
    // The rules of each listed child's Class, read once per call, just before
    // the first child, after that child's own time check: the read carries the
    // year's marks for every listed child, so it never starts once the time is
    // up. Without the rules a child's line under a rule would be ended as no
    // longer true, so a failed read stops the run before anyone is recorded;
    // the next hour tries again.
    let rulesOf: Map<string, PatternRule[]> | null = null;
    for (const child of fresh) {
      if (now() >= deadline) {
        counts.behind = true;
        return counts;
      }
      if (!rulesOf) {
        rulesOf = new Map();
        const rules = await db.rpc("child_attendance_rules_to_check", { p_students: fresh.map((c) => c.student_id) });
        if (rules.error) {
          counts.callsFailed += 1;
          console.error("[clock] child_attendance_rules_to_check failed:", rules.error.code, rules.error.message);
          return counts;
        }
        for (const r of (Array.isArray(rules.data) ? rules.data : []) as RuleRow[]) {
          rulesOf.set(r.student_id, [
            ...(rulesOf.get(r.student_id) ?? []),
            {
              ruleId: r.rule_id,
              minPercent: r.min_percent,
              countedUntil: r.counted_until,
              attendance: (Array.isArray(r.attendance) ? r.attendance : []) as PatternDay[],
            },
          ]);
        }
      }
      const found = findPatterns({
        marks: (Array.isArray(child.marks) ? child.marks : []) as PatternMark[],
        attendance: (Array.isArray(child.attendance) ? child.attendance : []) as PatternDay[],
        rules: rulesOf.get(child.student_id) ?? [],
        today,
      });
      const recorded = await db.rpc("child_patterns_record", {
        p_school: child.school_id,
        p_student: child.student_id,
        p_found: found as unknown as Json,
      });
      if (recorded.error) {
        counts.failed += 1;
        refused.add(child.student_id);
        console.error("[clock] child_patterns_record failed:", recorded.error.code, recorded.error.message);
        continue;
      }
      counts.children += 1;
      counts.found += found.length;
    }
    // A short list means every child waiting today was listed.
    if (listed.length < limit) return counts;
  }
}

/** The run's outcome for clock_runs, the same three words as habits'. */
export function patternsOutcome(counts: PatternsClockCounts): "ok" | "partial" | "failed" {
  if (counts.callsFailed > 0 && counts.children === 0) return "failed";
  if (counts.callsFailed > 0 || counts.failed > 0 || counts.behind) return "partial";
  return "ok";
}
