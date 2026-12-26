import { describe, expect, it } from "vitest";
import { columnProblem, findHeadings, readColumns, readRows, type Role } from "./sheet";
import { columnWords, rowWords } from "./sheet-words";

/**
 * Reading the library's own sheet (docs/library.md, part 8): the headings
 * library sheets use, what each column holds, and each copy's row or what is
 * wrong with it.
 */

const HEADINGS = ["S.No.", "Accession No.", "Name of the Book", "Author", "Publisher", "ISBN", "Subject", "Almirah No.", "Price (₹)", "Reference"];
const row = (...cells: string[]) => cells;
const read = (...rows: string[][]) => readRows([HEADINGS, ...rows], 0, readColumns(HEADINGS, null));

describe("the headings of a library's sheet", () => {
  it("reads the words library sheets use, and leaves out the serial number and the price", () => {
    expect(readColumns(HEADINGS, null).map((c) => c.role)).toEqual(["skip", "number", "title", "author", "publisher", "isbn", "subject", "shelf", "skip", "reference"]);
  });

  it("finds the headings under the school's name, and none in a sheet without them", () => {
    expect(findHeadings([["Library Stock 2026"], [], HEADINGS, ["1", "1041"]])).toBe(2);
    expect(findHeadings([["1", "1041", "The Blue Umbrella"]])).toBeNull();
  });

  it("the second of two columns read alike is left out, and the Library's own choice wins over Rahat's reading", () => {
    expect(readColumns(["Acc No", "Title", "Name of the book"], null).map((c) => c.role)).toEqual(["number", "title", "skip"]);
    const chosen: Role[] = ["number", "skip", "title"];
    expect(readColumns(["Acc No", "Title", "Name of the book"], chosen).map((c) => c.role)).toEqual(chosen);
  });

  it("a heading that says accession is the accession number wherever it stands, and a Title wins over a Name", () => {
    const roles = (...headings: string[]) => readColumns(headings, null).map((c) => c.role);
    expect(roles("Book ID", "Accession No.", "Title")).toEqual(["skip", "number", "title"]);
    expect(roles("S.No.", "Book No.", "Copy No.", "Acc. No.", "Name", "Book Title")).toEqual(["skip", "skip", "skip", "number", "skip", "title"]);
    expect(roles("Accession No.", "Barcode", "Title")).toEqual(["number", "skip", "title"]);
    // With no accession column, the book's own number is all there is.
    expect(roles("Book No.", "Barcode", "Name")).toEqual(["number", "skip", "title"]);
    const headings = ["Book ID", "Accession No.", "Title"];
    expect(readRows([headings, ["1", "1041", "Atlas"], ["2", "1042", "Atlas"]], 0, readColumns(headings, null)).copies.map((c) => c.accession_no)).toEqual(["1041", "1042"]);
  });

  it("an empty heading is no column, and a choice made for another sheet is not used", () => {
    expect(readColumns(["Acc No", " ", "Title"], ["skip", "skip", "skip"]).map((c) => [c.index, c.role])).toEqual([
      [0, "number"],
      [2, "title"],
    ]);
  });

  it("says so when no column holds the numbers or the titles, or two hold the same", () => {
    const words = (...roles: Role[]) => {
      const problem = columnProblem(roles.map((role, index) => ({ index, heading: `Column ${index}`, role })));
      return problem && columnWords(problem);
    };
    expect(words("title", "author")).toBe("Choose the column that holds each copy's accession number.");
    expect(words("number", "author")).toBe("Choose the column that holds the titles.");
    expect(words("number", "title", "title")).toBe("Two columns are both read as Title. Choose Not used for one of them.");
    expect(words("number", "title", "skip", "skip")).toBeNull();
  });
});

