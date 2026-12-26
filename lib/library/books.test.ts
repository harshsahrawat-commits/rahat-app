import { describe, expect, it, vi } from "vitest";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";
vi.mock("server-only", () => ({}));

import { BOOKS_SHOWN, readBook, readBooks } from "./books";

// What the Books page asks the database for (docs/library.md, part 5), with
// Supabase mocked; that nobody else reads a book is proved on a real database.

const reader = (responses: MockResponses) => {
  const supabase = createMockSupabase({ user: { id: "joshi" }, responses });
  return { supabase, schoolId: "nextgen" } as never as Parameters<typeof readBooks>[0] & { supabase: typeof supabase };
};
const row = (id: string, title: string, author: string | null = null) => ({ id, title, author, shelf: null, library_copies: [{ count: 2 }] });
// Rows as the database hands them over: the asked page, never more than 1,000 at a time.
const inPages = (rows: unknown[]) => (chain: CallRecord[]) => {
  const [from, to] = (chain.find((c) => c.method === "range")?.args ?? [0, Infinity]) as [number, number];
  return { data: rows.slice(from, Math.min(to + 1, from + 1000)) };
};
const asks = (chain: CallRecord[], method: string, column: string) => chain.some((c) => c.method === method && c.args[0] === column);

describe("the titles Books lists", () => {
  it("a title found by its author and one by its name come once each, in the order of their names, beside how many the library holds", async () => {
    const actor = reader({
      "library_books.select": (chain) => {
        if (chain.some((c) => c.method === "select" && JSON.stringify(c.args).includes('"head":true'))) return { count: 812 };
        return { data: asks(chain, "ilike", "title") ? [row("2", "The Ruskin Bond Reader", "Ruskin Bond")] : [row("1", "the Blue Umbrella", "Ruskin Bond"), row("2", "The Ruskin Bond Reader", "Ruskin Bond")] };
      },
    });
    const { books, total, more } = await readBooks(actor, "  ruskin   bond ", 0);
    expect(books.map((b) => [b.title, b.copies])).toEqual([["the Blue Umbrella", 2], ["The Ruskin Bond Reader", 2]]);
    expect([total, more]).toEqual([812, false]);
  });

  it("a copy's number finds the title it is a copy of", async () => {
    const actor = reader({
      "library_books.select": (chain) =>
        asks(chain, "ilike", "title") || asks(chain, "ilike", "author") ? { data: [] } : asks(chain, "eq", "id") ? { data: [row("1", "The Blue Umbrella")] } : { count: 1 },
      "library_copies.select": { data: { book_id: "1" } },
    });
    expect((await readBooks(actor, "1041", 0)).books.map((b) => b.title)).toEqual(["The Blue Umbrella"]);
  });

  it("the title of the copy with that very number comes first, however many titles hold the same figures", async () => {
    const class12 = Array.from({ length: BOOKS_SHOWN + 1 }, (_, i) => row(`c${i}`, `Biology Class 12, part ${i}`));
    const actor = reader({
      "library_books.select": (chain) => (asks(chain, "ilike", "title") ? { data: class12 } : asks(chain, "ilike", "author") ? { data: [] } : asks(chain, "eq", "id") ? { data: [row("1", "The Blue Umbrella")] } : { count: 60 }),
      "library_copies.select": { data: { book_id: "1" } },
    });
    const { books, more } = await readBooks(actor, "12", 0);
    expect([books[0]!.title, books.length, more]).toEqual(["The Blue Umbrella", BOOKS_SHOWN, true]);
  });

  it("a library of more titles than one page holds says there are more", async () => {
    const all = Array.from({ length: BOOKS_SHOWN + 1 }, (_, i) => row(String(i), `Book ${i}`));
    const { books, more } = await readBooks(reader({ "library_books.select": (chain) => (chain.some((c) => c.method === "range") ? { data: all } : { count: all.length }) }), "", 0);
    expect([books.length, more]).toEqual([BOOKS_SHOWN, true]);
  });

  it("a read that fails is an error, never an empty library", async () => {
    await expect(readBooks(reader({ "library_books.select": { error: { message: "no connection" } } }), "", 0)).rejects.toThrow();
  });
});

describe("one title opened", () => {
  it("a copy with an open loan is out, and one without is not", async () => {
    const copy = (id: string, loans: { ended_on: null }[]) => ({ id, accession_no: id, reference_only: false, standing: "shelf", library_loans: loans });
    const actor = reader({
      "library_books.select": { data: { id: "1", title: "The Blue Umbrella", author: null, publisher: null, isbn: null, subject: null, shelf: null } },
      "library_copies.select": inPages([copy("1041", [{ ended_on: null }]), copy("1042", [])]),
    });
    expect((await readBook(actor, "1"))?.copies.map((c) => [c.number, c.isOut])).toEqual([["1041", true], ["1042", false]]);
    // Only open loans are asked for, so a copy taken back last week is not shown as out.
    expect(actor.supabase.callsFor("library_copies")).toContainEqual(expect.objectContaining({ method: "is", args: ["library_loans.ended_on", null] }));
  });

  it("a textbook bank of 1,200 copies of one title shows all 1,200, though the database hands over 1,000 at a time", async () => {
    const bank = Array.from({ length: 1200 }, (_, i) => ({ id: `c${i}`, accession_no: String(5001 + i), reference_only: false, standing: "shelf", library_loans: [] }));
    const actor = reader({
      "library_books.select": { data: { id: "1", title: "Mathematics, Class 8", author: null, publisher: null, isbn: null, subject: null, shelf: null } },
      "library_copies.select": inPages(bank),
    });
    const copies = (await readBook(actor, "1"))!.copies;
    expect([copies.length, copies.at(-1)?.number]).toEqual([1200, "6200"]);
  });

  it("a title of another school is not found", async () => {
    const actor = reader({ "library_books.select": { data: null } });
    expect(await readBook(actor, "1")).toBeNull();
    expect(actor.supabase.callsFor("library_books")).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", "nextgen"] }));
  });
});
