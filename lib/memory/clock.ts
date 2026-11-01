/**
 * Memory's work on Rahat's clock (migration 20261031200000; docs/memory-plan.md,
 * decision 3): what /api/clock runs for memory each hour, as service_role.
 *
 *   1. Leavers. A member of staff's diary at a school goes on the seventh day
 *      after their last day there. Its Supermemory space goes first, then the
 *      rows, so a failure leaves the rows to try again next hour. Without a
 *      product key there is no space to remove; the rows still go, and the
 *      re-index command clears any copy left from a time a key was set. They
 *      are taken in a fresh order each hour, so one whose removal keeps
 *      failing cannot keep the others waiting.
 *   2. Unsent copies. Versions whose copy is waiting or failed, oldest first,
 *      sent as the writer's own next save would send them; a version deleted
 *      while it was being sent has its new copy removed again.
 *
 * Supermemory's API gives no credit balance, so the credit warning is its
 * first refusal: a 402 is counted on its own and logged, the run says so, and
 * the rest wait for the next hour rather than be refused one by one.
 *
 * One time limit covers the whole run (RUN_BUDGET_MS): leavers may use its
 * first half, and sending stops starting new copies at its end, so a slow
 * Supermemory can neither keep the run going past its address's own limit
 * nor let the leavers use up the hour's sending. What is left waits.
 *
 * Each step reports counts only, never a name, a word of a note or a person's
 * id. Nothing here throws: a failed read is counted and logged, and the next
 * hour tries again.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { diaryNamespace, documentFor, namespaceFor } from "./copy.mjs";
import type { MemoryCopy, MemoryRow, MemoryTable } from "./copy.mjs";

type Db = SupabaseClient<Database>;

/** How many unsent versions one run sends: the rest wait for the next hour. */
export const SENDS_PER_RUN = 200;

/**
 * How long a run keeps starting new work, from its start: leavers in the
 * first half, sending until the end. One call to Supermemory can take up to
 * about thirty seconds (a 15-second limit, tried twice), so a run ends well
 * inside /api/clock's three minutes.
 */
export const RUN_BUDGET_MS = 90_000;

export type MemoryClockCounts = {
  /** Leavers whose diary at a school was removed, and the versions that went. */
  leaversRemoved: number;
  versionsRemoved: number;
  /** Leavers left for the next hour: their space or their rows could not be removed, or time ran out. */
  leaversWaiting: number;
  /** Unsent copies sent, failed again, and refused for want of credit (402). */
  copiesSent: number;
  copiesFailed: number;
  outOfCredit: number;
  /** Unsent copies read but not tried, after a 402 or when time ran out: the next hour sends them. */
  copiesPutOff: number;
  /** Reads that failed, so a step did not run. */
  readsFailed: number;
};

const zero = (): MemoryClockCounts => ({
  leaversRemoved: 0,
  versionsRemoved: 0,
  leaversWaiting: 0,
  copiesSent: 0,
  copiesFailed: 0,
  outOfCredit: 0,
  copiesPutOff: 0,
  readsFailed: 0,
});

export type MemoryClockOptions = {
  /** The clock, in milliseconds, and the leavers' shuffle; tests pass their own. */
  now?: () => number;
  random?: () => number;
  budgetMs?: number;
};

export async function runMemoryClock(
  db: Db,
  copy: MemoryCopy | null,
  options: MemoryClockOptions = {},
): Promise<MemoryClockCounts> {
  const now = options.now ?? Date.now;
  const budget = options.budgetMs ?? RUN_BUDGET_MS;
  const start = now();
  const counts = zero();
  await removeLeavers(db, copy, counts, { before: start + budget / 2, now, random: options.random ?? Math.random });
  await sendUnsent(db, copy, counts, { before: start + budget, now });
  return counts;
}

type Until = { before: number; now: () => number };

/** A copy of the list in a random order (Fisher-Yates). */
function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

async function removeLeavers(
  db: Db,
  copy: MemoryCopy | null,
  counts: MemoryClockCounts,
  until: Until & { random: () => number },
): Promise<void> {
  const { data, error } = await db.rpc("memory_leavers_due");
  if (error) {
    console.error("[clock] reading the leavers due failed:", error.code, error.message);
    counts.readsFailed += 1;
    return;
  }
  const leavers = shuffled(data ?? [], until.random);
  for (const [i, leaver] of leavers.entries()) {
    if (until.now() >= until.before) {
      counts.leaversWaiting += leavers.length - i;
      break;
    }
    if (copy && !(await copy.removeNamespace(diaryNamespace(leaver.school_id, "staff", leaver.owner_user_id)))) {
      counts.leaversWaiting += 1;
      continue;
    }
    const removed = await db.rpc("memory_remove_leaver", { s: leaver.school_id, p_user: leaver.owner_user_id });
    if (removed.error) {
      console.error("[clock] removing a leaver's diary failed:", removed.error.code, removed.error.hint ?? removed.error.message);
      counts.leaversWaiting += 1;
      continue;
    }
    counts.leaversRemoved += 1;
    counts.versionsRemoved += removed.data ?? 0;
  }
}

async function sendUnsent(db: Db, copy: MemoryCopy | null, counts: MemoryClockCounts, until: Until): Promise<void> {
  if (!copy) return;
  const { data, error } = await db.rpc("memory_unsent_copies", { p_limit: SENDS_PER_RUN });
  if (error) {
    console.error("[clock] reading the unsent copies failed:", error.code, error.message);
    counts.readsFailed += 1;
    return;
  }
  const unsentCopies = data ?? [];
  for (const [i, unsent] of unsentCopies.entries()) {
    if (counts.outOfCredit > 0 || until.now() >= until.before) {
      counts.copiesPutOff = unsentCopies.length - i;
      break;
    }
    const table = unsent.rahat_table as MemoryTable;
    const row = unsent.entry as unknown as MemoryRow;
    const namespace = namespaceFor(table, row);
    const answer = await copy.send(namespace, documentFor(table, row), row.copy_document_id ?? null);
    if (answer.ok) counts.copiesSent += 1;
    else if (answer.reason.startsWith("402")) counts.outOfCredit += 1;
    else counts.copiesFailed += 1;
    const recorded = await db.rpc(
      "memory_copy_recorded",
      answer.ok
        ? { p_table: table, p_entry: row.id, p_state: "sent", p_document_id: answer.documentId }
        : { p_table: table, p_entry: row.id, p_state: "failed" },
    );
    if (recorded.error) {
      console.error("[clock] recording a copy failed:", recorded.error.code, recorded.error.message);
    } else if (recorded.data === false && answer.ok) {
      await copy.remove(namespace, [answer.documentId]);
    }
  }
  if (counts.outOfCredit > 0) console.error("[clock] Supermemory refused a copy for want of credit (402); the rest wait for the next hour");
}

/** How a run went: failed when nothing could be read, partial when something waits. */
export function memoryOutcome(counts: MemoryClockCounts): "ok" | "partial" | "failed" {
  if (counts.readsFailed >= 2) return "failed";
  if (
    counts.readsFailed > 0 ||
    counts.leaversWaiting > 0 ||
    counts.copiesFailed > 0 ||
    counts.outOfCredit > 0 ||
    counts.copiesPutOff > 0
  ) {
    return "partial";
  }
  return "ok";
}
