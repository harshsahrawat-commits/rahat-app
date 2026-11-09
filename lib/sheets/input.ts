/**
 * What a person types into a cell of a Rahat sheet, read as Excel reads it
 * (the sheet plan, /mnt/project-files/step-4/sheet-plan.md): "=" starts a
 * formula, digits make a number (1,234.5 and the Indian 1,23,456 too), TRUE
 * and FALSE are themselves, a leading apostrophe keeps what follows as words
 * ('007 stays 007), and anything else is words, kept exactly as typed. An
 * empty entry empties the cell. A formula is kept in Excel's own spelling
 * (=sum(b2:b5) becomes =SUM(B2:B5)), as Excel does. Pure.
 */

import { parseFormula, writeFormula } from "./formula";
import type { Cell } from "./model";

const PLAIN = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;
// Thousands grouped in threes (1,234,567) or the Indian way (12,34,567).
const GROUPED = /^[+-]?(\d{1,3}(,\d{3})+|\d{1,2}(,\d{2})*,\d{3})(\.\d+)?$/;

/** The cell a typed entry makes, or null for an empty one. */
export function cellFromInput(typed: string): Cell | null {
  if (typed === "") return null;
  if (typed.startsWith("=") && typed.trim().length > 1) return { f: tidyFormula(typed.trim()) };
  if (typed.startsWith("'")) return typed.length > 1 ? { v: typed.slice(1) } : null;
  const t = typed.trim();
  if (PLAIN.test(t)) {
    const n = Number(t);
    if (Number.isFinite(n)) return { v: n };
  }
  if (GROUPED.test(t)) return { v: Number(t.replace(/,/g, "")) };
  const up = t.toUpperCase();
  if (up === "TRUE" || up === "FALSE") return { v: up === "TRUE" };
  return { v: typed };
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

/** What the cell's box shows while the person edits it: the formula, or the value as they would type it again. */
export function inputFromCell(cell: Cell | undefined): string {
  if (!cell) return "";
  if (cell.f !== undefined) return cell.f;
  if (typeof cell.v === "boolean") return cell.v ? "TRUE" : "FALSE";
  if (typeof cell.v === "number") return String(cell.v);
  const v = cell.v ?? "";
  // Words that would read back as a number, TRUE/FALSE or a formula keep their apostrophe.
  const again = cellFromInput(v);
  return again && again.v === v ? v : `'${v}`;
}
