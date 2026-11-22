/**
 * Reading the accounts office's month sheet (docs/pay.md, "Uploading the
 * month's sheet"; group 2's salary flow, pull request 4; the owner's 2a of 15
 * November 2026: "the accounts office uploads one Excel sheet a month from
 * whatever it already uses"). The sheet arrives as rows of words (an Excel
 * file's first visible sheet, or a CSV), and this finds its headings row,
 * reads each column's heading as what it holds (Rahat's guess, the layout the
 * school used last time, or the accounts office's own choice), and reads
 * each person's row: who it is, the amounts, the lines and the day paid.
 *
 * No model reads the sheet (the build order's reading 7): the headings are
 * matched to the words salary registers use, and the accounts office
 * corrects any column Rahat read wrongly before anything is saved. Rahat
 * works out no figure: every amount is the sheet's own, and a row whose
 * lines, totals and net disagree is saved as it is and shown as not adding
 * up, as pay_adds_up() decides (migration 20261115220000_salaries.sql).
 * Matching each row to a member of staff is lib/pay/match.ts.
 */

import type { PayLine } from "./payslip";

/** A file larger than this is refused before it is read. */
export const SHEET_MAX_BYTES = 2 * 1024 * 1024;
/** At most this many people in one sheet, as record_pay_sheet() takes. */
export const SHEET_MAX_ROWS = 2000;
/** Columns read from each row; a register rarely has half as many. */
export const SHEET_MAX_COLUMNS = 60;
/** A payslip holds at most this many lines, as pay_lines_are_valid() takes. */
export const MAX_LINES = 40;
/** The headings row is looked for in the first rows only, under any title the register has (also the onboarding's reading, lib/adapting/proposals.ts). */
export const HEADING_ROWS = 15;
/** A line's label is at most this long, as pay_lines_are_valid() takes (also the onboarding's pay line names, lib/adapting/proposals.ts). */
export const LABEL_CHARS = 60;

/** What a column holds. "skip" is a column Rahat leaves out (a serial number, a bank account, a remark). */
export const ROLES = ["skip", "name", "code", "email", "paidOn", "earning", "deduction", "gross", "deductions", "net"] as const;
export type Role = (typeof ROLES)[number];

/** The roles one column at most may hold; earnings and deductions can be many. */
const SINGLE: Role[] = ["name", "code", "email", "paidOn", "gross", "deductions", "net"];
const IDENTITY: Role[] = ["name", "code", "email"];

export type Column = { index: number; heading: string; role: Role };

/** A layout as pay_batches keeps it, so the next month's sheet is read the same way. */
export type Layout = { sheet: string; header_row: number; columns: { heading: string; role: Role }[] };

/**
 * A heading's words without case, punctuation or extra spaces: "Basic Pay (₹)"
 * is "basic pay". Letters of any script count, so a heading in Hindi keeps its
 * own key and is remembered as itself, not as an empty one shared by all.
 */
export function headingKey(heading: string): string {
  return heading
    .toLowerCase()
    .replace(/\(.*?\)/g, " ")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();
}

/** At most n characters, counted as the database counts them (char_length), never splitting one. */
export function cut(words: string, n: number): string {
  const chars = Array.from(words);
  return chars.length <= n ? words : chars.slice(0, n).join("");
}

