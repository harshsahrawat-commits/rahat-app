/**
 * Rahat asks families to check their child's details before an official form
 * (Harsh, 22 December 2026; migration 20261225040000): what /api/clock runs
 * each hour, as service_role. The database decides whom to ask today and for
 * which form (family_forms_due(): CBSE's registration for Classes 9 to 12
 * from 1 September, the transfer certificate from 30 days before the last
 * day), asks each family once for each form, and leaves alone one that
 * confirmed in the 30 days before. The family finds the ask in Waiting for
 * you, like one the office sends (lib/waiting/details-check-items.ts).
 * A count only, never a name. Nothing here throws: a failed call is logged,
 * and the next hour tries again.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

export type FormsClock = { failed: boolean; asked: number };

export async function runFormsClock(db: SupabaseClient<Database>): Promise<FormsClock> {
  const { data, error } = await db.rpc("ask_families_before_forms");
  if (error) {
    console.error("[clock] asking families to check details before an official form failed:", error.code, error.message);
    return { failed: true, asked: 0 };
  }
  return { failed: false, asked: typeof data === "number" ? data : 0 };
}

export function formsOutcome(r: FormsClock): "ok" | "failed" {
  return r.failed ? "failed" : "ok";
}

/** Whether the hour had somebody to ask, or could not: an idle hour says nothing about the run. */
export function formsClockHadWork(r: FormsClock): boolean {
  return r.failed || r.asked > 0;
}
