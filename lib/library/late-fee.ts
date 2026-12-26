/**
 * The school's own late fee for a library book a child brings back late, as
 * its Loan rules page types it (docs/library.md, part 3): none, an amount for
 * each day late with the most for one book, or one amount for each late book.
 *
 * The limits are the database's own checks (library_late_fee_rules, migration
 * 20261224220000), repeated here only so a mistake comes back in words. What
 * a late book costs is worked out by the database alone. Pure, tested without
 * a database.
 */

import { amountFrom } from "@/lib/fees/plan-form";

export type LateFee = { charged: "day" | "book"; amount: number; most: number | null };
export const CHARGES = ["none", "day", "book"] as const;
export type Charged = (typeof CHARGES)[number];

export const LATE_FEE_LIMITS = { amount: 10_000, most: 100_000 } as const;

export type LateFeeProblem = "charged" | "amount" | "most";

/** What was typed: the late fee, null for none, or what is wrong. */
export function lateFeeFrom(raw: { charged: string; amount: string; most: string }): { ok: true; fee: LateFee | null } | { ok: false; problem: LateFeeProblem } {
  const { charged } = raw;
  if (charged === "none") return { ok: true, fee: null };
  if (charged !== "day" && charged !== "book") return { ok: false, problem: "charged" };
  const amount = amountFrom(raw.amount);
  if (!amount || amount > LATE_FEE_LIMITS.amount) return { ok: false, problem: "amount" };
  // One amount for the whole book has no "at most": what stands in that box counts for nothing.
  const most = charged === "day" ? amountFrom(raw.most) : undefined;
  if (most === null || (most !== undefined && (most < amount || most > LATE_FEE_LIMITS.most))) return { ok: false, problem: "most" };
  return { ok: true, fee: { charged, amount, most: most ?? null } };
}
