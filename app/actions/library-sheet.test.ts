import ExcelJS from "exceljs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SHEET_WORDS as W } from "@/lib/library/sheet-words";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * "Upload sheet" on Books (docs/library.md, part 8) with Supabase and "who is
 * asking" mocked. That library_add_books() keeps every copy or none, and a
 * number once, is proven in the tenant-isolation suite; here: what is read
 * from the file, what is said back, and that nothing is sent while a row is
 * wrong.
 */

const { mockStaffForAction } = vi.hoisted(() => ({ mockStaffForAction: vi.fn() }));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction, staffForPage: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("server-only", () => ({}));

import { checkLibrarySheet, saveLibrarySheet } from "./library-sheet";

const SCHOOL = "00000000-0000-4000-8000-000000000001";

function setup(responses: MockResponses = {}, keeps = true) {
  const supabase = createMockSupabase({
    user: { id: "joshi" },
    responses: {
      "rpc.schools_i_keep_library": { data: keeps ? [SCHOOL] : [] },
      "library_books.select": { data: [] },
      "library_copies.select": { data: [] },
      ...responses,
    },
  });
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, userId: "joshi", slug: "nextgen" } });
  return supabase;
}
const sheet = (lines: string[], roles?: string[], name = "books.csv") => {
  const f = new FormData();
  f.set("file", new File([lines.join("\n")], name, { type: "text/csv" }));
  if (roles) f.set("roles", JSON.stringify(roles));
  return f;
};
/** Read page by page until an empty one, so only the first page holds rows; `priced` are the titles that have an MRP once the sheet is saved. */
const firstPage = (rows: Record<string, unknown>[], priced: string[] = []) => (chain: { method: string; args: unknown[] }[]) => ({
  data: chain.some((c) => c.method === "range" && c.args[0] === 0) ? (chain.some((c) => c.method === "is") ? rows.filter((r) => r.mrp === null && !priced.includes(r.id as string)) : rows) : [],
});
const GOOD = ["Accession No,Title,Author", "1041,The Blue Umbrella,Ruskin Bond", "1042,The Blue Umbrella,Ruskin Bond", "1050,Malgudi Days,R. K. Narayan"];
const WRONG = [...GOOD, "1051,,Ruskin Bond"];

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("Upload sheet on Books", () => {
  it("check 1: a sheet with one wrong row says which, and Save sends nothing until it is put right", async () => {
    const supabase = setup();
    const checked = await checkLibrarySheet("nextgen", sheet(WRONG));
    expect(checked).toMatchObject({ ok: true, ready: 3, wrongRows: 1, moreRows: 0, problems: [{ row: 5, words: "This copy has no title." }] });
    expect(await saveLibrarySheet("nextgen", sheet(WRONG))).toEqual({ ok: false, error: "Fix the 1 row above first; nothing was saved." });
    expect(supabase.callsFor("rpc.library_add_books")).toHaveLength(0);
  });

  it("check 1: a sheet that reads cleanly is saved whole, every copy in one go", async () => {
    const supabase = setup({ "rpc.library_add_books": { data: [{ books_added: 2, copies_added: 3, copies_already: 0 }] } });
    expect(await saveLibrarySheet("nextgen", sheet(GOOD))).toEqual({ ok: true, books: 2, copies: 3, already: 0, numbered: 0, priced: 0 });
    const sent = supabase.callsFor("rpc.library_add_books")[0]!.args[0] as { p_school: string; p_rows: { accession_no: string; title: string }[] };
    expect(sent.p_school).toBe(SCHOOL);
    expect(sent.p_rows.map((r) => [r.accession_no, r.title])).toEqual([
      ["1041", "The Blue Umbrella"],
      ["1042", "The Blue Umbrella"],
      ["1050", "Malgudi Days"],
    ]);
  });

  it("check 1: a sheet too long to read to its end is refused, never saved in part, even when many of its rows hold only a serial number", async () => {
    const supabase = setup();
    const serials = Array.from({ length: 1000 }, (_, i) => `${i},,`);
    const copies = Array.from({ length: 9_500 }, (_, i) => `${i},N${i},Book`);
    const long = sheet(["S.No.,Acc. No.,Title", ...serials, ...copies]);
    expect(await checkLibrarySheet("nextgen", long)).toEqual({ ok: false, error: W.errors.cut });
    expect(await saveLibrarySheet("nextgen", long)).toEqual({ ok: false, error: W.errors.cut });
    expect(supabase.callsFor("rpc.library_add_books")).toHaveLength(0);
  });

  it("a workbook with a tab for each almirah says which tab was read and that the others were not", async () => {
    setup();
    const book = new ExcelJS.Workbook();
    for (const name of ["Fiction", "Science"]) for (const row of [["Acc. No.", "Title"], [`${name}-1`, "Book"]]) (book.getWorksheet(name) ?? book.addWorksheet(name)).addRow(row);
    const f = new FormData();
    f.set("file", new File([new Uint8Array((await book.xlsx.writeBuffer()) as ArrayBuffer)], "library.xlsx"));
    expect(await checkLibrarySheet("nextgen", f)).toMatchObject({ ok: true, ready: 1, tabs: "Only the first tab, Fiction, is read. 1 other tab is not: save it as a file of its own and upload that too." });
    expect(await checkLibrarySheet("nextgen", sheet(GOOD))).toMatchObject({ ok: true, tabs: null });
  });

  it("a workbook whose first tab is an index, or empty under its headings, is refused saying the other tabs were not read", async () => {
    setup();
    const upload = async (first: string[][]) => {
      const book = new ExcelJS.Workbook();
      book.addWorksheet("Index").addRows(first);
      for (const name of ["Fiction", "Science"]) book.addWorksheet(name).addRows([["Acc. No.", "Title"], [`${name}-1`, "Book"]]);
      const f = new FormData();
      f.set("file", new File([new Uint8Array((await book.xlsx.writeBuffer()) as ArrayBuffer)], "library.xlsx"));
      return checkLibrarySheet("nextgen", f);
    };
    const others = "Only the first tab, Index, is read. 2 other tabs are not: save each as a file of its own and upload those too.";
    expect(await upload([["Fiction, page 1"], ["Science, page 2"]])).toEqual({ ok: false, error: `${W.errors.noHeadings} ${others}` });
    expect(await upload([["Acc. No.", "Title"]])).toEqual({ ok: false, error: `${W.errors.nothing} ${others}` });
  });

  it("Godaan typed under 1041, which is The Blue Umbrella in the library, is named by its row and never passed off as added", async () => {
    setup({
      "library_books.select": firstPage([{ id: "umbrella", title: "The Blue Umbrella", author: "Ruskin Bond", isbn: null, mrp: 199 }]),
      "library_copies.select": firstPage(["1041", "1042"].map((accession_no) => ({ accession_no, book_id: "umbrella", standing: "shelf" }))),
    });
    const lines = ["Accession No,Title,Author", "1042,the blue umbrella,Ruskin Bond", "", "1041,Godaan,Premchand"];
    expect(await checkLibrarySheet("nextgen", sheet(lines))).toMatchObject({
      ok: true,
      ready: 0,
      already: 2,
      wrongRows: 0,
      others: [{ row: 4, words: "1041 is The Blue Umbrella in the library, so Godaan is not added under it." }],
      moreOthers: 0,
    });
    const many = ["Accession No,Title", ...Array.from({ length: 2 }, (_, i) => `${1041 + i},Godaan`)];
    expect(await checkLibrarySheet("nextgen", sheet(many))).toMatchObject({ others: [{ row: 2 }, { row: 3 }] });
  });

  it("check 1: the same sheet again has nothing to add, and says so", async () => {
    setup({
      "library_books.select": firstPage([{ id: "atlas", title: "Atlas", author: null, isbn: null, mrp: 199 }]),
      "library_copies.select": firstPage(["1041", "1042", "1050"].map((n) => ({ accession_no: n, book_id: "atlas", standing: "shelf" }))),
      "rpc.library_add_books": { data: [{ books_added: 0, copies_added: 0, copies_already: 3 }] },
    });
    expect(await checkLibrarySheet("nextgen", sheet(GOOD))).toMatchObject({ ok: true, ready: 0, already: 3 });
    expect(await saveLibrarySheet("nextgen", sheet(GOOD))).toEqual({ ok: false, error: W.errors.nothingNew });
  });

  it("Godaan, given to Aarav before it had a number, takes the sheet's number and MRP: Check says it may, Save says it did", async () => {
    setup({
      "library_books.select": firstPage([{ id: "godaan", title: "Godaan", author: null, isbn: null, mrp: null }, { id: "gaban", title: "Gaban", author: null, isbn: null, mrp: null }], ["godaan"]),
      "library_copies.select": firstPage([{ accession_no: null, book_id: "godaan", standing: "shelf" }, { accession_no: null, book_id: "gaban", standing: "shelf" }, { accession_no: null, book_id: "godaan", standing: "lost" }]),
      "rpc.library_add_books": { data: [{ books_added: 0, copies_added: 0, copies_already: 1 }] },
    });
    const lines = ["Accession No,Title,Author,MRP", "G-12,Godaan,Premchand,150"];
    expect(await checkLibrarySheet("nextgen", sheet(lines))).toMatchObject({ ok: true, ready: 1, already: 0, unnumbered: 1 });
    expect(W.unnumbered(1)).toBe("1 copy given before it had a number has a title in this sheet: where Rahat can tell it is the same copy, Save puts the sheet's number on it, and its MRP on a title that has none, instead of adding another.");
    expect(await saveLibrarySheet("nextgen", sheet(lines))).toEqual({ ok: true, books: 0, copies: 0, already: 0, numbered: 1, priced: 1 });
  });

  it("a sheet that only gives its number to a copy lent without one is a save that worked, and says so", async () => {
    setup({ "rpc.library_add_books": { data: [{ books_added: 0, copies_added: 0, copies_already: 1 }] } });
    const saved = await saveLibrarySheet("nextgen", sheet(["Accession No,Title", "G-12,Godaan"]));
    expect(saved).toEqual({ ok: true, books: 0, copies: 0, already: 0, numbered: 1, priced: 0 });
    expect(W.saved(0, 0, 0, 1, 0)).toBe("1 number is now on a book given before it had one.");
    expect(W.saved(1, 2, 1, 1, 0)).toBe("2 copies added, 1 new title. 1 number is now on a book given before it had one. 1 number was in the library already.");
  });

  it("the same sheet with its prices typed in is worth saving: each title with no MRP takes the sheet's, and no title's own MRP is changed", async () => {
    const umbrella = { id: "umbrella", title: "The Blue Umbrella", author: "Ruskin Bond", isbn: null, mrp: null };
    const malgudi = { id: "malgudi", title: "Malgudi Days", author: "R. K. Narayan", isbn: null, mrp: 250 };
    const supabase = setup({
      "library_books.select": firstPage([umbrella, malgudi], ["umbrella"]),
      "library_copies.select": firstPage([["1041", "umbrella"], ["1042", "umbrella"], ["1050", "malgudi"]].map(([accession_no, book_id]) => ({ accession_no, book_id, standing: "shelf" }))),
      "rpc.library_add_books": { data: [{ books_added: 0, copies_added: 0, copies_already: 3 }] },
    });
    const priced = ["Accession No,Title,Author,MRP", "1041,The Blue Umbrella,Ruskin Bond,Rs. 199/-", "1042,The Blue Umbrella,Ruskin Bond,199", "1050,Malgudi Days,R. K. Narayan,299"];
    expect(await checkLibrarySheet("nextgen", sheet(priced))).toMatchObject({ ok: true, ready: 0, already: 3, priced: 1 });
    expect(await saveLibrarySheet("nextgen", sheet(priced))).toEqual({ ok: true, books: 0, copies: 0, already: 3, numbered: 0, priced: 1 });
    const sent = supabase.callsFor("rpc.library_add_books")[0]!.args[0] as { p_rows: { mrp: number | null }[] };
    expect(sent.p_rows.map((r) => r.mrp)).toEqual([199, 199, 299]);
    expect(W.saved(0, 0, 3, 0, 1)).toBe("1 title already in the library has an MRP now. 3 numbers were in the library already.");
    // A new copy of that title brings its MRP too; one under another title's name does not.
    expect(await checkLibrarySheet("nextgen", sheet([priced[0]!, "1060,The Blue Umbrella,Ruskin Bond,199"]))).toMatchObject({ ready: 1, already: 0, priced: 1 });
    expect(await checkLibrarySheet("nextgen", sheet([priced[0]!, "1041,Another title,Ruskin Bond,199"]))).toMatchObject({ ready: 0, already: 1, priced: 0 });
    // With no prices in it, the sheet has nothing to add.
    expect(await saveLibrarySheet("nextgen", sheet(GOOD))).toEqual({ ok: false, error: W.errors.nothingNew });
  });

  it("the check saves nothing", async () => {
    const supabase = setup();
    await checkLibrarySheet("nextgen", sheet(GOOD));
    expect(supabase.callsFor("rpc.library_add_books")).toHaveLength(0);
  });

  it("a column the Library chose is read as chosen, and two alike are asked about before any row", async () => {
    const supabase = setup();
    const lines = ["Number in our book,Title", "1041,The Blue Umbrella", "1042,Malgudi Days"];
    // One heading Rahat knows is not enough to find the headings row.
    expect(await checkLibrarySheet("nextgen", sheet(lines))).toEqual({ ok: false, error: W.errors.noHeadings });
    const three = ["Our mark,Title,Author", "1041,The Blue Umbrella,Ruskin Bond"];
    expect(await checkLibrarySheet("nextgen", sheet(three))).toMatchObject({ ok: true, columnError: "Choose the column that holds each copy's accession number." });
    expect(await checkLibrarySheet("nextgen", sheet(three, ["number", "title", "author"]))).toMatchObject({ ok: true, columnError: null, ready: 1 });
    expect(await saveLibrarySheet("nextgen", sheet(three, ["number", "title", "title"]))).toMatchObject({ ok: false });
    expect(supabase.callsFor("rpc.library_add_books")).toHaveLength(0);
  });

  it("only the first 100 things to fix are listed, and the rows left out are counted", async () => {
    setup();
    const lines = ["Accession No,Title", ...Array.from({ length: 130 }, (_, i) => `${i + 1},`)];
    const checked = await checkLibrarySheet("nextgen", sheet(lines));
    expect(checked).toMatchObject({ ok: true, wrongRows: 130, moreRows: 30 });
    expect(checked.ok && checked.problems).toHaveLength(100);
  });

  it("a sheet of 10,000 copies is read and one of 10,001 is refused", async () => {
    setup();
    const lines = (n: number) => ["Accession No,Title", ...Array.from({ length: n }, (_, i) => `${i + 1},Atlas`)];
    expect(await checkLibrarySheet("nextgen", sheet(lines(10_000)))).toMatchObject({ ok: true, ready: 10_000 });
    expect(await checkLibrarySheet("nextgen", sheet(lines(10_001)))).toEqual({ ok: false, error: W.errors.tooMany });
  });

  it("no file, another kind of file and a sheet with no copies are each refused in words", async () => {
    setup();
    expect(await checkLibrarySheet("nextgen", new FormData())).toEqual({ ok: false, error: W.errors.noFile });
    expect(await checkLibrarySheet("nextgen", sheet(GOOD, undefined, "books.pdf"))).toEqual({ ok: false, error: W.errors.notASheet });
    expect(await checkLibrarySheet("nextgen", sheet(["Accession No,Title"]))).toEqual({ ok: false, error: W.errors.nothing });
  });

  it("someone who does not keep the library is refused before the file is read, for the check and the save", async () => {
    const supabase = setup({}, false);
    expect(await checkLibrarySheet("nextgen", sheet(GOOD))).toEqual({ ok: false, error: W.errors.notYours });
    expect(await saveLibrarySheet("nextgen", sheet(GOOD))).toEqual({ ok: false, error: W.errors.notYours });
    expect(supabase.callsFor("rpc.library_add_books")).toHaveLength(0);
  });

  it("a read or a save that fails is said, never shown as nothing to add", async () => {
    setup({ "library_copies.select": { error: { message: "down" } }, "rpc.library_add_books": { error: { code: "57014", message: "timeout" } } });
    expect(await checkLibrarySheet("nextgen", sheet(GOOD))).toEqual({ ok: false, error: W.errors.couldnt });
    expect(await saveLibrarySheet("nextgen", sheet(GOOD))).toEqual({ ok: false, error: W.errors.couldnt });
  });
});
