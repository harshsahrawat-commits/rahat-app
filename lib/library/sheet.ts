/**
 * Reading the sheet a school's library already keeps (docs/library.md, part
 * 8), one row a copy: which column holds what (Rahat's reading of its
 * heading, or the Library's own choice), and each copy's row. No model reads
 * it: the headings are matched to the words library sheets use. What a row
 * may hold is what library_add_books() takes (20261227150000), so a sheet
 * that reads cleanly here is one the database keeps whole.
 */

import { MRP_MOST } from "@/lib/library/books-words";
import { libraryWords } from "@/lib/library/words-kept";
import { headingKey, readAmount } from "@/lib/pay/sheet";

export const SHEET_MAX_BYTES = 2 * 1024 * 1024;
/** Half of what library_add_books() takes: a new sheet of 20,000 took 3.6 of the 8 seconds a signed-in person's call may last, on a machine quicker than a small hosted one. */
export const SHEET_MAX_ROWS = 10_000;
export const SHEET_MAX_COLUMNS = 40;
/** The headings row is looked for in the first rows only, under any title the sheet has. */
const HEADING_ROWS = 15;

/** What a column holds. "skip" is a column Rahat leaves out (a serial number, what the school paid, a bill). */
export const ROLES = ["skip", "number", "title", "author", "publisher", "isbn", "subject", "shelf", "mrp", "reference"] as const;
export type Role = (typeof ROLES)[number];
export type Column = { index: number; heading: string; role: Role };

/** The most letters each may have, as the database's own checks have it. */
const LONGEST = { number: 30, title: 200, author: 200, publisher: 200, isbn: 20, subject: 60, shelf: 40 } as const;
type Words = keyof typeof LONGEST;
const WORDS = Object.keys(LONGEST) as Words[];

const GUESSES = new Map<string, Role>();
function know(role: Role, ...keys: string[]) {
  for (const k of keys) GUESSES.set(k, role);
}
/** Headings that give way to a clearer one of the same kind: "Book ID" beside "Accession No." is not the number on the book's label. */
const LOOSE = new Set(["book number", "book no", "book id", "barcode", "bar code", "copy number", "copy no", "book", "name", "category", "genre", "class of book", "section", "location", "call no", "call number", "ref"]);
know("number", "accession number", "accession no", "accession", "acc no", "acc number", "accno", "acc", "accession nos", "book number", "book no", "book id", "barcode", "bar code", "copy number", "copy no");
know("title", "title", "book title", "title of the book", "title of book", "name of the book", "name of book", "book name", "book", "name");
know("author", "author", "authors", "author name", "name of the author", "name of author", "writer", "author s");
know("publisher", "publisher", "publishers", "publication", "publisher name", "name of the publisher", "name of publisher", "published by");
know("isbn", "isbn", "isbn no", "isbn number", "isbn 13", "isbn 10");
know("subject", "subject", "category", "genre", "class of book", "section");
know("shelf", "shelf", "shelf no", "shelf number", "rack", "rack no", "rack number", "almirah", "almirah no", "cupboard", "location", "call no", "call number");
// Only a heading that says so: a "Price" or a "Cost" may be what the school paid after a discount, and a child who loses the book pays its MRP.
know("mrp", "mrp", "m r p", "mrp rs", "mrp in rs", "mrp in rupees", "book mrp", "printed price", "maximum retail price");
know("reference", "reference", "reference only", "reference book", "ref", "is reference");

const guess = (heading: string): Role => GUESSES.get(headingKey(heading)) ?? "skip";
/** One line, no control characters, one space between words, as library_words() keeps them. */
const tidy = (words: string) => libraryWords(words.replace(/[\u0000-\u001f\u007f-\u009f]+/g, " "));

/** The row (counted from 0) that holds the headings: the first with a column for the number or the title and another Rahat knows. */
export function findHeadings(rows: string[][]): number | null {
  for (let r = 0; r < Math.min(rows.length, HEADING_ROWS); r++) {
    const roles = rows[r]!.map(guess).filter((x) => x !== "skip");
    if (roles.length >= 2 && (roles.includes("number") || roles.includes("title"))) return r;
  }
  return null;
}

