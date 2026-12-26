"use server";

/**
 * "Upload sheet" on Books (docs/library.md, part 8): the library's own sheet,
 * one row a copy. checkLibrarySheet() reads it and says what it read;
 * saveLibrarySheet() reads the same file again and, only when no row is
 * wrong, hands every copy to library_add_books(), which keeps all of them or
 * none and leaves a number it already has as it is, so a second press of Save
 * adds nothing. A copy given before the sheet was uploaded takes its number
 * from it, when it can be no other, and a title with no MRP takes the sheet's.
 *
 * The file is never stored. The database holds every rule again, and the
 * person is re-read from their sign-in (staffForAction).
 */

import { revalidatePath } from "next/cache";
import { sheetFile } from "@/lib/documents/reading/sheet-file";
import { everyRow } from "@/lib/fees/reads";
import { keepsLibraryAt } from "@/lib/library/reads";
import {
  columnProblem,
  findHeadings,
  foundInLibrary,
  readColumns,
  readRows,
  ROLES,
  SHEET_MAX_BYTES,
  SHEET_MAX_COLUMNS,
  SHEET_MAX_ROWS,
  type CopyRow,
  type Kept,
  type Role,
} from "@/lib/library/sheet";
import { columnWords, rowWords, SHEET_WORDS } from "@/lib/library/sheet-words";
import { staffForAction, type StaffActor } from "@/lib/school/staff-actor";

const E = SHEET_WORDS.errors;
/** The rows to fix, and those with another title's number, that the page lists; it counts the rest. */
const PROBLEMS_SHOWN = 100;

type Refusal = { ok: false; error: string };
export type SheetCheck =
  | {
      ok: true;
      columns: { heading: string; role: Role }[];
      /** What is wrong with the columns as a whole; the rows are read once it is put right. */
      columnError: string | null;
      /** Said when the workbook has other tabs, which are not read. */
      tabs: string | null;
      ready: number;
      already: number;
      /** Titles the library has with no MRP, which take the sheet's. */
      priced: number;
      /** Copies with no number that a new line of the sheet may be. */
      unnumbered: number;
      /** Rows whose number is another title's in the library, and how many more there are. */
      others: { row: number; words: string }[];
      moreOthers: number;
      problems: { row: number; words: string }[];
      /** How many rows are wrong, and how many of them are not listed. */
      wrongRows: number;
      moreRows: number;
    }
  | Refusal;
export type SheetSaved = { ok: true; books: number; copies: number; already: number; /** Numbers given to a copy lent before it had one. */ numbered: number; /** Titles that had no MRP and have the sheet's now. */ priced: number } | Refusal;

async function gate(slug: string): Promise<{ ok: true; actor: StaffActor } | Refusal> {
  const me = await staffForAction(slug);
  if (!me.ok) return { ok: false, error: me.refusal === "sign_in" ? E.signIn : me.refusal === "try_again" ? E.couldnt : E.notYours };
  try {
    return (await keepsLibraryAt(me.actor)) ? { ok: true, actor: me.actor } : { ok: false, error: E.notYours };
  } catch {
    return { ok: false, error: E.couldnt };
  }
}

/** The Library's own choice of what each column holds, when the page sent one. */
function chosenRoles(value: FormDataEntryValue | null): Role[] | null {
  if (typeof value !== "string" || value === "") return null;
  try {
    const parsed: unknown = JSON.parse(value);
    if (Array.isArray(parsed) && parsed.every((r) => (ROLES as readonly unknown[]).includes(r))) return parsed as Role[];
  } catch {
    // An unreadable choice is no choice: Rahat reads the columns itself.
  }
  return null;
}

async function readSheet(form: FormData): Promise<(Omit<Extract<SheetCheck, { ok: true }>, "ready" | "already" | "priced" | "unnumbered" | "others" | "moreOthers"> & { copies: CopyRow[]; copyRows: number[] }) | Refusal> {
  // A few rows more than a sheet may have, for its headings and any title above them.
  const file = await sheetFile(form.get("file"), { bytes: SHEET_MAX_BYTES, rows: SHEET_MAX_ROWS + 20, columns: SHEET_MAX_COLUMNS });
  if (!file.ok) return { ok: false, error: E[file.problem] };
  if (file.cut) return { ok: false, error: E.cut };
  const tabs = file.otherSheets > 0 ? SHEET_WORDS.tabs(file.sheet, file.otherSheets) : null;
  // The books may be in a tab that was not read.
  const nothingIn = (error: string): Refusal => ({ ok: false, error: tabs ? `${error} ${tabs}` : error });
  const headings = findHeadings(file.rows);
  if (headings === null) return nothingIn(E.noHeadings);
  const columns = readColumns(file.rows[headings]!, chosenRoles(form.get("roles")));
  const said = columns.map(({ heading, role }) => ({ heading, role }));
  const wrong = columnProblem(columns);
  if (wrong) return { ok: true, columns: said, columnError: columnWords(wrong), tabs, problems: [], wrongRows: 0, moreRows: 0, copies: [], copyRows: [] };
  const read = readRows(file.rows, headings, columns);
  const rowsOf = (problems: typeof read.problems) => new Set(problems.map((p) => p.row)).size;
  const listed = read.problems.slice(0, PROBLEMS_SHOWN);
  const wrongRows = rowsOf(read.problems);
  if (read.copies.length + wrongRows > SHEET_MAX_ROWS) return { ok: false, error: E.tooMany };
  if (read.copies.length + wrongRows === 0) return nothingIn(E.nothing);
  return {
    ok: true,
    columns: said,
    columnError: null,
    tabs,
    problems: listed.map((p) => ({ row: p.row, words: rowWords(p) })),
    wrongRows,
    moreRows: wrongRows - rowsOf(listed),
    copies: read.copies,
    copyRows: read.copyRows,
  };
}

