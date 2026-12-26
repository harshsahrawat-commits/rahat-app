/** The words of "Upload sheet" on Books (docs/library.md, part 8), in one place so a test can read every one. */

import type { ColumnProblem, Role, RowProblem } from "./sheet";

const n = (count: number, one: string, many: string) => `${count.toLocaleString("en-IN")} ${count === 1 ? one : many}`;

const roles = {
  skip: "Not used",
  number: "Accession number",
  title: "Title",
  author: "Author",
  publisher: "Publisher",
  isbn: "ISBN",
  subject: "Subject",
  shelf: "Shelf",
  mrp: "MRP",
  reference: "Reference",
} satisfies Record<Role, string>;

export const SHEET_WORDS = {
  title: "Upload sheet",
  intro:
    "Upload the sheet the library already keeps, as Excel (.xlsx) or CSV: one row for each copy, with its accession number and its title. An MRP column gives each book's printed price, which a child who loses it pays. A Reference column says Yes for a copy that is never given out. Rahat shows what it read and saves nothing until you press Save.",
  file: "Sheet",
  check: "Check",
  checking: "Reading…",
  save: "Save",
  saving: "Saving…",
  columnsTitle: "How Rahat read the columns",
  columnsHint: "Change any column Rahat read wrongly; the sheet is checked again.",
  holds: "Holds",
  roles,
  ready: (copies: number) => `${n(copies, "copy", "copies")} to add.`,
  already: (copies: number) => `${n(copies, "number is", "numbers are")} already in the library and ${copies === 1 ? "stays as it is" : "stay as they are"}.`,
  /** Titles the library has with no MRP, which take the sheet's. */
  priced: (titles: number) => `${n(titles, "title", "titles")} in the library with no MRP ${titles === 1 ? "takes" : "take"} the sheet's.`,
  /** Copies given before anyone typed their number, whose title a new line of the sheet has. */
  unnumbered: (copies: number) =>
    `${n(copies, "copy", "copies")} given before ${copies === 1 ? "it" : "they"} had a number ${copies === 1 ? "has a title" : "have titles"} in this sheet: where Rahat can tell it is the same copy, Save puts the sheet's number on it, and its MRP on a title that has none, instead of adding another.`,
  tabs: (read: string, others: number) =>
    `Only the first tab, ${read}, is read. ${n(others, "other tab is", "other tabs are")} not: save ${others === 1 ? "it as a file of its own and upload that too" : "each as a file of its own and upload those too"}.`,
  /** Rows whose number the library has on another title: nothing to fix before Save, but the book in them is not added. */
  othersTitle: (rows: number) => `${n(rows, "row has", "rows have")} the number of another title`,
  othersHint: "These books are not added. If a number is wrong in the sheet, correct it and upload the sheet again; if it is wrong in the library, correct it there.",
  other: (number: string, title: string, has: string) => `${number} is ${has} in the library, so ${title} is not added under it.`,
  problemsTitle: (rows: number) => `${n(rows, "row", "rows")} to fix first`,
  problemsHint: "Fix these in the sheet and upload it again. Nothing is saved while any is left.",
  moreProblems: (rows: number) => `and ${n(rows, "more row", "more rows")}`,
  row: (row: number) => `Row ${row}`,
  /** `numbered`: how many numbers went to a copy given before it had one. */
  saved: (books: number, copies: number, already: number, numbered: number, priced: number) =>
    [
      copies > 0 ? `${n(copies, "copy", "copies")} added, ${n(books, "new title", "new titles")}.` : null,
      numbered > 0 ? `${n(numbered, "number is", "numbers are")} now on a book given before it had one.` : null,
      priced > 0 ? `${n(priced, "title", "titles")} already in the library ${priced === 1 ? "has" : "have"} an MRP now.` : null,
      already > 0 ? `${n(already, "number was", "numbers were")} in the library already.` : null,
    ]
      .filter(Boolean)
      .join(" "),

  errors: {
    signIn: "You're signed out. Sign in and try again.",
    notYours: "Only someone who keeps the library can do that.",
    couldnt: "That didn't work. Try again.",
    noFile: "Choose the sheet first.",
    tooBig: "That file is larger than 2 MB. Upload it in parts.",
    notASheet: "Upload an Excel file (.xlsx) or a CSV file.",
    unreadable: "Rahat could not open that file. Save it again as .xlsx or CSV and upload that.",
    noHeadings: "Rahat could not find the headings row: a row near the top with a heading for the accession numbers and one for the titles.",
    tooMany: "The sheet has more than 10,000 copies. Upload it in parts.",
    cut: "The sheet is longer than Rahat reads at once, 10,000 rows, or has a gap of more than 1,000 empty rows in it. Upload it in parts.",
    nothing: "The sheet has no copy under its headings.",
    nothingNew: "Nothing was added: every number is in the library already, and no title takes a new MRP.",
    fixFirst: (rows: number) => `Fix the ${n(rows, "row", "rows")} above first; nothing was saved.`,
    changed: "The sheet changed since it was checked. Choose it again.",
  },
} as const;

export function columnWords(problem: ColumnProblem): string {
  return problem.kind === "two"
    ? `Two columns are both read as ${roles[problem.role]}. Choose Not used for one of them.`
    : problem.role === "number"
      ? "Choose the column that holds each copy's accession number."
      : "Choose the column that holds the titles.";
}

export function rowWords(problem: RowProblem): string {
  if (problem.kind === "missing") return problem.role === "number" ? "This copy has no accession number." : "This copy has no title.";
  if (problem.kind === "long") return `${roles[problem.role]} is longer than ${problem.most} letters.`;
  if (problem.kind === "twice") return `${problem.number} is also the accession number of row ${problem.other}.`;
  if (problem.kind === "short") return `${roles[problem.role]} shows as ${problem.words}, which is not the whole number. Upload the Excel file itself (.xlsx), or format the column as Text and save it again.`;
  if (problem.kind === "lost") return `${roles[problem.role]} shows as ${problem.words}: its letters were lost when the sheet was saved. Upload the Excel file itself (.xlsx), or save it again as "CSV UTF-8".`;
  if (problem.kind === "excel") return `${roles[problem.role]} shows as ${problem.words}, which Excel writes when it has nothing right to show. Type the right words in that cell.`;
  if (problem.kind === "mrp") return `"${problem.words}" under MRP is not an amount in rupees up to ₹1,00,000. Leave the cell empty when the book has none.`;
  return `"${problem.words}" under Reference is not Yes or No.`;
}
