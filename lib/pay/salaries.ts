/**
 * The rules behind Salaries, the accounts office's view of every employee's
 * pay (docs/pay.md; group 2's salary flow, pull request 3; the owner's 3a of
 * 15 November 2026): which months the page lists, who was on the staff in a
 * month, each person's version in force, and the month's counts. Kept apart
 * from the pages so a test can read them: vitest here cannot render a
 * component.
 *
 * "On the staff in a month" is the database's own rule (pay_on_staff() and
 * pay_month_counts(), migration 20261115220000_salaries.sql): joined on or
 * before the month's last day, or no joining day, and left on or after its
 * first day, or not left. Everyone counts, staff who never sign in too
 * (drivers, guards), since they are paid too (the build order's reading 9).
 */

import { rupees } from "./payslip";

/**
 * Which holder of an admin account a month's payslip belongs to, given the
 * first month of each holder after the first (admin_hand_over_months(),
 * 20261223150000): 0 for the first holder, one more for each hand-over whose
 * next holder's months had begun by then. pay_names_in_month() names the
 * person before for exactly the months whose holder is not the last, and the
 * pay sheet counts an employee code only from payslips of the same holder as
 * the sheet's month, so Anita's code never means Kavita in Kavita's months.
 */
export function holderOf(firstMonths: readonly string[], month: string): number {
  return firstMonths.filter((first) => first <= month).length;
}

/** At most this many months on Salaries' list; an older one opens by "Other month". */
export const MONTHS_LISTED = 24;

/** The month a day falls in, as its first day: 2026-11-16 is 2026-11-01. */
export function monthOf(day: string): string {
  return `${day.slice(0, 7)}-01`;
}

/** The month before, as its first day. */
export function previousMonth(month: string): string {
  const y = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  return m === 1 ? `${y - 1}-12-01` : `${y}-${String(m - 1).padStart(2, "0")}-01`;
}

/** A month's last day: 2026-02-01 gives 2026-02-28. */
export function monthEnd(month: string): string {
  const y = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${month.slice(0, 7)}-${String(last).padStart(2, "0")}`;
}

/**
 * The months Salaries lists, newest first: this month and the one before
 * (so the accounts office can start), and every month with a save, the newest
 * MONTHS_LISTED of them. None after this month: a month is recorded once it
 * has come (pay_recorder()).
 */
export function salaryMonths(saved: readonly string[], thisMonth: string): string[] {
  const months = new Set<string>([thisMonth, previousMonth(thisMonth)]);
  for (const m of saved) if (m <= thisMonth) months.add(m);
  return [...months].sort().reverse().slice(0, MONTHS_LISTED);
}

export type StaffRow = { id: string; full_name: string | null; joined_on: string | null; left_on: string | null };

/** Whether a member of staff was on the staff on some day of a month, as pay_on_staff() asks. */
export function onStaffIn(person: Pick<StaffRow, "joined_on" | "left_on">, month: string): boolean {
  return (person.joined_on === null || person.joined_on <= monthEnd(month)) && (person.left_on === null || person.left_on >= month);
}

/** The columns of a month's payslip Salaries' list reads. */
export type MonthSlipRow = {
  id: string;
  staff_id: string;
  version: number;
  paid_on: string | null;
  net: number | string | null;
  adds_up: boolean | null;
  sheet_code: string | null;
};

export type SalaryRow = {
  staffId: string;
  /** The name on the staff list, or null for someone recorded with none yet. */
  name: string | null;
  /** The person's payslip in force for the month, or null when nothing is recorded. */
  slipId: string | null;
  paidOn: string | null;
  net: number | null;
  /** False only when the database found the lines and the net disagree. */
  addsUp: boolean;
  code: string | null;
};

/**
 * Everyone on the staff in a month with their payslip in force, if any, by
 * name (those with no name last). A payslip of someone no longer counted on
 * the staff that month is not listed: the counts and the ticks ask the same.
 */
export function salaryRows(staff: readonly StaffRow[], slips: readonly MonthSlipRow[], month: string): SalaryRow[] {
  // Each person's highest version is the one in force.
  const inForce = new Map<string, MonthSlipRow>();
  for (const s of slips) {
    const held = inForce.get(s.staff_id);
    if (!held || s.version > held.version) inForce.set(s.staff_id, s);
  }
  return staff
    .filter((p) => onStaffIn(p, month))
    .map((p) => {
      const s = inForce.get(p.id) ?? null;
      return {
        staffId: p.id,
        name: p.full_name?.trim() || null,
        slipId: s?.id ?? null,
        paidOn: s?.paid_on ?? null,
        net: s ? rupees(s.net) : null,
        addsUp: s?.adds_up !== false,
        code: s?.sheet_code ?? null,
      };
    })
    .sort((a, b) => {
      if (a.name === null || b.name === null) return a.name === b.name ? a.staffId.localeCompare(b.staffId) : a.name === null ? 1 : -1;
      return a.name.localeCompare(b.name, "en-IN", { sensitivity: "base" }) || a.staffId.localeCompare(b.staffId);
    });
}

export type MonthCounts = { onStaff: number; recorded: number; paid: number };

/** How many are on the list, how many have a payslip, and how many are paid: pay_month_counts()'s three numbers. */
export function monthCounts(rows: readonly SalaryRow[]): MonthCounts {
  return {
    onStaff: rows.length,
    recorded: rows.filter((r) => r.slipId !== null).length,
    paid: rows.filter((r) => r.paidOn !== null).length,
  };
}

/** A day moved by n days, in calendar arithmetic. */
function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/**
 * The days Tick paid offers for a month, as mark_pay() takes them: from 31
 * days before the month to 400 days after its first day, and never after
 * today. The day it starts on is the 1st of the next month, the usual pay
 * day, or today while that has not come.
 */
export function payDays(month: string, today: string): { min: string; max: string; start: string } {
  const max = [today, addDays(month, 400)].sort()[0]!;
  const y = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
  return { min: addDays(month, -31), max, start: next <= max ? next : max };
}

/**
 * What is wrong with a day paid for a month, as mark_pay() and
 * record_pay_sheet() refuse it: "later" after today, "far" before 31 days
 * ahead of the month or more than 400 days after its first day; null when
 * the day will do.
 */
export function payDayProblem(paidOn: string, month: string, today: string): "later" | "far" | null {
  if (paidOn > today) return "later";
  if (paidOn < addDays(month, -31) || paidOn > addDays(month, 400)) return "far";
  return null;
}
