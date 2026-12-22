/**
 * The yearly fee certificate for income tax, as the screens read it
 * (docs/fees.md, part 9): a child's tax years from fees_tax_years(), and the
 * words that depend on the year. The family's Fees page, the child's fees
 * page Accounts opens and the printed certificate (lib/fees/tax-page.ts) all
 * take them from here, so none of the three can name another year or law.
 *
 * Two laws, by when the fees were paid (checked 22 December 2026): from
 * 1 April 2026 section 123 of the Income-tax Act, 2025, with Schedule XV,
 * paragraph 1(q) (www.incometaxindia.gov.in/w/schedule-xv-3), which speaks of
 * a "tax year"; before it section 80C(2)(xvii) of the Income-tax Act, 1961
 * (www.incometaxindia.gov.in/w/section-80c-59), and the "financial year".
 *
 * Pure: no Supabase, no React.
 */

import { formatRupees } from "@/lib/pay/payslip";
import { dayInWords } from "@/lib/school/dates";
import type { Database } from "@/lib/supabase/database.types";

type YearRow = Database["public"]["Functions"]["fees_tax_years"]["Returns"][number];

/**
 * Where a year stands, as fees_tax_state_of() decides it:
 *   heads    a head that was paid has no answer yet from the school
 *   none     nothing that was paid counts
 *   due      a certificate can be made, the first or one that replaces it
 *   making   one is being printed
 *   current  the family has one that is still right
 */
export type TaxYearState = "heads" | "none" | "due" | "making" | "current";

export type TaxCertificate = {
  id: string;
  number: string;
  /** YYYY-MM-DD. */
  issuedOn: string;
  /** The last day it counts: 31 March, or the day it was made while the year ran. */
  paidTo: string;
  total: number;
  /** False once a payment it counted was returned or cancelled. */
  stands: boolean;
};

export type TaxYear = {
  /** The year it starts: 2026 for 1 April 2026 to 31 March 2027. */
  year: number;
  state: TaxYearState;
  /** What counts now, in rupees. */
  counted: number;
  /** The heads that were paid and the school hasn't marked yet. */
  unsaid: string[];
  /** The newest certificate the family has, whether or not it is still right. */
  certificate: TaxCertificate | null;
};

const STATES: readonly string[] = ["heads", "none", "due", "making", "current"];

/** The child's years as the database answers them, the newest first. */
export function taxYears(rows: YearRow[]): TaxYear[] {
  return rows.map((r) => ({
    year: r.tax_year,
    // "hidden" is one that was printed but never reached the family: asking
    // for it again shows it, so the screens offer it like one still to make.
    state: STATES.includes(r.state) ? (r.state as TaxYearState) : "due",
    counted: Number(r.counted),
    unsaid: r.unsaid ?? [],
    certificate: r.issue_id && r.number && r.issued_on && r.paid_to
      ? { id: r.issue_id, number: r.number, issuedOn: r.issued_on, paidTo: r.paid_to, total: Number(r.total), stands: r.stands === true }
      : null,
  }));
}

/** 2026 is "2026-27". */
export function taxSpan(year: number): string {
  return `${year}-${String((year + 1) % 100).padStart(2, "0")}`;
}

/** The first tax year of the Income-tax Act, 2025. */
const NEW_ACT_FROM = 2026;

/** What the law of that year calls it: a tax year from 1 April 2026, a financial year before. */
export function taxYearName(year: number): "Tax year" | "Financial year" {
  return year >= NEW_ACT_FROM ? "Tax year" : "Financial year";
}

/** "Tax year 2026-27", "Financial year 2025-26". */
export function taxYearWords(year: number): string {
  return `${taxYearName(year)} ${taxSpan(year)}`;
}

/** The section a parent claims tuition fees under for that year. */
export function taxSection(year: number): string {
  return year >= NEW_ACT_FROM
    ? "section 123 of the Income-tax Act, 2025, read with paragraph 1(q) of Schedule XV"
    : "section 80C(2)(xvii) of the Income-tax Act, 1961";
}

/** The year's last day, 31 March. */
export function taxYearEnd(year: number): string {
  return `${year + 1}-03-31`;
}

/** Whether a certificate was made while its year was still running, so it counts only to that day. */
export function countsSoFar(year: number, paidTo: string): boolean {
  return paidTo < taxYearEnd(year);
}

/** What a screen says of one year, in its own words: the family's in PARENT_COPY.fees.tax, Accounts' in FEES_TAX_WORDS. */
export type TaxYearWords = {
  counts: (amount: string) => string;
  /** While the year runs, before one is made. */
  running: string;
  issued: (number: string, total: string, day: string) => string;
  /** Under one that was made while its year ran. */
  soFar: (day: string) => string;
  changed: (number: string) => string;
  lapsed: (number: string) => string;
  /** One they have, when nothing paid in its year counts any more: the school marked its heads Not counted since. */
  emptied: (number: string) => string;
  heads: (heads: string) => string;
  none: string;
  making: string;
};

/** One year's lines, and what can be done: get a certificate, download the one that is right, or neither. */
export function taxYearView(y: TaxYear, w: TaxYearWords, today: string): { lines: string[]; action: "get" | "download" | null } {
  const had = y.certificate;
  const lines: string[] = [];
  if (had && !had.stands) lines.push(w.lapsed(had.number));
  if (had?.stands && (y.state === "current" || y.state === "heads")) {
    lines.push(w.issued(had.number, formatRupees(had.total), dayInWords(had.issuedOn) ?? had.issuedOn));
    if (countsSoFar(y.year, had.paidTo)) lines.push(w.soFar(dayInWords(had.paidTo) ?? had.paidTo));
  }
  if (y.state === "current") return { lines, action: "download" };
  if (y.state === "heads") return { lines: [...lines, w.heads(y.unsaid.join(", "))], action: had?.stands ? "download" : null };
  if (y.state === "none") return { lines: [...lines, ...(had?.stands ? [w.emptied(had.number)] : []), w.none], action: null };
  if (y.state === "making") return { lines: [...lines, w.making], action: null };
  if (had?.stands) lines.push(w.changed(had.number));
  lines.push(w.counts(formatRupees(y.counted)));
  if (today <= taxYearEnd(y.year)) lines.push(w.running);
  return { lines, action: "get" };
}

/** A year the screens send back, or null when it isn't one. */
export function taxYearFrom(value: unknown): number | null {
  const n = typeof value === "number" ? value : typeof value === "string" && /^\d{4}$/.test(value) ? Number(value) : NaN;
  return Number.isInteger(n) && n >= 2000 && n <= 2100 ? n : null;
}