/** Every title and copy the library has. A failed read throws. */
async function libraryKept({ supabase, schoolId }: StaffActor): Promise<Kept> {
  const [books, copies] = await Promise.all([
    everyRow((from, to) => supabase.from("library_books").select("id, title, author, isbn, mrp").eq("school_id", schoolId).order("id").range(from, to)),
    everyRow((from, to) => supabase.from("library_copies").select("accession_no, book_id, standing").eq("school_id", schoolId).order("id").range(from, to)),
  ]);
  return {
    books: new Map(books.map((b) => [b.id, b])),
    numbers: new Map(copies.flatMap((c) => (c.accession_no === null ? [] : [[c.accession_no.toLowerCase(), c.book_id] as const]))),
    // A lost or withdrawn copy never takes a number from the sheet.
    unnumbered: copies.filter((c) => c.accession_no === null && c.standing === "shelf").map((c) => c.book_id),
  };
}

/** How many of the titles that had no MRP have one now that the sheet is saved: read back, because a copy given before it had a number brings its title one too. */
async function pricedBy({ supabase, schoolId }: StaffActor, sent: CopyRow[], kept: Kept): Promise<number> {
  const without = [...kept.books.values()].filter((b) => b.mrp === null);
  if (without.length === 0 || sent.every((c) => c.mrp === null)) return 0;
  try {
    const still = new Set((await everyRow((from, to) => supabase.from("library_books").select("id").eq("school_id", schoolId).is("mrp", null).order("id").range(from, to))).map((b) => b.id));
    return without.filter((b) => !still.has(b.id)).length;
  } catch (error) {
    // The sheet is saved, so that is what is said, with the count worked out before.
    console.error("[library-sheet] reading the MRPs back failed:", error);
    return foundInLibrary(sent, kept).priced;
  }
}

/** Reads the sheet and says what Rahat read, saving nothing. */
export async function checkLibrarySheet(slug: string, form: FormData): Promise<SheetCheck> {
  const gated = await gate(slug);
  if (!gated.ok) return gated;
  const read = await readSheet(form);
  if (!read.ok) return read;
  const { copies, copyRows, ...said } = read;
  let kept: Kept;
  try {
    kept = await libraryKept(gated.actor);
  } catch (error) {
    console.error("[library-sheet] reading what the library has failed:", error);
    return { ok: false, error: E.couldnt };
  }
  const { already, priced, unnumbered, others } = foundInLibrary(copies, kept);
  return {
    ...said,
    ready: copies.length - already,
    already,
    priced,
    unnumbered,
    others: others.slice(0, PROBLEMS_SHOWN).map((o) => ({ row: copyRows[o.at]!, words: SHEET_WORDS.other(o.number, o.title, o.has) })),
    moreOthers: Math.max(0, others.length - PROBLEMS_SHOWN),
  };
}

/** Reads the sheet again and adds every copy, or nothing while any row is wrong. */
export async function saveLibrarySheet(slug: string, form: FormData): Promise<SheetSaved> {
  const gated = await gate(slug);
  if (!gated.ok) return gated;
  const read = await readSheet(form);
  if (!read.ok) return read;
  if (read.columnError) return { ok: false, error: read.columnError };
  if (read.wrongRows > 0) return { ok: false, error: E.fixFirst(read.wrongRows) };
  let kept: Kept;
  try {
    kept = await libraryKept(gated.actor);
  } catch (error) {
    console.error("[library-sheet] reading what the library has failed:", error);
    return { ok: false, error: E.couldnt };
  }
  const { data, error } = await gated.actor.supabase.rpc("library_add_books", { p_school: gated.actor.schoolId, p_rows: read.copies });
  const did = data?.[0];
  if (error || !did) {
    if (error?.code === "42501") return { ok: false, error: E.notYours };
    console.error("[library-sheet] library_add_books failed:", error?.code, error?.hint ?? error);
    return { ok: false, error: E.couldnt };
  }
  revalidatePath(`/${slug}/library/books`);
  // The database counts a number put on a copy given before it had one with those it already had.
  const { already } = foundInLibrary(read.copies, kept);
  const priced = await pricedBy(gated.actor, read.copies, kept);
  const numbered = Math.max(0, did.copies_already - already);
  if (did.copies_added + numbered + priced === 0) return { ok: false, error: E.nothingNew };
  return { ok: true, books: did.books_added, copies: did.copies_added, already, numbered, priced };
}