describe("the rows of a library's sheet", () => {
  it("one row is one copy, with its words in one line and an empty cell as nothing", () => {
    expect(read(row("1", " 1041 ", "The Blue\n Umbrella", "Ruskin Bond", "", "", "Fiction", "B2", "150", ""))).toEqual({
      copies: [{ accession_no: "1041", title: "The Blue Umbrella", author: "Ruskin Bond", publisher: null, isbn: null, subject: "Fiction", shelf: "B2", mrp: null, reference: false }],
      copyRows: [2],
      problems: [],
    });
  });

  it("an MRP column is read as sheets write it, and a Price column is not taken for it", () => {
    const priced = (heading: string, ...cells: string[]) => readRows([["Acc No", "Title", heading], ...cells.map((c, i) => [String(i + 1), "Atlas", c])], 0, readColumns(["Acc No", "Title", heading], null));
    const { copies, problems } = priced("M.R.P. (₹)", "199", "₹1,250.50", "Rs. 95/-", "", "-", "0", "100000");
    expect(copies.map((c) => c.mrp)).toEqual([199, 1250.5, 95, null, null, null, 100_000]);
    expect(problems).toEqual([]);
    for (const heading of ["MRP", "MRP (Rs.)", "MRP Rs", "Printed price"]) expect(priced(heading, "199").copies[0]!.mrp, heading).toBe(199);
    for (const heading of ["Price", "Cost", "Bill amount"]) expect(priced(heading, "150").copies[0]!.mrp, heading).toBeNull();
    const wrong = priced("MRP", "£5.99", "100001");
    expect(wrong.copies).toEqual([]);
    expect(wrong.problems.map(rowWords)).toEqual([
      '"£5.99" under MRP is not an amount in rupees up to ₹1,00,000. Leave the cell empty when the book has none.',
      '"100001" under MRP is not an amount in rupees up to ₹1,00,000. Leave the cell empty when the book has none.',
    ]);
  });

  it("Yes, yes or Reference under Reference is a copy never given out; No, a dash or nothing is one that is", () => {
    const marks = ["Yes", "yes", "Reference", "No", "-", ""];
    const { copies } = read(...marks.map((m, i) => row("", String(i + 1), "Atlas", "", "", "", "", "", "", m)));
    expect(copies.map((c) => c.reference)).toEqual([true, true, true, false, false, false]);
  });

  it("a row with none of the used columns filled is passed over, and the rows after it keep their numbers", () => {
    const { copies, problems } = read(row("1", "1041", "The Blue Umbrella"), row("2"), [], row("3", "", "Malgudi Days"));
    expect(copies).toHaveLength(1);
    expect(problems.map((p) => [p.row, rowWords(p)])).toEqual([[5, "This copy has no accession number."]]);
  });

  it("each thing wrong with a row is said, by its number in the sheet", () => {
    const { copies, problems } = read(
      row("", "A-7", "Malgudi Days"),
      row("", "a-7", "Swami and Friends"),
      row("", "8", ""),
      row("", "9".repeat(31), "Atlas"),
      row("", "10", "Atlas", "", "", "", "", "", "", "perhaps"),
    );
    expect(copies.map((c) => c.accession_no)).toEqual(["A-7"]);
    expect(problems.map((p) => [p.row, rowWords(p)])).toEqual([
      [3, "a-7 is also the accession number of row 2."],
      [4, "This copy has no title."],
      [5, "Accession number is longer than 30 letters."],
      [6, '"perhaps" under Reference is not Yes or No.'],
    ]);
  });

  it("the headings printed again at the top of the next page are no book", () => {
    const { copies, problems } = read(row("1", "1041", "The Blue Umbrella"), HEADINGS.map((h) => h.toUpperCase()), row("2", "1042", "Malgudi Days"));
    expect([copies.map((c) => c.accession_no), problems]).toEqual([["1041", "1042"], []]);
  });

  it("a number Excel cut short as 9.78813E+12 is a row to fix, never kept as an ISBN or an accession number", () => {
    const { copies, problems } = read(row("", "1041", "Atlas", "", "", "9.78813E+12"), row("", "1.00001E+11", "Atlas"), row("", "E-12", "Atlas", "", "", "978-81-291-3572-8"));
    expect(copies.map((c) => c.accession_no)).toEqual(["E-12"]);
    expect(problems.map((p) => [p.row, rowWords(p)])).toEqual([
      [2, "ISBN shows as 9.78813E+12, which is not the whole number. Upload the Excel file itself (.xlsx), or format the column as Text and save it again."],
      [3, "Accession number shows as 1.00001E+11, which is not the whole number. Upload the Excel file itself (.xlsx), or format the column as Text and save it again."],
    ]);
  });

  it("a Hindi title Excel turned into question marks is a row to fix, never kept; a title that asks a question is one", () => {
    const { copies, problems } = read(row("", "1", "?????"), row("", "2", "Godaan", "?????????"), row("", "3", "Atlas - ???? 2"), row("", "4", "Where's Spot?"), row("", "5", "What??"), row("", "6", "Really?!"), row("", "7", "गोदान??"));
    expect(copies.map((c) => c.accession_no)).toEqual(["4", "5", "6", "7"]);
    expect(problems.map((p) => p.row)).toEqual([2, 3, 4]);
    expect(rowWords(problems[0]!)).toBe('Title shows as ?????: its letters were lost when the sheet was saved. Upload the Excel file itself (.xlsx), or save it again as "CSV UTF-8".');
  });

  it("a dash is an empty cell in every column, never an author or an ISBN", () => {
    const { copies, problems } = read(row("1", "1050", "Atlas", "-", "–", "-", "--", "—", "", "-"), row("2", "-", "Atlas"), row("3", "1052", "-"));
    expect(copies).toEqual([{ accession_no: "1050", title: "Atlas", author: null, publisher: null, isbn: null, subject: null, shelf: null, mrp: null, reference: false }]);
    expect(problems.map((p) => [p.row, rowWords(p)])).toEqual([
      [3, "This copy has no accession number."],
      [4, "This copy has no title."],
    ]);
  });

  it("an Excel error or a letter already lost is a row to fix, never kept as a book's words", () => {
    const { copies, problems } = read(row("", "1", "Atlas", "#N/A"), row("", "2", "Atlas", "", "#REF!"), row("", "########", "Atlas"), row("", "4", "गो\ufffdान"), row("", "5", "#Girlboss"), row("", "6", "Atlas", "", "", "", "", "#4"));
    expect(copies.map((c) => c.accession_no)).toEqual(["5", "6"]);
    expect(problems.map((p) => [p.row, rowWords(p)])).toEqual([
      [2, "Author shows as #N/A, which Excel writes when it has nothing right to show. Type the right words in that cell."],
      [3, "Publisher shows as #REF!, which Excel writes when it has nothing right to show. Type the right words in that cell."],
      [4, "Accession number shows as ########, which Excel writes when it has nothing right to show. Type the right words in that cell."],
      [5, 'Title shows as गो\ufffdान: its letters were lost when the sheet was saved. Upload the Excel file itself (.xlsx), or save it again as "CSV UTF-8".'],
    ]);
  });

  it("a title of 200 letters is kept whole and one of 201 is refused, as the database has it", () => {
    expect(read(row("", "1", "क".repeat(200))).problems).toEqual([]);
    expect(read(row("", "1", "क".repeat(201))).problems.map(rowWords)).toEqual(["Title is longer than 200 letters."]);
  });
});
