/**
 * The reads behind the Books page (docs/library.md, part 5): the titles the
 * library holds, one page or those a search names, and one title with its
 * copies. The page asks libraryForPage() first (lib/library/reads.ts).
 */

import { everyRow } from "@/lib/fees/reads";
import { literally, starless } from "@/lib/library/reads";
import { libraryWords } from "@/lib/library/words-kept";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readCount, readData } from "@/lib/supabase/read-guard";

type Reader = Pick<StaffActor, "supabase" | "schoolId">;

export const BOOKS_SHOWN = 50;

export type BookRow = { id: string; title: string; author: string | null; shelf: string | null; copies: number };

const ROW = "id, title, author, shelf, library_copies(count)" as const;
type Row = { id: string; title: string; author: string | null; shelf: string | null; library_copies: { count: number }[] };
const rowOf = (r: Row): BookRow => ({ id: r.id, title: r.title, author: r.author, shelf: r.shelf, copies: r.library_copies[0]?.count ?? 0 });

/**
 * With words: first the title of the copy with that number, then the titles
 * whose title or author holds them. Without: the page of titles after `from`.
 */
export async function readBooks(actor: Reader, asked: string, from: number): Promise<{ books: BookRow[]; total: number; more: boolean }> {
  const { supabase, schoolId } = actor;
  const base = () => supabase.from("library_books").select(ROW).eq("school_id", schoolId).order("title").order("id");
  const words = libraryWords(asked);
  const [all, ...found] = await Promise.all([
    supabase.from("library_books").select("id", { count: "exact", head: true }).eq("school_id", schoolId),
    ...(words
      ? [base().ilike("title", `%${literally(words)}%`).limit(BOOKS_SHOWN + 1), base().ilike("author", `%${literally(words)}%`).limit(BOOKS_SHOWN + 1)]
      : [base().range(from, from + BOOKS_SHOWN)]),
  ]);
  const total = readCount(all);
  const rows = new Map(found.flatMap((r) => (readData(r) ?? []).map((b) => [b.id, rowOf(b)] as const)));
  let numbered: string | null = null;
  if (words) {
    const copies = supabase.from("library_copies").select("book_id").eq("school_id", schoolId);
    const one = readData(await (starless(words) ? copies.ilike("accession_no", literally(words)) : copies.eq("accession_no", words)).maybeSingle());
    numbered = one?.book_id ?? null;
    if (numbered && !rows.has(numbered)) for (const b of readData(await base().eq("id", numbered)) ?? []) rows.set(b.id, rowOf(b));
  }
  const books = [...rows.values()];
  const byNumber = (b: BookRow) => (b.id === numbered ? 0 : 1);
  if (words) books.sort((a, b) => byNumber(a) - byNumber(b) || a.title.localeCompare(b.title, "en", { sensitivity: "base" }));
  return { books: books.slice(0, BOOKS_SHOWN), total, more: books.length > BOOKS_SHOWN };
}

/** `number` is null while the copy has none: a book given before the school's sheet was typed. */
export type BookCopy = { id: string; number: string | null; referenceOnly: boolean; standing: "shelf" | "lost" | "withdrawn"; isOut: boolean };
export type Book = {
  id: string;
  title: string;
  author: string | null;
  publisher: string | null;
  isbn: string | null;
  subject: string | null;
  shelf: string | null;
  /** The price printed on the book, in rupees; null until the school gives it. */
  mrp: number | null;
  copies: BookCopy[];
};

/** One title of this school with its copies, or null when the school has no such title. */
export async function readBook(actor: Reader, id: string): Promise<Book | null> {
  const { supabase, schoolId } = actor;
  const book = readData(await supabase.from("library_books").select("id, title, author, publisher, isbn, subject, shelf, mrp").eq("school_id", schoolId).eq("id", id).maybeSingle());
  if (!book) return null;
  // Every copy, in pages: a textbook bank holds more of one title than one answer carries.
  // The rows library_loans holds open are the copies that are out.
  const copies = await everyRow((from, to) =>
    supabase
      .from("library_copies")
      .select("id, accession_no, reference_only, standing, library_loans(ended_on)")
      .eq("school_id", schoolId)
      .eq("book_id", id)
      .is("library_loans.ended_on", null)
      .order("accession_no")
      .order("id")
      .range(from, to),
  );
  return {
    ...book,
    mrp: book.mrp === null ? null : Number(book.mrp),
    copies: copies.map((c) => ({
      id: c.id,
      number: c.accession_no,
      referenceOnly: c.reference_only,
      standing: c.standing as BookCopy["standing"],
      isOut: c.library_loans.length > 0,
    })),
  };
}
