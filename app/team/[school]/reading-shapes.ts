/**
 * The shapes "What Rahat read" is drawn from (docs/adapting-plan.md, section
 * 5.2): a reading worked out into sections of plain lines and tables, for
 * every kind of reading alike. Kept apart so the set-up readers' view
 * (reading-view.ts) and the lists' view (list-view.ts) build the same shapes
 * without importing each other.
 */

import { READ_COPY } from "./reading-copy";

/** The rows a table shows; a week of 3,000 lessons is not drawn whole. */
export const ROWS_SHOWN = 400;

export type ReadTable = { label: string; columns: string[]; rows: string[][]; cut: string | null };
/** One part of a reading: a heading, plain lines, a table, and the words of a rebuilt page. */
export type ReadSection = { title: string; lines: string[]; table: ReadTable | null; words: string | null };

export const count = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`);

export function table(label: string, columns: string[], rows: string[][]): ReadTable {
  return { label, columns, rows: rows.slice(0, ROWS_SHOWN), cut: rows.length > ROWS_SHOWN ? READ_COPY.read.cutRows(ROWS_SHOWN, rows.length) : null };
}

export const section = (title: string, lines: string[], tableOrNull: ReadTable | null = null, words: string | null = null): ReadSection => ({ title, lines, table: tableOrNull, words });

/** A column as Excel names it: A, B, ... Z, AA. */
export function columnLetter(index: number): string {
  let n = Math.max(0, Math.floor(index));
  let letters = "";
  do {
    letters = String.fromCharCode(65 + (n % 26)) + letters;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return letters;
}
