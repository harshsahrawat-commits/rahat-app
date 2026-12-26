/**
 * The words of the Books page (docs/library.md, part 5), and which of them
 * each refusal of a save becomes.
 */

import { foundCharge, libraryError, libraryErrorOf, type FoundCharge, type LibraryError } from "./words";

const s = (n: number) => (n === 1 ? "" : "s");

const BOOK_ERRORS = {
  title: "Give the book a title of up to 200 letters. Nothing was saved.",
  too_long: "One of the boxes holds more than Rahat keeps: 200 letters for the author and publisher, 60 for the subject, 40 for the shelf, 20 for the ISBN. Nothing was saved.",
  numbers: "Give each copy its own number of up to 30 letters, with a comma between two copies. Nothing was saved.",
  number_twice: "The same number is typed twice. Nothing was saved.",
  number_taken: "Another copy already has that number. Nothing was saved.",
  mrp: "The MRP is the price printed on the book, in rupees, above 0 and at most ₹1,00,000. Leave it empty when you do not know it. Nothing was saved.",
  same_book: "The library already has a book with this title, author and ISBN. Nothing was saved.",
} as const;

export type BookError = keyof typeof BOOK_ERRORS | LibraryError;

/** A refused save as one of the errors above. */
export function bookErrorOf(error: { code?: string; hint?: string | null; message?: string }): BookError {
  if (error.code === "23505") return error.message?.includes("library_books_same_uq") ? "same_book" : "number_taken";
  if (error.hint === "library_accession_twice") return "number_twice";
  return libraryErrorOf(error);
}

/** The words for ?error=, or null when the address carries none Rahat wrote. */
export function bookError(asked: string | undefined): string | null {
  return asked && Object.hasOwn(BOOK_ERRORS, asked) ? BOOK_ERRORS[asked as keyof typeof BOOK_ERRORS] : libraryError(asked);
}

/** A copy as its buttons and boxes are named aloud. */
const copyWords = (no: string | null) => (no === null ? "copy with no number" : `copy ${no}`);

/** The boxes of a book, of Add copies, and of Add book, which has both, by the name each has in its form. */
export const BOOK_BOXES = ["title", "author", "publisher", "isbn", "subject", "shelf", "mrp"] as const;
/** The highest MRP a book may have, in rupees, as library_books' own check has it (20261227150000). */
export const MRP_MOST = 100_000;
export const COPY_BOXES = ["numbers", "reference"] as const;
export const NEW_BOOK_BOXES = [...BOOK_BOXES, ...COPY_BOXES] as const;

export const BOOKS_WORDS = {
  title: "Books",
  find: "Search",
  findHint: "Words of the title or the author, or a copy's number.",
  findButton: "Search",
  total: (n: number) => `${n.toLocaleString("en-IN")} title${s(n)}`,
  none: "The library has no books in Rahat yet.",
  notFound: (asked: string) => `No title, author or number matches ${asked}.`,
  more: (shown: number) => `The first ${shown} are shown. Type more of the title.`,
  copies: (n: number) => `${n} ${n === 1 ? "copy" : "copies"}`,
  next: "Next",
  previous: "Previous",

  add: "Add book",
  boxes: { title: "Title", author: "Author", publisher: "Publisher", isbn: "ISBN", subject: "Subject", shelf: "Shelf", mrp: "MRP" },
  mrpHint: "In rupees, as printed. A child who loses the book pays it.",
  numbers: "Numbers",
  numbersHint: "The accession number written in each copy, with a comma or a new line between two copies.",
  reference: "Reference",
  referenceHint: "Reference copies stay in the library and are never given out.",
  addButton: "Add",
  save: "Save",

  copiesTitle: "Copies",
  number: "Number",
  numberOf: (no: string | null) => `Number of ${copyWords(no)}`,
  referenceOf: (no: string | null) => `Reference, ${copyWords(no)}`,
  standing: { shelf: "On the shelf", lost: "Lost", withdrawn: "Withdrawn", out: "Out" },
  state: "State",
  actions: "Change",
  withdraw: "Withdraw",
  restore: "Restore",
  lost: "Lost",
  found: "Found",
  actionOf: (action: string, no: string | null) => `${action}, ${copyWords(no)}`,
  saveOf: (no: string | null) => `Save ${copyWords(no)}`,
  copiesNote: "Withdraw a copy that is torn or given away. It is never given out, and Restore puts it back.",
  addCopies: "Add copies",
  listTooLong: "The list of numbers was too long to bring back. Paste it again.",

  done: {
    book: "The book is saved.",
    copy: "The copy is saved.",
    found: (charge: FoundCharge | null) => `The copy is back on the shelf.${foundCharge(charge)}`,
    added: (copies: number, already: number) =>
      [`${copies} ${copies === 1 ? "copy" : "copies"} added.`, already > 0 ? `${already} number${s(already)} ${already === 1 ? "was" : "were"} in the library already, or ${already === 1 ? "is" : "are"} now on a book given before it had one.` : null]
        .filter(Boolean)
        .join(" "),
  },
} as const;

/** What the last save did, from the address it answered with; null for anything else. */
export function booksDone(asked: { saved?: string; added?: string; already?: string }, charge: FoundCharge | null = null): string | null {
  const count = (v: string | undefined) => (v && /^\d{1,5}$/.test(v) ? Number(v) : null);
  const added = count(asked.added);
  if (added !== null) return BOOKS_WORDS.done.added(added, count(asked.already) ?? 0);
  if (asked.saved === "book") return BOOKS_WORDS.done.book;
  if (asked.saved === "found") return BOOKS_WORDS.done.found(charge);
  return asked.saved === "copy" ? BOOKS_WORDS.done.copy : null;
}
