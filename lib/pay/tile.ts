/**
 * The principal's salaries tile on the home page (docs/pay.md, "The home page
 * and the principal's tile"; the owner's decision 3a of 15 November 2026):
 * "58 of 60 staff paid for October 2026", numbers only, never a name or an
 * amount, from pay_month_counts(), which answers the principal and whoever
 * looks after salaries and no one else.
 *
 * Which month: this month once anything is recorded for it, else the month
 * before, since salaries are paid at the start of the next month and the
 * month before is the one a principal asks about until the new month's
 * first record. Who: the principal as the database knows them
 * (schools_i_principal(): the Principal kind, not an in-charge of only some
 * Classes), and the admin, who sees every tile the principal sees (Harsh,
 * 13 December 2026) and holds "Look after salaries" too (#1051). The
 * accounts office has Salaries instead.
 *
 * A failed read is said on the tile ("Couldn't count..."), never shown as a
 * count or left out as if there were nothing to say.
 */

import type { StaffActor } from "@/lib/school/staff-actor";
import { isAdminRole } from "@/lib/roles";
import { readData } from "@/lib/supabase/read-guard";
import { monthWords } from "./payslip";
import { monthOf, previousMonth, type MonthCounts } from "./salaries";
import { PAY_WORDS } from "./words";

/** `recordsThem` is set for the admin, who records salaries herself under Salaries. */
export type PayTile = { month: string; counts: MonthCounts; recordsThem?: true } | { failed: true };

type Actor = Pick<StaffActor, "supabase" | "schoolId" | "role">;

/** One month's three numbers. Throws when the read fails (readData). */
async function countsFor(actor: Actor, month: string): Promise<MonthCounts> {
  const row = readData(await actor.supabase.rpc("pay_month_counts", { p_school: actor.schoolId, p_month: month }))?.[0];
  if (!row) throw new Error("pay_month_counts gave no row");
  return { onStaff: row.on_staff, recorded: row.recorded, paid: row.paid };
}

/** The tile for the principal and the admin, or null for anyone else. */
export async function readPayTile(actor: Actor, today: string): Promise<PayTile | null> {
  // Only a principal's account can be the principal; nobody else but the admin is asked.
  if (!isAdminRole(actor.role) && actor.role !== "principal") return null;
  try {
    // The admin counts as one who looks after salaries (schools_i_pay(), #1051), which
    // leaves her out before her first day at the school: no tile then, not a failed count.
    const asks = isAdminRole(actor.role) ? "schools_i_pay" : "schools_i_principal";
    const leads = readData(await actor.supabase.rpc(asks)) ?? [];
    if (!leads.includes(actor.schoolId)) return null;
    // Both months at once: the month before is the one shown until this one has a record.
    const thisMonth = monthOf(today);
    const before = previousMonth(thisMonth);
    const [now, then] = await Promise.all([countsFor(actor, thisMonth), countsFor(actor, before)]);
    const shown = now.recorded > 0 ? { month: thisMonth, counts: now } : { month: before, counts: then };
    return isAdminRole(actor.role) ? { ...shown, recordsThem: true } : shown;
  } catch (error) {
    // Said on the tile, never shown as a count or left out (the home page still opens).
    console.error("[pay tile] couldn't count the salaries:", error);
    return { failed: true };
  }
}

/** What the tile says: its label, the count large (when there is one), the line under it, and a quieter line. */
export type PayTileWords = { label: string; count: string | null; line: string; detail: string | null; failed: boolean };

export function payTileWords(tile: PayTile): PayTileWords {
  const w = PAY_WORDS.tile;
  if ("failed" in tile) return { label: w.label, count: null, line: w.failed, detail: null, failed: true };
  const month = monthWords(tile.month);
  const { onStaff, recorded, paid } = tile.counts;
  if (recorded === 0) return { label: w.label, count: null, line: w.nothing(month), detail: tile.recordsThem ? w.yours : w.who, failed: false };
  const waiting = recorded - paid;
  return {
    label: w.label,
    count: w.count(paid, onStaff),
    line: w.paidFor(month),
    detail: waiting > 0 ? w.notPaid(waiting) : null,
    failed: false,
  };
}