// A Map, so a heading such as "Constructor" never reads a plain object's own properties.
const GUESSES = new Map<string, Role>();
function know(role: Role, ...keys: string[]) {
  for (const k of keys) GUESSES.set(k, role);
}
know("name", "name", "employee name", "staff name", "emp name", "name of employee", "name of the employee", "full name", "employee", "teacher name");
know("code", "employee code", "emp code", "code", "employee id", "emp id", "staff id", "staff code", "id", "employee no", "emp no", "employee number", "payroll id");
know("email", "email", "e mail", "email id", "e mail id", "email address", "mail");
know("paidOn", "paid on", "date paid", "payment date", "pay date", "paid date", "date of payment", "salary date", "credited on", "credit date", "salary paid on");
know("gross", "gross", "gross pay", "gross salary", "gross earnings", "total earnings", "gross total", "total gross", "earnings total");
know("deductions", "total deductions", "total deduction", "deductions", "deduction", "deductions total");
know("net", "net", "net pay", "net salary", "net payable", "take home", "net amount", "amount payable", "net paid", "in hand", "net take home", "net pay amount");
know(
  "earning",
  "basic", "basic pay", "basic salary", "hra", "house rent allowance", "da", "dearness allowance", "conveyance", "conveyance allowance",
  "ta", "transport allowance", "travel allowance", "special allowance", "medical allowance", "cca", "city compensatory allowance",
  "bonus", "arrears", "arrear", "overtime", "ot", "incentive", "lta", "leave travel allowance", "grade pay", "agp", "pay",
  "other allowance", "other allowances", "allowances", "washing allowance", "uniform allowance", "education allowance",
);
know(
  "deduction",
  "pf", "epf", "provident fund", "employee pf", "pf employee", "esi", "esic", "employee esi", "tds", "income tax", "income tax tds",
  "it", "tax", "professional tax", "prof tax", "p tax", "pt", "lwf", "labour welfare fund", "loan", "loan recovery", "advance",
  "salary advance", "advance recovery", "lop", "loss of pay", "leave deduction", "absent deduction", "other deduction",
  "other deductions", "gpf", "nps", "insurance", "group insurance", "gis", "welfare fund", "fine",
);

/** Rahat's own reading of a heading, or "skip" when it does not know it. */
export function guessRole(heading: string): Role {
  const key = headingKey(heading);
  if (!key) return "skip";
  const known = GUESSES.get(key);
  if (known) return known;
  if (/\ballowance\b/.test(key)) return "earning";
  if (/\b(deduction|recovery)\b/.test(key)) return "deduction";
  return "skip";
}

/** The row (counted from 0) that holds the headings: the first with a column naming who and another Rahat knows. */
export function findHeadings(rows: string[][]): number | null {
  for (let r = 0; r < Math.min(rows.length, HEADING_ROWS); r++) {
    const roles = rows[r]!.map(guessRole);
    if (roles.some((x) => IDENTITY.includes(x)) && roles.filter((x) => x !== "skip").length >= 2) return r;
  }
  return null;
}

/**
 * Each column of the headings row with what it holds: the accounts office's
 * choice where it made one (one role per column, in order), else the role
 * the school's last sheet gave the same heading, else Rahat's guess.
 */
export function readColumns(headings: string[], remembered: Layout | null, chosen: Role[] | null): Column[] {
  const before = new Map(
    (remembered?.columns ?? []).map((c) => [layoutKey(c.heading), c.role] as const).filter(([key]) => key !== ""),
  );
  const columns: Column[] = [];
  headings.slice(0, SHEET_MAX_COLUMNS).forEach((raw, index) => {
    const heading = tidy(raw);
    if (!heading) return;
    columns.push({ index, heading, role: guessRole(heading) });
  });
  const usable = chosen && chosen.length === columns.length && chosen.every((r) => (ROLES as readonly string[]).includes(r));
  return columns.map((c, i) => ({ ...c, role: usable ? chosen![i]! : (before.get(layoutKey(c.heading)) ?? c.role) }));
}

/**
 * A heading as a layout keeps it and is looked up by: its key, cut to 60
 * characters, so a heading longer than that is still found next month.
 */
function layoutKey(heading: string): string {
  return cut(headingKey(heading), 60).trim();
}

/** The most a layout weighs as JSON: pay_batches takes 8,000 bytes as Postgres writes it, with a space after each colon and comma. */
const LAYOUT_BYTES = 7000;

/**
 * The columns as pay_batches keeps them for next month: each heading by its
 * key, which is how readColumns() looks it up. A sheet of very many long
 * headings keeps what fits, the columns Rahat does not use given up first.
 */
