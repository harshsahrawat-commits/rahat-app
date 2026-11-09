/**
 * What a person types into a cell of a Rahat sheet, read as Excel reads it
 * (the sheet plan, /mnt/project-files/step-4/sheet-plan.md): "=" starts a
 * formula, digits make a number (1,234.5 and the Indian 1,23,456 too), TRUE
 * and FALSE are themselves, a leading apostrophe keeps what follows as words
 * ('007 stays 007), and anything else is words, kept exactly as typed. An
 * empty entry empties the cell. A formula is kept in Excel's own spelling
 * (=sum(b2:b5) becomes =SUM(B2:B5)), as Excel does. A date written day first
 * (15/11/2026) is kept as a date, and 85% as 0.85, each with the format that
 * writes it back the same way (./format.ts). Pure.
 */

import { dateText, readDate, type NumberFormat } from "./format";
import { parseFormula, writeFormula } from "./formula";
import type { Cell } from "./model";

const PLAIN = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;
// Thousands grouped in threes (1,234,567) or the Indian way (12,34,567).
const GROUPED = /^[+-]?(\d{1,3}(,\d{3})+|\d{1,2}(,\d{2})*,\d{3})(\.\d+)?$/;

/** The cell a typed entry makes, or null for an empty one. */
export function cellFromInput(typed: string): Cell | null {
  return entryFromInput(typed).cell;
}

/**
 * What a typed entry makes: the cell's content, and the number format it
 * asks for when it was typed as a date or a per cent (a cell already given
 * a number format keeps its own).
 */
export function entryFromInput(typed: string): { cell: Cell | null; nf?: NumberFormat } {
  if (typed === "") return { cell: null };
  if (typed.startsWith("=") && typed.trim().length > 1) return { cell: { f: tidyFormula(typed.trim()) } };
  if (typed.startsWith("'")) return { cell: typed.length > 1 ? { v: typed.slice(1) } : null };
  const t = typed.trim();
  const n = numberOf(t);
  if (n !== null) return { cell: { v: n } };
  const per = /^(.+?)\s*%$/.exec(t);
  if (per) {
    const p = numberOf(per[1]!);
    if (p !== null) return { cell: { v: p / 100 }, nf: Number.isInteger(p) ? "percent" : "percent1" };
  }
  const date = readDate(t);
  if (date !== null) return { cell: { v: date }, nf: "date" };
  const up = t.toUpperCase();
  if (up === "TRUE" || up === "FALSE") return { cell: { v: up === "TRUE" } };
  return { cell: { v: typed } };
}

/** A number written plainly (1234.5, -3, 1e3) or grouped (1,234 or 1,23,456); null for anything else. */
function numberOf(t: string): number | null {
  if (PLAIN.test(t)) {
    const n = Number(t);
    if (Number.isFinite(n)) return n;
  }
  if (GROUPED.test(t)) return Number(t.replace(/,/g, ""));
  return null;
}

/**
 * A formula written back as Excel writes it: capitals, no spaces, a range's
 * top-left corner first. One Rahat cannot read, or one with a word or an
 * address Rahat does not know (which would come back as #NAME? or #REF!),
 * is kept exactly as typed, so nothing the person wrote is lost.
 */
export function tidyFormula(formula: string): string {
  const parsed = parseFormula(formula);
  if (!parsed.ok) return formula;
  const written = writeFormula(parsed.node);
  const count = (text: string, code: string) => text.split(code).length - 1;
  for (const code of ["#NAME?", "#REF!"]) {
    if (count(written, code) > count(formula.toUpperCase(), code)) return formula;
  }
  return written;
}

/**
 * What the cell's box shows while the person edits it: the formula, or the
 * value as they would type it again (a date as 15/11/2026, a per cent as
 * 85%, as Excel shows them in its formula bar).
 */
export function inputFromCell(cell: Cell | undefined): string {
  if (!cell) return "";
  if (cell.f !== undefined) return cell.f;
  if (typeof cell.v === "boolean") return cell.v ? "TRUE" : "FALSE";
  if (typeof cell.v === "number") {
    const nf = cell.s?.nf;
    if (nf === "date" && Number.isInteger(cell.v)) return dateText(cell.v) ?? String(cell.v);
    if (nf === "percent" || nf === "percent1") return `${Number((cell.v * 100).toPrecision(15))}%`;
    return String(cell.v);
  }
  const v = cell.v ?? "";
  // Words that would read back as a number, TRUE/FALSE or a formula keep their apostrophe.
  const again = entryFromInput(v);
  return again.cell && again.cell.v === v && again.nf === undefined ? v : `'${v}`;
}