/** Each column with what it holds: the Library's choice where it made one, else Rahat's reading, the clearer of two alike, or else the first. */
export function readColumns(headings: string[], chosen: Role[] | null): Column[] {
  const taken = new Set<Role>();
  const clear = new Set(headings.filter((h) => !LOOSE.has(headingKey(h))).map(guess));
  const columns: Column[] = [];
  headings.forEach((raw, index) => {
    const heading = tidy(raw);
    if (!heading) return;
    let role = guess(heading);
    if (role !== "skip" && (taken.has(role) || (clear.has(role) && LOOSE.has(headingKey(heading))))) role = "skip";
    taken.add(role);
    columns.push({ index, heading, role });
  });
  return chosen && chosen.length === columns.length ? columns.map((c, i) => ({ ...c, role: chosen[i]! })) : columns;
}

/** What is wrong with the columns as a whole, before any row is read; null when nothing is. */
export type ColumnProblem = { kind: "two"; role: Role } | { kind: "none"; role: "number" | "title" };
export function columnProblem(columns: Column[]): ColumnProblem | null {
  for (const role of ROLES) if (role !== "skip" && columns.filter((c) => c.role === role).length > 1) return { kind: "two", role };
  for (const role of ["number", "title"] as const) if (!columns.some((c) => c.role === role)) return { kind: "none", role };
  return null;
}

/** One copy as library_add_books() takes it. */
export type CopyRow = {
  accession_no: string;
  title: string;
  author: string | null;
  publisher: string | null;
  isbn: string | null;
  subject: string | null;
  shelf: string | null;
  /** In rupees; null where the sheet has none. */
  mrp: number | null;
  reference: boolean;
};

export type RowProblem = { row: number } & (
  | { kind: "missing"; role: "number" | "title" }
  | { kind: "long"; role: Words; most: number }
  | { kind: "twice"; other: number; number: string }
  | { kind: "reference"; words: string }
  | { kind: "mrp"; words: string }
  | { kind: "short"; role: "number" | "isbn"; words: string }
  | { kind: "lost"; role: Words; words: string }
  | { kind: "excel"; role: Words; words: string }
);

const YES = new Set(["yes", "y", "true", "1", "reference", "ref", "reference only", "✓", "✔"]);
const NO = new Set(["", "no", "n", "false", "0", "lending", "issue"]);

