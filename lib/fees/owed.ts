/**
 * A child's fee lines grouped month by month, and what can still be paid of
 * each (docs/fees.md, part 4). The child's fees page shows the months from
 * byMonth() and starts each Record payment amount at what owedMonths() says
 * is still owed: what a head is due less what stands paid of it, so a month
 * Kabir's family has half paid starts at the half still owed, never at the
 * whole amount. The database refuses a payment over what is owed
 * (fees_pay_too_much); this only fills in the boxes.
 */

import { monthWords } from "@/lib/pay/payslip";
import type { FeeLine } from "@/lib/fees/reads";

/** A month as Record payment offers it: each head with what is still owed of it. */
export type OwedMonth = { month: string; label: string; lines: { headId: string; head: string; owed: number }[] };

export type FeeMonth = { month: string; lines: FeeLine[]; total: number; paid: number };

/** Rupees to the paisa, without the float's leftovers (0.1 + 0.2). */
const paise = (n: number) => Math.round(n * 100) / 100;

/** The lines grouped by month, in the order the database gives them, with what each month is due and has paid. */
export function byMonth(lines: readonly FeeLine[]): FeeMonth[] {
  const months: FeeMonth[] = [];
  for (const line of lines) {
    let m = months.find((x) => x.month === line.month);
    if (!m) {
      m = { month: line.month, lines: [], total: 0, paid: 0 };
      months.push(m);
    }
    m.lines.push(line);
    m.total = paise(m.total + line.due);
    m.paid = paise(m.paid + line.paid);
  }
  return months.sort((a, b) => a.month.localeCompare(b.month));
}

/**
 * What can still be paid, month by month: each line's due less what stands
 * paid of it. A head paid in full is left out, and so is a month with
 * nothing left to pay.
 */
export function owedMonths(lines: readonly FeeLine[]): OwedMonth[] {
  return byMonth(lines)
    .map((m) => ({
      month: m.month,
      label: monthWords(m.month),
      lines: m.lines
        .map((l) => ({ headId: l.headId, head: l.choice ? `${l.head} · ${l.choice}` : l.head, owed: paise(l.due - l.paid) }))
        .filter((l) => l.owed > 0),
    }))
    .filter((m) => m.lines.length > 0);
}

/** What a leaving child's family owes up to the last day (readLeaverOwed()), and whether the child's fees page reaches every month of it, this year's or, under Earlier years, an earlier year's (#1606). */
export type LeaverOwed = { amount: number; months: string[]; onFeesPage: boolean };

/**
 * The last day a leaving child's fees are counted to on the child's page: the
 * day the office recorded, or else the day the family told the school, so
 * whoever keeps fees can follow it up during the notice period (audit F-021,
 * item d55). None once the admission was taken back as a mistake.
 */
export function leaverOwedDay(child: { takenBack: boolean; leftOn: string | null; toldLastDay: string | null }): string | null {
  return child.takenBack ? null : (child.leftOn ?? child.toldLastDay ?? null);
}

/**
 * What a leaving child's family still owes, all months together, and which
 * months: the sum of owedMonths(), so a month half paid counts only its
 * unpaid half. What a family said it paid and waits for Accounts to confirm
 * is still owed until Accounts confirms it, as on the child's fees page.
 * Nothing after the month of the last day counts (CBSE Bye-Laws 7.4): the
 * database stops charging there once the leaving is recorded
 * (fee_months_of()), but a family that has only told the school is still
 * charged to the end of the session, so the later months are dropped here.
 */
export function stillOwed(lines: readonly FeeLine[], lastDay: string): { amount: number; months: string[] } {
  const until = lastDay.slice(0, 7);
  const months = owedMonths(lines.filter((l) => l.month.slice(0, 7) <= until));
  const amount = months.reduce((sum, m) => paise(sum + m.lines.reduce((s, l) => paise(s + l.owed), 0)), 0);
  return { amount, months: months.map((m) => m.month) };
}
