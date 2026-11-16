/**
 * An employee's pay as My pay and the payslip show it (docs/pay.md; group 2's
 * salary flow, pull request 2): which version of each month is in force, a
 * payslip's lines split into earnings and deductions with their totals, and
 * rupees, months and days in words. Kept apart from the pages so a test can
 * read it: vitest here cannot render a component.
 *
 * Rahat never works out a figure the accounts office's sheet did not give:
 * a total is shown as the sheet gave it, or, where the sheet gave none, as
 * the sum of the lines it did give, and "does not add up" is the database's
 * own answer (payslips.adds_up).
 */

export type PayLine = { label: string; amount: number; side: "earning" | "deduction" };

/** The columns of a payslip the employee's screens read. */
export type PayslipRow = {
  id: string;
  /** The month, as its first day: 2026-10-01 is October. */
  month: string;
  version: number;
  paid_on: string | null;
  net: number | string | null;
  gross: number | string | null;
  deductions: number | string | null;
  lines: unknown;
  adds_up: boolean | null;
  sheet_code: string | null;
  created_at: string;
};

export type PayslipView = {
  id: string;
  month: string;
  paidOn: string | null;
  earnings: PayLine[];
  deductions: PayLine[];
  /** The sheet's gross, else the earnings' sum; null with neither. */
  gross: number | null;
  /** The sheet's total deductions, else the deduction lines' sum; null with neither. */
  totalDeductions: number | null;
  net: number | null;
  /** False only when the database found the lines, the sheet's totals and the net disagree (pay_adds_up()). */
  addsUp: boolean;
  code: string | null;
  createdAt: string;
};

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

/**
 * The version of each month in force (the highest; docs/pay.md, "The
 * records"), newest month first. Older versions stay on record for the
 * accounts office; the employee sees the one in force.
 */
export function monthsInForce<T extends { month: string; version: number }>(rows: readonly T[]): T[] {
  const best = new Map<string, T>();
  for (const row of rows) {
    const held = best.get(row.month);
    if (!held || row.version > held.version) best.set(row.month, row);
  }
  return [...best.values()].sort((a, b) => (a.month < b.month ? 1 : a.month > b.month ? -1 : 0));
}

/**
 * A payslip's lines, in the sheet's order. The database holds every line to
 * a label, an amount and a side (pay_lines_are_valid()); anything else is
 * left out here rather than shown wrong.
 */
export function payLines(lines: unknown): PayLine[] {
  if (!Array.isArray(lines)) return [];
  const out: PayLine[] = [];
  for (const line of lines) {
    if (!line || typeof line !== "object") continue;
    const { label, amount, side } = line as Record<string, unknown>;
    if (typeof label !== "string" || !label.trim()) continue;
    if (side !== "earning" && side !== "deduction") continue;
    const n = typeof amount === "number" ? amount : typeof amount === "string" ? Number(amount) : NaN;
    if (!Number.isFinite(n)) continue;
    out.push({ label, amount: n, side });
  }
  return out;
}

/** A rupee amount as the database gave it (numeric may arrive as a number or a string), or null. */
export function rupees(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Lines' sum, counted in paise so 0.1 + 0.2 is 0.3; null for no lines. */
function sum(lines: PayLine[]): number | null {
  if (lines.length === 0) return null;
  return lines.reduce((paise, l) => paise + Math.round(l.amount * 100), 0) / 100;
}

export function payslipView(row: PayslipRow): PayslipView {
  const lines = payLines(row.lines);
  const earnings = lines.filter((l) => l.side === "earning");
  const deductions = lines.filter((l) => l.side === "deduction");
  return {
    id: row.id,
    month: row.month,
    paidOn: row.paid_on,
    earnings,
    deductions,
    gross: rupees(row.gross) ?? sum(earnings),
    totalDeductions: rupees(row.deductions) ?? sum(deductions),
    net: rupees(row.net),
    addsUp: row.adds_up !== false,
    code: row.sheet_code,
    createdAt: row.created_at,
  };
}

/** Rupees in Indian grouping: ₹42,000, ₹1,25,000, ₹1,250.50. */
export function formatRupees(amount: number): string {
  const whole = Math.round(amount * 100) % 100 === 0;
  return `₹${new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount)}`;
}

function parts(iso: string): { year: number; month: number; day: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

/** "October 2026" for 2026-10-01. */
export function monthWords(iso: string): string {
  const p = parts(iso);
  return p ? `${MONTHS[p.month - 1]} ${p.year}` : iso;
}

/** "1 November 2026" for 2026-11-01. */
export function dayWords(iso: string): string {
  const p = parts(iso);
  return p ? `${p.day} ${MONTHS[p.month - 1]} ${p.year}` : iso;
}

/** "Paid on 1 November 2026", or "Not paid yet". */
export function paidWords(paidOn: string | null, notPaid: string): string {
  return paidOn ? `Paid on ${dayWords(paidOn)}` : notPaid;
}

/** The day a timestamp fell on in India, as YYYY-MM-DD: when a payslip was recorded. */
export function indianDay(timestamp: string): string {
  const at = new Date(timestamp);
  if (Number.isNaN(at.getTime())) return timestamp;
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}

/** The month in a payslip's address: "2026-10" for October 2026. */
export function monthSlug(month: string): string {
  return month.slice(0, 7);
}

/** The month an address names ("2026-10"), as its first day, or null for anything else. */
export function monthFromSlug(slug: string): string | null {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(slug);
  if (!m || Number(m[1]) < 2000) return null;
  return `${slug}-01`;
}