/** A long number as Excel writes it into a CSV, 9.78813E+12: most of its digits are gone. */
const CUT_SHORT = /^\d(\.\d+)?e\+\d+$/i;
/** A word of question marks alone: Excel's plain CSV writes one for each letter it cannot hold, every Hindi one among them. "Why??" is a title. A \ufffd is a letter that was lost before. */
const LETTERS_LOST = /(^|[^\p{L}\p{M}\p{N}?!])\?{2,}|\ufffd/u;
/** What Excel writes for a formula that failed, or for a number its column is too narrow to show. */
const EXCEL_ERROR = /^(#(N\/A|REF!|NAME\?|VALUE!|DIV\/0!|NULL!|NUM!|SPILL!|CALC!)|#{3,})$/i;
/** A dash alone says "nothing", as an empty cell does. */
const DASH = /^[-\u2010-\u2015\u2212]+$/;

/** Every copy under the headings (row `headings`, counted from 0) with its row, and every row to fix, by its number in the sheet as Excel shows it. */
export function readRows(rows: string[][], headings: number, columns: Column[]): { copies: CopyRow[]; copyRows: number[]; problems: RowProblem[] } {
  const at = new Map(columns.filter((c) => c.role !== "skip").map((c) => [c.role, c.index] as const));
  const copies: CopyRow[] = [];
  const copyRows: number[] = [];
  const problems: RowProblem[] = [];
  const seen = new Map<string, number>();
  // A sheet made for printing repeats its headings at the top of each page.
  const isHeadings = (row: string[]) => [...at.values()].every((i) => headingKey(row[i] ?? "") === headingKey(rows[headings]![i] ?? ""));
  for (let r = headings + 1; r < rows.length; r++) {
    const cell = (role: Role) => {
      const words = at.has(role) ? tidy(rows[r]![at.get(role)!] ?? "") : "";
      return DASH.test(words) ? "" : words;
    };
    if ([...at.keys()].every((role) => cell(role) === "") || isHeadings(rows[r]!)) continue;
    const row = r + 1;
    const said = problems.length;
    for (const role of ["number", "title"] as const) if (!cell(role)) problems.push({ row, kind: "missing", role });
    for (const role of WORDS) if (Array.from(cell(role)).length > LONGEST[role]) problems.push({ row, kind: "long", role, most: LONGEST[role] });
    for (const role of ["number", "isbn"] as const) if (CUT_SHORT.test(cell(role))) problems.push({ row, kind: "short", role, words: cell(role) });
    for (const role of WORDS) if (LETTERS_LOST.test(cell(role))) problems.push({ row, kind: "lost", role, words: cell(role) });
    for (const role of WORDS) if (EXCEL_ERROR.test(cell(role))) problems.push({ row, kind: "excel", role, words: cell(role) });
    // A 0 is a price nobody knows, as an empty cell is.
    const mrp = readAmount(cell("mrp"));
    if (mrp === "bad" || (mrp ?? 0) > MRP_MOST) problems.push({ row, kind: "mrp", words: cell("mrp") });
    const mark = cell("reference").toLowerCase();
    if (!YES.has(mark) && !NO.has(mark)) problems.push({ row, kind: "reference", words: cell("reference") });
    const key = cell("number").toLowerCase();
    if (key) {
      const other = seen.get(key);
      if (other !== undefined) problems.push({ row, kind: "twice", other, number: cell("number") });
      else seen.set(key, row);
    }
    if (problems.length > said) continue;
    copyRows.push(row);
    copies.push({
      accession_no: cell("number"),
      title: cell("title"),
      author: cell("author") || null,
      publisher: cell("publisher") || null,
      isbn: cell("isbn") || null,
      subject: cell("subject") || null,
      shelf: cell("shelf") || null,
      mrp: mrp === "bad" ? null : mrp || null,
      reference: YES.has(mark),
    });
  }
  return { copies, copyRows, problems };
}

type Book = { id: string; title: string; author: string | null; isbn: string | null; mrp: number | null };
/** What the library has already, as the sheet is held against it. */
export type Kept = {
  books: Map<string, Book>;
  /** The book of each numbered copy, by its number in small letters. */
  numbers: Map<string, string>;
  /** The book of each copy with no number yet, given before anyone typed it. */
  unnumbered: string[];
};

/**
 * What the sheet finds in the library: the numbers it has already, the titles
 * with no MRP that take the sheet's, the copies with no number that a new line
 * of the sheet may be, and the lines whose number is another title's there,
 * which are left out (`at` counts them from 0). Whether a line is a copy with
 * no number, library_add_books() decides as it saves, by more than the title;
 * the title of such a copy is not among `priced`.
 */
export function foundInLibrary(copies: CopyRow[], { books, numbers, unnumbered }: Kept): { already: number; priced: number; unnumbered: number; others: { at: number; number: string; title: string; has: string }[] } {
  const same = (b: { title: string; author: string | null; isbn: string | null }) => JSON.stringify([b.title, b.author ?? "", b.isbn ?? ""].map((w) => w.toLowerCase()));
  const titles = new Map([...books.values()].map((b) => [same(b), b]));
  const priced = new Set<string>();
  const fresh = new Set<string>();
  const others: { at: number; number: string; title: string; has: string }[] = [];
  let already = 0;
  for (const [at, c] of copies.entries()) {
    const number = numbers.get(c.accession_no.toLowerCase());
    if (number) already++;
    else fresh.add(c.title.toLowerCase());
    // A new number joins the title with the same author and ISBN; one already there names its title.
    const book = number ? books.get(number) : titles.get(same(c));
    if (number && book && book.title.toLowerCase() !== c.title.toLowerCase()) others.push({ at, number: c.accession_no, title: c.title, has: book.title });
    if (book && c.mrp !== null && book.mrp === null && book.title.toLowerCase() === c.title.toLowerCase()) priced.add(book.id);
  }
  return { already, priced: priced.size, unnumbered: unnumbered.filter((id) => fresh.has(books.get(id)?.title.toLowerCase() ?? "")).length, others };
}
