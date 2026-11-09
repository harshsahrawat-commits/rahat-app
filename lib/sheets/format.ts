/**
 * How a cell of a Rahat sheet looks (the sheet plan,
 * /mnt/project-files/step-4/sheet-plan.md, pull request 3): bold, where its
 * words sit, and how a number is written: whole, with one or two decimals,
 * grouped the Indian way (1,23,456), as a per cent, or as a date written day
 * first, as Indian schools write dates (15/11/2026).
 *
 * A date is kept as Excel keeps it, a number of days (15/11/2026 is 46341),
 * so formulas can add to it and subtract dates, and the Excel download
 * carries it as a real date. Only the way it is written changes. Pure.
 */

import { roundTo } from "./functions";
import { displayText, type Value } from "./values";

/** The number formats a cell may have, in the order the toolbar offers them. */
export const NUMBER_FORMATS = ["whole", "decimal1", "decimal2", "grouped", "percent", "percent1", "date"] as const;
export type NumberFormat = (typeof NUMBER_FORMATS)[number];

export const ALIGNMENTS = ["left", "center", "right"] as const;
export type Alignment = (typeof ALIGNMENTS)[number];

/** A cell's look: bold, its alignment and its number format. Only what differs from the usual is kept. */
export type CellStyle = { b?: true; al?: Alignment; nf?: NumberFormat };

/** Day 0 of Excel's dates, 30 December 1899, so that 1 March 1900 onwards count as Excel counts them. */
const DAY_ZERO = Date.UTC(1899, 11, 30);
const DAY = 86_400_000;
/** The dates a cell can hold: 1 March 1900 (before Excel's 1900 leap-year slip) to 31 December 9999. */
export const FIRST_DATE = 61;
export const LAST_DATE = 2_958_465;

/** The day number of a date, or null when the date does not exist (31/02/2026). */
export function dayNumber(year: number, month: number, day: number): number | null {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  const t = Date.UTC(year, month - 1, day);
  const d = new Date(t);
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  const n = Math.round((t - DAY_ZERO) / DAY);
  return n >= FIRST_DATE && n <= LAST_DATE ? n : null;
}

/** A day number written day first: 46341 is "15/11/2026". Null outside the dates a cell can hold. */
export function dateText(n: number): string | null {
  const whole = Math.floor(n);
  if (whole < FIRST_DATE || whole > LAST_DATE) return null;
  const d = new Date(DAY_ZERO + whole * DAY);
  const two = (x: number) => String(x).padStart(2, "0");
  return `${two(d.getUTCDate())}/${two(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/**
 * A date typed the way Indian schools write one, always day first:
 * 15/11/2026, 15-11-2026, 15.11.2026, 15/11/26, 15 Nov 2026, 15-November-2026.
 * A two-digit year is 2000 to 2029 or 1930 to 1999, as in Excel. Only
 * three-part dates are read, so marks written "18/20" stay as typed.
 */
export function readDate(text: string): number | null {
  const t = text.trim();
  const numeric = /^(\d{1,2})([/.-])(\d{1,2})\2(\d{2}|\d{4})$/.exec(t);
  if (numeric) return dayNumber(fullYear(numeric[4]!), Number(numeric[3]), Number(numeric[1]));
  const named = /^(\d{1,2})[\s/-]+([a-z]{3,9})\.?[\s/-]+(\d{2}|\d{4})$/i.exec(t);
  if (named) {
    const word = named[2]!.toLowerCase();
    // A month is its first three letters (Sept too) or its whole name, as Excel reads one.
    const month = MONTHS.findIndex((m) => word === m || word === fullMonth(m) || (m === "sep" && word === "sept"));
    if (month < 0) return null;
    return dayNumber(fullYear(named[3]!), month + 1, Number(named[1]));
  }
  return null;
}

function fullYear(y: string): number {
  if (y.length === 4) return Number(y);
  const n = Number(y);
  return n < 30 ? 2000 + n : 1900 + n;
}

const FULL_MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const fullMonth = (short: string) => FULL_MONTHS[MONTHS.indexOf(short)]!;

const GROUPED = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

/** A value written in a number format; anything but a number, and a number a format cannot write, shows as usual. */
export function formatValue(v: Value, nf: NumberFormat | undefined): string {
  if (typeof v !== "number" || nf === undefined) return displayText(v);
  switch (nf) {
    case "whole":
      return fixed(roundTo(v, 0, "half"), 0);
    case "decimal1":
      return fixed(roundTo(v, 1, "half"), 1);
    case "decimal2":
      return fixed(roundTo(v, 2, "half"), 2);
    case "grouped":
      return GROUPED.format(roundTo(v, 0, "half"));
    case "percent":
      return `${fixed(roundTo(v * 100, 0, "half"), 0)}%`;
    case "percent1":
      return `${fixed(roundTo(v * 100, 1, "half"), 1)}%`;
    case "date":
      return dateText(v) ?? displayText(v);
  }
}

/** A rounded number with exactly `places` decimals; -0 shows as 0. */
function fixed(n: number, places: number): string {
  const s = (n === 0 ? 0 : n).toFixed(places);
  return Math.abs(n) >= 1e21 ? displayText(n) : s;
}

/** The style a change leaves: only what differs from the usual, or nothing at all. */
export function tidyStyle(style: CellStyle): CellStyle | undefined {
  const out: CellStyle = {};
  if (style.b) out.b = true;
  if (style.al) out.al = style.al;
  if (style.nf) out.nf = style.nf;
  return Object.keys(out).length ? out : undefined;
}
