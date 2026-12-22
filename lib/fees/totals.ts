/**
 * The sums behind the Fees page by Class (docs/fees.md, part 2): what each
 * child owes for this month and for the session so far, from the database's
 * own month-by-month lines (fee_school_months(), fee_child_months()), added
 * up by Section and by Class. Nothing here works out a fee: the database
 * does, and this only adds its answers up.
 *
 * Pure, so it is tested without a database.
 */

/** One child's month, as fee_school_months() gives it; `paid` is what stands paid of it (fees part 3). */
export type ChildMonth = { student_id: string; month: string; due: number; paid?: number };

/** `paidSoFar` is what stands paid of the months up to and including this one. */
export type ChildTotals = { thisMonth: number; soFar: number; session: number; paidSoFar: number };

/** "2026-12-01", the first of the month a day is in. */
export function firstOfMonth(day: string): string {
  return `${day.slice(0, 7)}-01`;
}

/**
 * Each child's totals: this month's due, everything due up to and including
 * this month and what stands paid of it, and the whole session's. Amounts are added in paise, so ₹0.10
 * three times is ₹0.30 and never ₹0.30000000000000004.
 */
export function totalsByChild(rows: readonly ChildMonth[], today: string): Map<string, ChildTotals> {
  const month = firstOfMonth(today);
  const paise = new Map<string, ChildTotals>();
  for (const row of rows) {
    const due = Math.round(Number(row.due) * 100);
    const t = paise.get(row.student_id) ?? { thisMonth: 0, soFar: 0, session: 0, paidSoFar: 0 };
    t.session += due;
    if (row.month <= month) {
      t.soFar += due;
      t.paidSoFar += Math.round(Number(row.paid ?? 0) * 100);
    }
    if (row.month === month) t.thisMonth += due;
    paise.set(row.student_id, t);
  }
  return new Map(
    [...paise].map(([id, t]) => [id, { thisMonth: t.thisMonth / 100, soFar: t.soFar / 100, session: t.session / 100, paidSoFar: t.paidSoFar / 100 }]),
  );
}

/** The totals of several children added up, in paise. */
export function addTotals(all: Iterable<ChildTotals | undefined>): ChildTotals {
  let thisMonth = 0;
  let soFar = 0;
  let session = 0;
  let paidSoFar = 0;
  for (const t of all) {
    if (!t) continue;
    thisMonth += Math.round(t.thisMonth * 100);
    soFar += Math.round(t.soFar * 100);
    session += Math.round(t.session * 100);
    paidSoFar += Math.round(t.paidSoFar * 100);
  }
  return { thisMonth: thisMonth / 100, soFar: soFar / 100, session: session / 100, paidSoFar: paidSoFar / 100 };
}

/** "2026-12" from a month box, as the first of that month; null when it is not one. */
export function monthBox(raw: unknown): string | null {
  if (typeof raw !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(raw.trim())) return null;
  return `${raw.trim()}-01`;
}
