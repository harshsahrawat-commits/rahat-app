/**
 * A month of the person's own pay, paid, as an item of their "For your
 * information" (./information.ts; docs/pay.md, "The home page and the
 * principal's tile"; the salary flow's build order, reading 3): "October
 * salary paid on 1 November", opening that month's payslip on My pay. Never
 * the amount: staffroom screens are shared, and the amount is one click away.
 *
 * One item per month whose payslip in force says paid, arriving when that day
 * paid was first recorded (the first of the versions in a row, up to the one
 * in force, that give the same day), and kept 30 days from then. So a
 * correction that keeps the day (the amounts put right) is the same news,
 * neither new again nor kept longer, and its key, the month and the day
 * paid, is the one the person may have cleared; a new day ("paid on 3
 * November" after all) is new news. A month put back to "not paid yet" has
 * no item. Read by readMyPaidNews (lib/pay/reads.ts), the person's own
 * payslips only.
 *
 * Pure: no Supabase, no React.
 */

import { addDays } from "@/lib/attendance/register";
import type { PaidNewsRow } from "@/lib/pay/reads";
import { dayWords, indianDay, monthSlug, monthWords } from "@/lib/pay/payslip";
import { PAY_WORDS } from "@/lib/pay/words";
import { INFO_DAYS, type InfoItem } from "./information";

/** The key it keeps in cleared_items: the month and the day paid. */
export const payPaidKey = (month: string, paidOn: string) => `pay-paid:${monthSlug(month)}:${paidOn}`;

/** "October" for 2026-10-01; "1 November" for 2026-11-01. */
const monthName = (month: string) => monthWords(month).replace(/ \d{4}$/, "");
const dayAndMonth = (day: string) => dayWords(day).replace(/ \d{4}$/, "");

/**
 * The items for the person's paid months, from every version of the months
 * recorded lately (newest month first, each month's highest version first,
 * as readMyPaidNews gives them).
 */
export function payPaidItems(slug: string, rows: readonly PaidNewsRow[], today: string): InfoItem[] {
  const first = addDays(today, -(INFO_DAYS - 1));
  const byMonth = new Map<string, PaidNewsRow[]>();
  for (const row of rows) byMonth.set(row.month, [...(byMonth.get(row.month) ?? []), row]);
  const items: InfoItem[] = [];
  for (const [month, versions] of byMonth) {
    versions.sort((a, b) => b.version - a.version);
    // The highest version is the one in force.
    const inForce = versions[0]!;
    if (!inForce.paid_on) continue;
    // When this day was first recorded: back through the versions while they give the same day.
    let since = inForce;
    for (const v of versions.slice(1)) {
      if (v.paid_on !== inForce.paid_on || v.version !== since.version - 1) break;
      since = v;
    }
    if (indianDay(since.created_at) < first) continue;
    items.push({
      key: payPaidKey(month, inForce.paid_on),
      what: PAY_WORDS.info.what(monthName(month), dayAndMonth(inForce.paid_on)),
      detail: PAY_WORDS.info.detail(monthWords(month)),
      arrivedAt: since.created_at,
      href: `/${slug}/pay/${monthSlug(month)}`,
      action: PAY_WORDS.info.action,
    });
  }
  return items;
}