export function layoutOf(sheet: string, headerRow: number, columns: Column[]): Layout {
  let kept = columns
    .map((c) => ({ heading: layoutKey(c.heading), role: c.role }))
    .filter((c) => c.heading !== "");
  const layout = (): Layout => ({ sheet: cut(sheet, 60), header_row: headerRow, columns: kept });
  const bytes = () => new TextEncoder().encode(JSON.stringify(layout())).length;
  if (bytes() > LAYOUT_BYTES) kept = kept.filter((c) => c.role !== "skip");
  while (kept.length > 0 && bytes() > LAYOUT_BYTES) kept = kept.slice(0, -1);
  return layout();
}

/** What is wrong with the columns as a whole, before any row is read. */
export type ColumnProblem = { kind: "twoColumns"; role: Role } | { kind: "noOne" } | { kind: "tooManyLines" };

export function columnProblems(columns: Column[]): ColumnProblem[] {
  const problems: ColumnProblem[] = [];
  for (const role of SINGLE) {
    if (columns.filter((c) => c.role === role).length > 1) problems.push({ kind: "twoColumns", role });
  }
  if (!columns.some((c) => IDENTITY.includes(c.role))) problems.push({ kind: "noOne" });
  if (columns.filter((c) => c.role === "earning" || c.role === "deduction").length > MAX_LINES) problems.push({ kind: "tooManyLines" });
  return problems;
}

/** Text the way a payslip shows it: one line, no control characters, no spaces at the ends. */
function tidy(words: string): string {
  return words.replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ").replace(/\s+/g, " ").trim();
}

/** Rupees as a sheet writes them ("₹42,000", "1,23,456.50", "Rs. 900/-"), to the paisa; null for an empty cell. */
export function readAmount(words: string): number | null | "bad" {
  const t = words
    .replace(/[\s,]/g, "")
    .replace(/^(₹|rs\.?|inr)/i, "")
    .replace(/\/-$/, "");
  if (t === "" || t === "-") return null;
  if (!/^\d+(\.\d+)?$/.test(t)) return "bad";
  const n = Math.round(Number(t) * 100) / 100;
  return n < 10_000_000 ? n : "bad";
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const two = (n: number) => String(n).padStart(2, "0");

/** A real day as YYYY-MM-DD, or null. */
function day(y: number, m: number, d: number): string | null {
  const at = new Date(Date.UTC(y, m - 1, d));
  return at.getUTCFullYear() === y && at.getUTCMonth() === m - 1 && at.getUTCDate() === d ? `${y}-${two(m)}-${two(d)}` : null;
}

/**
 * A day as a sheet writes it, day first as Indian schools do ("01/11/2026",
 * "1-11-2026", "1 Nov 2026", "2026-11-01"; an Excel date reads as
 * "01/11/2026"); null for an empty cell.
 */
export function readDay(words: string): string | null | "bad" {
  const t = words.trim();
  if (t === "" || t === "-") return null;
  let m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?: \d{1,2}:\d{2})?$/.exec(t);
  if (m) return day(Number(m[3]), Number(m[2]), Number(m[1])) ?? "bad";
  m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (m) return day(Number(m[1]), Number(m[2]), Number(m[3])) ?? "bad";
  m = /^(\d{1,2})(?:st|nd|rd|th)?[\s-]+([A-Za-z]{3,9})[\s,-]+(\d{4})$/.exec(t);
  if (m) {
    const month = MONTHS.indexOf(m[2]!.slice(0, 3).toLowerCase());
    if (month >= 0) return day(Number(m[3]), month + 1, Number(m[1])) ?? "bad";
  }
  return "bad";
}

/** One person's row as the sheet gives it, before it is matched to anyone. */
export type SheetRow = {
  /** The row's number in the sheet as Excel shows it, counted from 1. */
  row: number;
  name: string | null;
  code: string | null;
  email: string | null;
  /** The day paid; null when the sheet has no such column or the cell is empty. */
  paidOn: string | null;
  gross: number | null;
  deductions: number | null;
  net: number | null;
  lines: PayLine[];
};

export type RowProblem =
  | { row: number; kind: "amount"; heading: string; words: string }
  | { row: number; kind: "day"; words: string }
  | { row: number; kind: "noOne" };

/** A row that is a register's total, not a person: "Total", "Grand total". */
function isTotal(words: string): boolean {
  return /^(grand |sub )?totals?$/.test(headingKey(words));
}

