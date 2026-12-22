/**
 * The steps of a hand-over of an admin account left after its transaction, on
 * Rahat's clock (audit F-039; reviews of #1571): what /api/clock runs each
 * hour, as service_role. admin_hand_ons_to_finish() (migration
 * 20261223150000) lists, fifteen minutes after a hand-over, each step not yet
 * written: the next person's address to tell (only on the account's latest
 * hand-over, while its sign-in is still that address), the address before to
 * tell, and the person before's diary copies to remove. Each is done as the
 * action does it (./hand-on-finish.ts), and written once done, so a note that
 * did not go is tried again next hour, until 12 hours after the hand-over,
 * when the database stops listing it; copies are listed until they are gone.
 *
 * Counts only, never a name, an address or an id. Nothing here throws: what
 * could not be done is counted and listed again next hour, within those limits.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { MemoryCopy } from "@/lib/memory/copy.mjs";
import type { Database } from "@/lib/supabase/database.types";
import { removeCopies, tellAddresses, type Senders, type Told } from "./hand-on-finish";

type Db = SupabaseClient<Database>;

/** Hand-overs one run finishes at most; there are a handful a year. */
export const HAND_ONS_PER_RUN = 20;

export type HandOnClockCounts = {
  /** Notes that went. */
  told: number;
  /** Hand-overs whose diary copies were removed. */
  copiesRemoved: number;
  /** Left for a later hour: no email or Supermemory key on this copy of Rahat, copies Supermemory kept, or the time ran out. */
  waiting: number;
  /** Notes that did not go; each is tried again next hour, until 12 hours after its hand-over. */
  failed: number;
  /** The list could not be read. */
  listFailed: boolean;
};

export type HandOnClockOptions = {
  copy: MemoryCopy | null;
  send?: Senders;
  now?: () => number;
  /** No hand-over starts at or after this moment (ms). */
  stopBy?: number;
};

function count(counts: HandOnClockCounts, told: Told): void {
  if (told === "told") counts.told += 1;
  else if (told === "failed") counts.failed += 1;
  else if (told === "skipped") counts.waiting += 1;
}

export async function runHandOnClock(db: Db, options: HandOnClockOptions): Promise<HandOnClockCounts> {
  const now = options.now ?? Date.now;
  const counts: HandOnClockCounts = { told: 0, copiesRemoved: 0, waiting: 0, failed: 0, listFailed: false };
  const { data, error } = await db.rpc("admin_hand_ons_to_finish", { p_limit: HAND_ONS_PER_RUN });
  if (error) {
    console.error("[clock] admin_hand_ons_to_finish failed:", error.code, error.message);
    counts.listFailed = true;
    return counts;
  }
  const rows = data ?? [];
  for (const [i, row] of rows.entries()) {
    if (now() >= (options.stopBy ?? Infinity)) {
      counts.waiting += rows.length - i;
      break;
    }
    const tellNext = row.tell_next && !!row.next_email;
    const tellBefore = row.tell_before && !!row.previous_email;
    if (tellNext || tellBefore) {
      const told = await tellAddresses(
        db,
        {
          handOver: row.hand_over,
          schoolId: row.school_id,
          school: row.school_name,
          by: row.by_name || "Your school",
          previousName: row.previous_name ?? "",
          previousEmail: row.previous_email || null,
          nextName: row.next_name ?? "",
          nextEmail: row.next_email ?? "",
        },
        { next: tellNext, before: tellBefore },
        options.send,
      );
      count(counts, told.next);
      count(counts, told.before);
    }
    if (row.copies.length > 0) {
      const copies = row.user_id
        ? await removeCopies(db, options.copy, { handOver: row.hand_over, schoolId: row.school_id, userId: row.user_id, copies: row.copies }, { record: true })
        : "left";
      if (copies === "removed") counts.copiesRemoved += 1;
      else if (copies === "left") counts.waiting += 1;
    }
  }
  return counts;
}

/** Whether the hour had a hand-over to finish; most hours have none, and an idle "ok" would hide a run whose other parts failed. */
export function handOnClockHadWork(c: HandOnClockCounts): boolean {
  return c.listFailed || c.told + c.copiesRemoved + c.waiting + c.failed > 0;
}

/** A note that did not go makes the hour partial, or failed when nothing else was done, so it is never counted as told. */
export function handOnOutcome(c: HandOnClockCounts): "ok" | "partial" | "failed" {
  if (c.listFailed) return "failed";
  if (c.failed === 0) return "ok";
  return c.told + c.copiesRemoved > 0 ? "partial" : "failed";
}
