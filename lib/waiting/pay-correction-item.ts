/**
 * The admin's correction of a short-notice absence, made after its month's
 * salary was ticked paid, as an item of "For your information" for whoever
 * looks after salaries (./information.ts; docs/leave.md, "Same-day emergency
 * leave"; audit F-058, the owner's decision of 8 December 2026, with the
 * coordinator's reading 3 of the second build set): the month's unpaid days
 * changed after the money went, so they may need to put the pay right
 * outside Rahat, which calculates no pay (docs/pay.md). It opens that
 * month's Salaries page, which counts the days again. One item for each
 * correction and month, from leave_corrections_after_pay() (migration
 * 20261209150000), read by readLeaveCorrectionsAfterPay (lib/pay/reads.ts).
 *
 * Pure: no Supabase, no React.
 */

import { datesInWords } from "@/lib/leave/view";
import type { LeaveCorrectionRow } from "@/lib/pay/reads";
import { monthSlug, monthWords } from "@/lib/pay/payslip";
import type { InfoItem } from "./information";

export const PAY_CORRECTION_WORDS = {
  what: (name: string, month: string) => `${name}'s leave changed after ${month} was paid`,
  detail: (when: string, paid: boolean, by: string | null) =>
    `${when} is now ${paid ? "paid leave" : "unpaid leave"}${by ? ` · corrected by ${by}` : ""}`,
  action: "Open Salaries",
} as const;

export function payCorrectionItems(slug: string, rows: readonly LeaveCorrectionRow[]): InfoItem[] {
  return rows.map((r) => ({
    key: `pay-correction:${r.absence_id}:${monthSlug(r.month)}:${r.corrected_at}`,
    // With its year: a correction can come at any time, so the month may be of an earlier year.
    what: PAY_CORRECTION_WORDS.what(r.staff_name, monthWords(r.month)),
    detail: PAY_CORRECTION_WORDS.detail(datesInWords(r.starts_on, r.ends_on, null), r.pay === "paid", r.corrector_name),
    arrivedAt: r.corrected_at,
    href: `/${slug}/salaries/${monthSlug(r.month)}`,
    action: PAY_CORRECTION_WORDS.action,
    keptByClearAll: true,
  }));
}
