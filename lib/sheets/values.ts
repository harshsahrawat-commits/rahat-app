/**
 * What a cell of a Rahat sheet holds once its formula is worked out, and how
 * one kind of value turns into another, the way Excel does it: an empty cell
 * counts as 0 in a sum and as "" beside words, TRUE counts as 1, the words
 * "12" count as the number 12, and an error carries on through whatever uses
 * it. Errors are spelled as Excel spells them, so the Excel download and the
 * screen agree; "#ERROR!" (a formula Rahat cannot read, Google Sheets' word)
 * and "#LOOP!" (a formula that leads back to itself) are Rahat's own.
 *
 * Pure: the sheet page and Rahat's server work formulas out the same way.
 */

export const ERROR_CODES = ["#DIV/0!", "#VALUE!", "#REF!", "#NAME?", "#NUM!", "#N/A", "#ERROR!", "#LOOP!"] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export type CellError = { error: ErrorCode };

/** A worked-out value: a number, words, TRUE or FALSE, an error, or nothing (an empty cell). */
export type Value = number | string | boolean | null | CellError;

export function isError(v: unknown): v is CellError {
  return typeof v === "object" && v !== null && "error" in v;
}

export function err(code: ErrorCode): CellError {
  return { error: code };
}

const NUMBER = /^\s*[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?\s*$/i;

/** A value as a number, as Excel's arithmetic reads it. */
export function toNumber(v: Value): number | CellError {
  if (v === null) return 0;
  if (typeof v === "number") return v;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (typeof v === "string") return NUMBER.test(v) ? Number(v) : err("#VALUE!");
  return v;
}

/**
 * A number as Excel's General format writes it, near enough: at most 15
 * significant digits, so 0.1 + 0.2 shows 0.3 and not 0.30000000000000004.
 */
export function numberText(n: number): string {
  if (Number.isInteger(n) && Math.abs(n) < 1e15) return String(n);
  const s = String(Number(n.toPrecision(15)));
  return s.replace("e+", "E+").replace("e-", "E-");
}

/** A value as words, as Excel's & and CONCAT read it. */
export function toText(v: Value): string | CellError {
  if (v === null) return "";
  if (typeof v === "string") return v;
  if (typeof v === "number") return numberText(v);
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  return v;
}

/** A value as TRUE or FALSE, as Excel's IF, AND, OR and NOT read it. */
export function toBool(v: Value): boolean | CellError {
  if (v === null) return false;
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v !== 0;
  if (typeof v === "string") {
    const up = v.trim().toUpperCase();
    if (up === "TRUE") return true;
    if (up === "FALSE") return false;
    return err("#VALUE!");
  }
  return v;
}

/** A value as the cell shows it in the General format. */
export function displayText(v: Value): string {
  if (isError(v)) return v.error;
  const t = toText(v);
  return typeof t === "string" ? t : t.error;
}

/**
 * Excel's order for comparing and sorting: numbers, then words (ignoring
 * capitals), then FALSE and TRUE. An empty cell compares as 0 against a
 * number, as "" against words and as FALSE against TRUE or FALSE.
 * Negative, zero or positive, like a sort's compare.
 */
export function compareValues(a: Exclude<Value, CellError>, b: Exclude<Value, CellError>): number {
  const rank = (v: Exclude<Value, CellError>) => (typeof v === "number" ? 0 : typeof v === "string" ? 1 : 2);
  let x = a;
  let y = b;
  if (x === null && y === null) return 0;
  if (x === null) x = typeof y === "number" ? 0 : typeof y === "string" ? "" : false;
  if (y === null) y = typeof x === "number" ? 0 : typeof x === "string" ? "" : false;
  const rx = rank(x);
  const ry = rank(y);
  if (rx !== ry) return rx - ry;
  if (typeof x === "number" && typeof y === "number") return x - y;
  if (typeof x === "string" && typeof y === "string") {
    const lx = x.toLowerCase();
    const ly = y.toLowerCase();
    return lx < ly ? -1 : lx > ly ? 1 : 0;
  }
  return Number(x) - Number(y);
}