/**
 * Every person's row under the headings (row `headings`, counted from 0).
 * Empty rows and a total row are left out; a row naming no one with amounts
 * in it is a problem, as is an amount or a day Rahat cannot read. A zero or
 * empty amount makes no line.
 */
export function readRows(rows: string[][], headings: number, columns: Column[]): { rows: SheetRow[]; problems: RowProblem[] } {
  const out: SheetRow[] = [];
  const problems: RowProblem[] = [];
  const one = (role: Role) => columns.find((c) => c.role === role);
  const [nameCol, codeCol, emailCol, paidCol] = [one("name"), one("code"), one("email"), one("paidOn")];
  for (let r = headings + 1; r < rows.length; r++) {
    const cells = rows[r]!;
    const at = (c: Column | undefined) => (c ? tidy(cells[c.index] ?? "") : "");
    const used = columns.filter((c) => c.role !== "skip");
    if (used.every((c) => at(c) === "")) continue;
    const name = at(nameCol);
    if (isTotal(name) || (!name && cells.some((c) => isTotal(c ?? "")))) continue;
    const row = r + 1;
    const code = at(codeCol);
    const email = at(emailCol);
    if (!name && !code && !email) {
      problems.push({ row, kind: "noOne" });
      continue;
    }
    const amount = (c: Column | undefined): number | null => {
      if (!c) return null;
      const read = readAmount(at(c));
      if (read === "bad") {
        problems.push({ row, kind: "amount", heading: c.heading, words: at(c) });
        return null;
      }
      return read;
    };
    const lines: PayLine[] = [];
    for (const c of columns) {
      if (c.role !== "earning" && c.role !== "deduction") continue;
      const value = amount(c);
      if (value !== null && value > 0) lines.push({ label: cut(c.heading, LABEL_CHARS).trim(), amount: value, side: c.role });
    }
    let paidOn: string | null = null;
    if (paidCol) {
      const read = readDay(at(paidCol));
      if (read === "bad") problems.push({ row, kind: "day", words: at(paidCol) });
      else paidOn = read;
    }
    out.push({
      row,
      name: name || null,
      code: code ? cut(code, 40).trim() : null,
      email: email ? email.toLowerCase() : null,
      paidOn,
      gross: amount(one("gross")),
      deductions: amount(one("deductions")),
      net: amount(one("net")),
      lines,
    });
  }
  return { rows: out, problems };
}

/**
 * Whether a row gives any amount: a line, or a gross, total deductions or net
 * above zero. A register that works its totals out with formulas reads 0, 0
 * and 0 for someone whose pay is not filled in yet, so a row of zeros gives
 * no amount, as an empty one does.
 */
export function hasAmounts(row: Pick<SheetRow, "gross" | "deductions" | "net" | "lines">): boolean {
  return row.lines.length > 0 || [row.gross, row.deductions, row.net].some((a) => a !== null && a > 0);
}

/** Whether a row has anything to save: an amount (hasAmounts) or a day paid. */
export function hasPay(row: Pick<SheetRow, "paidOn" | "gross" | "deductions" | "net" | "lines">): boolean {
  return row.paidOn !== null || hasAmounts(row);
}

/**
 * Whether a payslip adds up, to the rupee, as pay_adds_up() decides it: the
 * earnings less the deductions are the net, and the gross and the total
 * deductions, where given, are the lines' sums. Null when there is nothing to
 * check (no net, or no earning line).
 */
export function addsUp(lines: PayLine[], gross: number | null, deductions: number | null, net: number | null): boolean | null {
  if (net === null || !lines.some((l) => l.side === "earning")) return null;
  const earned = lines.filter((l) => l.side === "earning").reduce((s, l) => s + l.amount, 0);
  const deducted = lines.filter((l) => l.side === "deduction").reduce((s, l) => s + l.amount, 0);
  return (
    Math.abs(earned - deducted - net) <= 1 &&
    (gross === null || Math.abs(gross - earned) <= 1) &&
    (deductions === null || Math.abs(deductions - deducted) <= 1)
  );
}
