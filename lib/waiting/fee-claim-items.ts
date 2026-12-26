/**
 * A family's "I've paid" the school did not receive, as an item of the
 * parent's "For your information" (docs/fees.md, part 7; check 7): Sunita
 * is told the school didn't find her ₹7,000 for Kabir's December, with the
 * school's note, and those months are owed again. One item a claim, kept 30
 * days or until she clears it; it opens Fees. A confirmed one needs no item
 * of its own: its receipt arrives as a document (./document-items.ts).
 *
 * Pure: no Supabase, no React.
 */

import { istDayOf } from "@/lib/admissions/status-view";
import { addDays } from "@/lib/attendance/register";
import { formatRupees } from "@/lib/pay/payslip";
import { INFO_DAYS, type InfoItem } from "./information";

export const FEE_CLAIM_ITEM_COPY = {
  what: (child: string, amount: string) => `The school didn't receive your payment of ${amount} for ${child}`,
  detail: (reference: string, note: string | null) =>
    note ? `Reference ${reference} · The school's note: ${note}` : `Reference ${reference} · Those months are owed again.`,
  open: "Open fees",
} as const;

/** A claim the school marked not received, as the parent endpoint reads it. */
export type NotReceivedClaim = { id: string; studentId: string; amount: number; reference: string; statusNote: string | null; statusAt: string };

/** A parent's notes about one child's payments the school did not receive in the last 30 days. */
export function feeClaimItems(child: { id: string; fullName: string }, claims: readonly NotReceivedClaim[], today: string): InfoItem[] {
  const first = addDays(today, -(INFO_DAYS - 1));
  return claims
    .filter((c) => c.studentId === child.id && istDayOf(c.statusAt) >= first)
    .map((c) => ({
      key: `fee-claim:${c.id}:not-received`,
      what: FEE_CLAIM_ITEM_COPY.what(child.fullName, formatRupees(c.amount)),
      detail: FEE_CLAIM_ITEM_COPY.detail(c.reference, c.statusNote),
      arrivedAt: c.statusAt,
      href: "/parent/fees",
      action: FEE_CLAIM_ITEM_COPY.open,
      keptByClearAll: true,
    }));
}
