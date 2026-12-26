import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * The Books page's saves (docs/library.md, part 5) with Supabase and "who is
 * asking" mocked. What the database refuses is proven in the tenant-isolation
 * suite; here: what is asked of it, that a book of another school is never
 * changed, and where each answer sends the page.
 */

const { mockStaffForAction } = vi.hoisted(() => ({ mockStaffForAction: vi.fn() }));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction, staffForPage: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("server-only", () => ({}));

import { addBook, addCopies, markCopy, saveBook, saveCopy } from "./library-books";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const BOOK = id(2);
const COPY = id(3);
const UMBRELLA = { title: "The Blue Umbrella", author: "Ruskin Bond", publisher: null, isbn: null, subject: "Fiction", shelf: "B2", mrp: 250 };

function setup(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "joshi" }, responses });
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, userId: "joshi", slug: "nextgen" } });
  return supabase;
}
const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};
/** The page a save opens next, without its `n`, a mark new on every save (#252). */
async function landing(run: Promise<string>): Promise<string> {
  const to = new URL(await run, "https://rahat.test");
  to.searchParams.delete("n");
  return `${to.pathname}${to.search}`;
}
const PAGE = "/nextgen/library/books";

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("the Books page's saves", () => {
  it("The Blue Umbrella typed with 1041, 1042 and 1043 is handed over as three copies of one book", async () => {
    const supabase = setup({ "rpc.library_add_books": { data: [{ books_added: 1, copies_added: 3, copies_already: 0 }] } });
    const typed = { title: " The Blue  Umbrella ", author: "Ruskin Bond", subject: "Fiction", shelf: "B2", mrp: "₹250", numbers: "1041, 1042,\n1043" };
    expect(await landing(addBook("nextgen", form(typed)))).toBe(`${PAGE}?added=3&already=0`);
    expect(supabase.callsFor("rpc.library_add_books")[0]!.args[0]).toEqual({
      p_school: SCHOOL,
      p_rows: ["1041", "1042", "1043"].map((n) => ({ ...UMBRELLA, accession_no: n, reference: false })),
    });
  });

  it("more copies join the book they are added to, as reference copies when ticked", async () => {
    const supabase = setup({
      "library_books.select": { data: UMBRELLA },
      "rpc.library_add_books": { data: [{ books_added: 0, copies_added: 1, copies_already: 1 }] },
    });
    expect(await landing(addCopies("nextgen", form({ book: BOOK, q: "blue", numbers: "1043, 1044", reference: "on" })))).toBe(`${PAGE}?book=${BOOK}&q=blue&added=1&already=1`);
    expect(supabase.callsFor("rpc.library_add_books")[0]!.args[0]).toMatchObject({ p_rows: [{ ...UMBRELLA, accession_no: "1043", reference: true }, { accession_no: "1044" }] });
  });

  it("a new book refused keeps what was typed, so only the mistake is typed again", async () => {
    const supabase = setup({ "rpc.library_add_books": { error: { code: "23514", hint: "library_accession_twice", message: "twice" } } });
    const to = new URL(await addBook("nextgen", form({ title: "Panchatantra", numbers: "7, 7", reference: "on" })), "https://rahat.test").searchParams;
    expect([to.get("error"), to.get("new_title"), to.get("new_numbers"), to.get("new_reference")]).toEqual(["number_twice", "Panchatantra", "7, 7", "on"]);
    expect(await landing(addBook("nextgen", form({ title: "", numbers: "7" })))).toBe(`${PAGE}?error=title&new_numbers=7`);
    expect(await landing(addBook("nextgen", form({ title: "Panchatantra", numbers: " , " })))).toContain("error=numbers");
    expect(await landing(addBook("nextgen", form({ title: "Panchatantra", shelf: "x".repeat(41), numbers: "7" })))).toContain("error=too_long");
    expect(supabase.callsFor("rpc.library_add_books")).toHaveLength(1);
  });

  it("numbers pasted from a column of a sheet are a copy each, and come back a comma between two when refused", async () => {
    const supabase = setup({ "rpc.library_add_books": { error: { code: "23514", hint: "library_accession_twice", message: "twice" } } });
    const to = new URL(await addBook("nextgen", form({ title: "Panchatantra", numbers: "1041\r\n1042\r\n1041\r\n" })), "https://rahat.test").searchParams;
    expect(supabase.callsFor("rpc.library_add_books")[0]!.args[0]).toMatchObject({ p_rows: [{ accession_no: "1041" }, { accession_no: "1042" }, { accession_no: "1041" }] });
    expect(to.get("new_numbers")).toBe("1041, 1042, 1041");
  });

  it("a list of numbers too long for the page's address comes back empty and is said to, never cut in the middle of a number", async () => {
    setup({ "rpc.library_add_books": { error: { code: "23514", hint: "library_accession_twice", message: "twice" } } });
    const numbers = Array.from({ length: 200 }, (_, i) => String(10001 + i));
    const back = async (n: number) => new URL(await addBook("nextgen", form({ title: "Panchatantra", numbers: numbers.slice(0, n).join(", ") })), "https://rahat.test").searchParams;
    expect((await back(200)).get("new_numbers")).toBe(numbers.join(", "));
    numbers.push(...Array.from({ length: 400 }, (_, i) => String(20001 + i)));
    const long = await back(600);
    expect([long.get("new_numbers"), long.get("new_title"), long.get("list")]).toEqual([null, "Panchatantra", "long"]); // the page says the list has to be pasted again
    expect((await back(200)).get("list")).toBeNull();
  });

  it("more copies refused, or a book's corrections, keep what was typed too: 40 pasted numbers are never pasted twice", async () => {
    setup({ "library_books.select": { data: UMBRELLA }, "rpc.library_add_books": { error: { code: "23514", hint: "library_accession_twice", message: "twice" } } });
    const at = async (page: Promise<string>) => Object.fromEntries([...new URL(await page, "https://rahat.test").searchParams].filter(([k]) => k !== "n"));
    expect(await at(addCopies("nextgen", form({ book: BOOK, numbers: "7\n8\n7", reference: "on" })))).toEqual({ book: BOOK, error: "number_twice", more_numbers: "7, 8, 7", more_reference: "on" });
    setup({ "library_books.update": { error: { code: "23505", message: "library_books_same_uq" } } });
    expect(await at(saveBook("nextgen", form({ book: BOOK, title: "Panchatantra", author: "Vishnu Sharma", shelf: "" })))).toEqual({
      book: BOOK,
      error: "same_book",
      edit_title: "Panchatantra",
      edit_author: "Vishnu Sharma",
    });
  });

  it("a copy given out since the page was opened is not marked lost from Books, so its loan stands", async () => {
    const supabase = setup({ "library_copies.select": { data: { id: COPY } }, "library_loans.select": { data: [{ id: id(9) }] } });
    expect(await landing(markCopy("nextgen", form({ copy: COPY, book: BOOK, standing: "lost" })))).toBe(`${PAGE}?book=${BOOK}&error=copy_out`);
    expect(supabase.callsFor("rpc.library_mark_copy")).toHaveLength(0);
    const inside = setup({ "library_copies.select": { data: { id: COPY } }, "library_loans.select": { data: [] }, "rpc.library_mark_copy": { data: null } });
    expect(await landing(markCopy("nextgen", form({ copy: COPY, book: BOOK, standing: "lost" })))).toBe(`${PAGE}?book=${BOOK}&saved=copy`);
    expect(inside.callsFor("library_loans")).toContainEqual(expect.objectContaining({ method: "is", args: ["ended_on", null] }));
  });

  it("a corrected book or copy is saved only in this school, and one the database did not change is said so", async () => {
    const supabase = setup({ "library_books.update": { data: [{ id: BOOK }] }, "library_copies.update": { data: [] } });
    expect(await landing(saveBook("nextgen", form({ book: BOOK, title: "The Blue Umbrella", shelf: "" })))).toBe(`${PAGE}?book=${BOOK}&saved=book`);
    expect(supabase.callsFor("library_books").map((c) => [c.method, ...c.args])).toEqual([
      ["update", { title: "The Blue Umbrella", author: null, publisher: null, isbn: null, subject: null, shelf: null, mrp: null }],
      ["eq", "id", BOOK],
      ["eq", "school_id", SCHOOL],
      ["select", "id"],
    ]);
    expect(await landing(saveCopy("nextgen", form({ copy: COPY, number: "1041" })))).toBe(`${PAGE}?error=not_yours`);
  });

  it("an MRP that is no price is refused and comes back as typed, and an empty one means nobody knows it yet", async () => {
    const supabase = setup({ "library_books.update": { data: [{ id: BOOK }] } });
    for (const mrp of ["abc", "0", "100001"]) {
      const to = await landing(saveBook("nextgen", form({ book: BOOK, title: "The Blue Umbrella", mrp })));
      expect(to, mrp).toMatch(new RegExp(`\\?book=${BOOK}&error=mrp&`));
      expect(new URLSearchParams(to.split("?")[1]).get("edit_mrp"), mrp).toBe(mrp);
    }
    expect(supabase.callsFor("library_books")).toHaveLength(0);
    expect(await landing(saveBook("nextgen", form({ book: BOOK, title: "The Blue Umbrella", mrp: "" })))).toBe(`${PAGE}?book=${BOOK}&saved=book`);
  });

  it("a lost copy found again names itself, so the page can say what became of the MRP its family was charged", async () => {
    setup({ "library_copies.select": { data: { id: COPY, standing: "lost" } }, "rpc.library_mark_copy": { data: null } });
    expect(await landing(markCopy("nextgen", form({ copy: COPY, book: BOOK, standing: "shelf" })))).toBe(`${PAGE}?book=${BOOK}&saved=found&copy=${COPY}`);
    setup({ "library_copies.select": { data: { id: COPY, standing: "withdrawn" } }, "rpc.library_mark_copy": { data: null } });
    expect(await landing(markCopy("nextgen", form({ copy: COPY, book: BOOK, standing: "shelf" })))).toBe(`${PAGE}?book=${BOOK}&saved=copy`);
  });

  it("a copy with no number yet is marked Reference without one, and a copy that has a number never loses it", async () => {
    const bare = setup({ "library_copies.update": { data: [{ id: COPY }] } });
    expect(await landing(saveCopy("nextgen", form({ copy: COPY, number: " ", reference: "on" })))).toBe(`${PAGE}?saved=copy`);
    expect(bare.callsFor("library_copies").map((c) => [c.method, ...c.args])).toEqual([
      ["update", { reference_only: true }],
      ["eq", "id", COPY],
      ["eq", "school_id", SCHOOL],
      ["is", "accession_no", null],
      ["select", "id"],
    ]);
    setup({ "library_copies.update": { data: [] } });
    expect(await landing(saveCopy("nextgen", form({ copy: COPY, number: "" })))).toBe(`${PAGE}?error=numbers&row=${COPY}&row_number=`);
  });

  it("copy 1041 corrected to 1042, which another copy has, comes back to its own row as typed, its Reference tick with it", async () => {
    setup({ "library_copies.update": { error: { code: "23505", message: 'duplicate key value violates unique constraint "library_copies_accession_uq"' } } });
    expect(await landing(saveCopy("nextgen", form({ copy: COPY, book: BOOK, number: "1042", reference: "on" })))).toBe(
      `${PAGE}?book=${BOOK}&error=number_taken&row=${COPY}&row_number=1042&row_reference=on`,
    );
  });

  it("a number another copy has, and a book the library already has, are refused in words", async () => {
    setup({
      "library_copies.update": { error: { code: "23505", message: 'duplicate key value violates unique constraint "library_copies_accession_uq"' } },
      "library_books.update": { error: { code: "23505", message: 'duplicate key value violates unique constraint "library_books_same_uq"' } },
    });
    expect(await landing(saveCopy("nextgen", form({ copy: COPY, number: "1042" })))).toBe(`${PAGE}?error=number_taken&row=${COPY}&row_number=1042`);
    expect(await landing(saveBook("nextgen", form({ book: BOOK, title: "The Blue Umbrella" })))).toMatch(new RegExp(`\\?book=${BOOK}&error=same_book(&|$)`)); // what was typed comes back after it
  });

  it("withdraws a copy of this school's, and nothing of another's", async () => {
    const supabase = setup({ "library_copies.select": { data: { id: COPY } }, "rpc.library_mark_copy": { data: null } });
    expect(await landing(markCopy("nextgen", form({ copy: COPY, book: BOOK, standing: "withdrawn" })))).toBe(`${PAGE}?book=${BOOK}&saved=copy`);
    expect(supabase.callsFor("rpc.library_mark_copy")[0]!.args[0]).toEqual({ p_copy: COPY, p_standing: "withdrawn" });
    const other = setup({ "library_copies.select": { data: null } });
    expect(await landing(markCopy("nextgen", form({ copy: COPY, standing: "withdrawn" })))).toBe(`${PAGE}?error=not_yours`);
    expect(other.callsFor("rpc.library_mark_copy")).toHaveLength(0);
  });
});
