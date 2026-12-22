/**
 * Hand-overs of an admin account that nobody finished, on Rahat's clock
 * (audit F-039; review of #1571, finding 5): what /api/clock runs each hour,
 * as service_role. admin_hand_ons_to_finish() lists those whose server
 * stopped after the database changed (migration 20261223150000), settled for
 * fifteen minutes so the clock never races a press of Hand on: the sign-in
 * still to move and both addresses still to tell, or the person before's
 * diary copies still in Supermemory. Each is finished as the action finishes
 * it (./hand-on-finish.ts).
 *
 * Counts only, never a name, an address or an id. Nothing here throws: what
 * could not be finished is counted and listed again next hour. An address
 * another sign-in took waits for the principal to press Hand on again with
 * another one; meanwhile each hour ends the account's sessions again.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { MemoryCopy } from "@/lib/memory/copy.mjs";
import type { Database } from "@/lib/supabase/database.types";
import { finishSignIn, removeCopies } from "./hand-on-finish";

type Db = SupabaseClient<Database>;

/** Hand-overs one run finishes at most; there are a handful a year. */
export const HAND_ONS_PER_RUN = 20;

export type HandOnClockCounts = {
  /** Sign-ins moved, with both addresses told. */
  signedIn: number;
  /** Hand-overs whose diary copies were removed. */
  copiesRemoved: number;
  /** Left for a later hour: an address another sign-in took, copies Supermemory kept, or the time ran out. */
  waiting: number;
  /** Sign-ins that could not move. */
  failed: number;
  /** The list could not be read. */
  listFailed: boolean;
};

export type HandOnClockOptions = {
  copy: MemoryCopy | null;
  send?: Parameters<typeof finishSignIn>[2];
  now?: () => number;
  /** No hand-over starts at or after this moment (ms). */
  stopBy?: number;
};

export async function runHandOnClock(db: Db, options: HandOnClockOptions): Promise<HandOnClockCounts> {
  const now = options.now ?? Date.now;
  const counts: HandOnClockCounts = { signedIn: 0, copiesRemoved: 0, waiting: 0, failed: 0, listFailed: false };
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
    if (row.sign_in && row.user_id && row.next_email) {
      const signIn = await finishSignIn(
        db,
        {
          handOver: row.hand_over,
          userId: row.user_id,
          school: row.school_name,
          by: row.by_name || "Your school",
          previousName: row.previous_name ?? "",
          previousEmail: row.previous_email || null,
          nextName: row.next_name ?? "",
          nextEmail: row.next_email,
        },
        options.send,
      );
      if (signIn.ok) counts.signedIn += 1;
      else if (signIn.reason === "taken") counts.waiting += 1;
      else counts.failed += 1;
    }
    if (row.copies.length > 0) {
      const copies = row.user_id
        ? await removeCopies(db, options.copy, { handOver: row.hand_over, schoolId: row.school_id, userId: row.user_id, copies: row.copies })
        : "left";
      if (copies === "removed") counts.copiesRemoved += 1;
      else if (copies === "left") counts.waiting += 1;
    }
  }
  return counts;
}

/** Whether the hour had a hand-over to finish; most hours have none, and an idle "ok" would hide a run whose other parts failed. */
export function handOnClockHadWork(c: HandOnClockCounts): boolean {
  return c.listFailed || c.signedIn + c.copiesRemoved + c.waiting + c.failed > 0;
}

export function handOnOutcome(c: HandOnClockCounts): "ok" | "partial" | "failed" {
  if (c.listFailed) return "failed";
  if (c.failed === 0) return "ok";
  return c.signedIn + c.copiesRemoved > 0 ? "partial" : "failed";
}
