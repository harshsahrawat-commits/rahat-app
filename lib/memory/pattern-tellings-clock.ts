/**
 * Telling families about pattern lines, as part of Rahat's clock (the memory
 * page plan, DB4 and check 8; Harsh's answer (b), 14 December 2026;
 * docs/memory.md): what /api/clock runs each hour as service_role, after the
 * nightly checks that find the lines (./patterns-clock.ts), so a line found
 * tonight reaches the family tonight.
 *
 * First pattern_tellings_tidy() withdraws any question put to someone no
 * longer the child's Class teacher, or about a test taken back from families;
 * then pattern_tellings_due() lists the lines still to tell, and each one is
 * worded by patternLine() (fixed code, never a model) and recorded by
 * pattern_telling_record(): a plain fact about attendance goes to the family
 * directly while TELL_PATTERNS_DIRECT is not "off" and the school's direct
 * sending is open; a marks line, or any line when direct sending is closed,
 * becomes the Class teacher's "Tell the parents?" card. The database decides
 * which, and refuses a line that changed since the list (ended, told in the
 * last 30 days, a test taken back, no family or Class teacher any more): that
 * line is passed over, not a failure. The list is read with the same switch
 * the lines are recorded with, so it never holds a line nobody can take.
 *
 * Counts only, never a name or an id. Nothing here throws: a line whose facts
 * cannot be worded counts as failed and the next one goes ahead.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { readPatternsDue, recordPatternTelling, tellPatternsDirect, tidyPatternTellings, type PatternTellingRefusal } from "./pattern-tellings";
import { patternLine } from "./patterns";

type Db = SupabaseClient<Database>;

/** Lines one hour lists; each is one quick call, and the next hour lists what is left. */
export const TELLINGS_PER_CALL = 100;

/** How long the step keeps starting new lines, from its start. */
export const PATTERN_TELLINGS_BUDGET_MS = 10_000;

/** The database's longest card title (pattern_telling_record). */
const TITLE_MAX = 200;
const TITLE_REST = "'s parents what the numbers show";

export const PATTERN_TELLING_CARD = {
  /**
   * The Class teacher's card, imperative like every card's title ("Mark 3
   * absent in 3-A"). A very long name is cut, so the title always fits and
   * the line is never refused for it every hour.
   */
  title: (child: string) => {
    const name = child.trim();
    const room = TITLE_MAX - "Tell ".length - TITLE_REST.length;
    return `Tell ${name.length > room ? `${name.slice(0, room - 1).trimEnd()}…` : name}${TITLE_REST}`;
  },
} as const;

export type PatternTellingsClockCounts = {
  /** Questions withdrawn before the list (a new Class teacher, a test taken back). */
  withdrawn: number;
  /** Lines listed, sent to the family by Rahat, and put to the Class teacher. */
  listed: number;
  sent: number;
  offered: number;
  /** Lines that changed since the list and were passed over. */
  passed: number;
  /** Lines the database refused for no known reason. */
  failed: number;
  /** Calls to the tidy and the list that failed. */
  callsFailed: number;
  /** The list itself could not be read, so no line was tried. */
  listFailed: boolean;
  /** Lines were left for the next hour (the time ran out, or the list was full). */
  behind: boolean;
};

export type PatternTellingsClockOptions = {
  now?: () => number;
  budgetMs?: number;
  /** No line starts at or after this moment (ms). */
  stopBy?: number;
  /** Whether a plain fact may go directly; TELL_PATTERNS_DIRECT when left out. */
  direct?: boolean;
};

/** Refusals that mean the line changed since the list: passed over this hour, never a failure. */
const PASSED_OVER: ReadonlySet<PatternTellingRefusal> = new Set(["ended", "recent", "not_shared", "no_family", "no_class_teacher"]);

export async function runPatternTellingsClock(db: Db, options: PatternTellingsClockOptions = {}): Promise<PatternTellingsClockCounts> {
  const now = options.now ?? Date.now;
  const deadline = Math.min(now() + (options.budgetMs ?? PATTERN_TELLINGS_BUDGET_MS), options.stopBy ?? Infinity);
  const direct = options.direct ?? tellPatternsDirect();
  const counts: PatternTellingsClockCounts = { withdrawn: 0, listed: 0, sent: 0, offered: 0, passed: 0, failed: 0, callsFailed: 0, listFailed: false, behind: false };

  if (now() >= deadline) {
    counts.behind = true;
    return counts;
  }
  // A failed tidy leaves an old question waiting one more hour; the list
  // still goes ahead, as it never lists a line with a question waiting.
  const tidied = await tidyPatternTellings(db);
  if (tidied.ok) counts.withdrawn = tidied.value;
  else counts.callsFailed += 1;

  const due = await readPatternsDue(db, TELLINGS_PER_CALL, direct);
  if (!due.ok) {
    counts.callsFailed += 1;
    counts.listFailed = true;
    return counts;
  }
  counts.listed = due.value.length;
  for (const line of due.value) {
    if (now() >= deadline) {
      counts.behind = true;
      return counts;
    }
    let words: string;
    try {
      words = patternLine({ kind: line.kind, facts: line.facts }, line.firstName);
    } catch {
      counts.failed += 1;
      continue;
    }
    const told = await recordPatternTelling(db, line.patternId, words, direct, PATTERN_TELLING_CARD.title(line.fullName));
    if (told.ok) {
      if (told.value.state === "sent") counts.sent += 1;
      else counts.offered += 1;
    } else if (PASSED_OVER.has(told.refusal)) {
      counts.passed += 1;
    } else {
      counts.failed += 1;
    }
  }
  if (due.value.length === TELLINGS_PER_CALL) counts.behind = true;
  return counts;
}

/** Whether the step had anything to do this hour: an idle hour does not count toward the run's outcome. */
export function patternTellingsHadWork(counts: PatternTellingsClockCounts): boolean {
  return counts.behind || counts.callsFailed > 0 || counts.listed + counts.withdrawn > 0;
}

/** Failed only when the list could not be read; a failed tidy alone leaves the step partial. */
export function patternTellingsOutcome(counts: PatternTellingsClockCounts): "ok" | "partial" | "failed" {
  if (counts.listFailed) return "failed";
  if (counts.callsFailed > 0 || counts.failed > 0 || counts.behind) return "partial";
  return "ok";
}
