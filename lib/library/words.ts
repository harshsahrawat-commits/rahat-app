/**
 * The words of the Library pages (docs/library.md), and which of them each
 * refusal of the database becomes. The hints are the ones the functions of
 * 20261223210000 raise.
 */

import { formatDate } from "@/lib/dates";

/** Every way a save on the Library page can be refused, as it stands in the address (?error=). */
export const LIBRARY_ERRORS = {
  sign_in: "You're signed out. Sign in and try again.",
  try_again: "That wasn't saved. Try again.",
  not_yours: "Only someone who keeps the library can do that.",
  no_rules: "The library has no number of days for this person yet. Choose the return date.",
  due: "Choose a return date from the day the book is given, at most a year from now.",
  words: "Type the book's title, at most 200 letters.",
  number_taken: "Another book has this number. Check the number and the title.",
  number_unknown: "No book in the library has this number yet. Type its title to add it.",
  which: "The library has this title already. Say which copy it is.",
  returned_day: "Choose a day from the day the book was given up to today.",
  nothing_typed: "Type the book's number or its title.",
  limit: "This person already has as many books as the library allows.",
  reference: "This is a reference copy: it stays in the library.",
  copy_out: "This copy is already with someone. Return it first.",
  copy_gone: "This copy is marked lost or withdrawn, so it can't be given.",
  borrower_away: "This person isn't at the school on that day.",
  day: "Choose today or a day in the past year, after this copy last came back.",
  renewals: "This book has been renewed as often as the library allows.",
  renew_early: "This would not move the day the book is due, so it was not renewed. Choose a later day.",
  ended: "This book has already come back.",
} as const;

export type LibraryError = keyof typeof LIBRARY_ERRORS;

/** The hint of a refused save, as one of the errors above; anything unknown is try_again. */
const BY_HINT: Readonly<Record<string, LibraryError>> = {
  library_not_yours: "not_yours",
  library_no_rules: "no_rules",
  library_limit: "limit",
  library_reference: "reference",
  library_copy_out: "copy_out",
  library_copy_gone: "copy_gone",
  library_borrower_away: "borrower_away",
  library_day: "day",
  library_renewals: "renewals",
  library_renew_early: "renew_early",
  library_ended: "ended",
  library_due: "due",
  library_words: "words",
  library_number_taken: "number_taken",
};

export function libraryErrorOf(error: { code?: string; hint?: string | null }): LibraryError {
  if (error.hint && Object.hasOwn(BY_HINT, error.hint)) return BY_HINT[error.hint]!;
  return error.code === "42501" ? "not_yours" : "try_again";
}

/** The words for ?error=, or null when the address carries none Rahat wrote. */
export function libraryError(asked: string | undefined): string | null {
  return asked && Object.hasOwn(LIBRARY_ERRORS, asked) ? LIBRARY_ERRORS[asked as LibraryError] : null;
}

const s = (n: number) => (n === 1 ? "" : "s");

export const LIBRARY_WORDS = {
  title: "Library",
  back: "Home",

  find: "Find",
  findHint: "A child's name or admission number, a member of staff, or a book's number or title.",
  findButton: "Find",
  notFound: (asked: string) => `Nobody at the school and no book in the library matches ${asked}.`,
  people: "People",
  copies: "Books",
  more: (shown: number) => `The first ${shown} are shown. Type more of the title, or the copy's own number.`,
  morePeople: "Only the first children are shown. Type more of the name.",
  staff: "Staff",

  number: "Number",
  noNumber: "No number yet",
  shelf: (shelf: string) => `Shelf ${shelf}`,
  standing: { shelf: "On the shelf", lost: "Lost", withdrawn: "Withdrawn", reference: "Reference, stays in the library" },
  onShelfHint: "To give it, find the person first.",
  with: "With",
  given: "Given",
  due: "Due",
  late: (days: number) => `${days} day${s(days)} late`,
  renewed: (times: number) => `Renewed ${times === 1 ? "once" : times === 2 ? "twice" : `${times} times`}`,
  leaves: (day: string) => `Last day ${formatDate(day)}`,

  has: (n: number, limit: number | null) => (n === 0 ? "No book out" : `${n} book${s(n)} out`) + (limit === null ? "" : `, of ${limit} allowed`),
lateBooks: (now: number, before: number) =>
    now + before === 0
      ? "No book was ever late"
      : [now > 0 ? `${now} book${s(now)} late now` : null, before > 0 ? `${before} book${s(before)} ${before === 1 ? "was" : "were"} late before` : null].filter(Boolean).join(", "),
  booksOf: (name: string) => `Books ${name} has`,
  unlisted: "No longer on the school's lists",
  notHere: "Not at the school today, so no book can be given.",
  full: "This person has as many books as the library allows. One has to come back first.",
  noneAllowed: "The library's rules give this person no books.",

  return: "Return",
  renew: "Renew",
  other: "More",
  returnedOn: "Returned on",
  returnedOnHint: "For a book that came back earlier than today.",
  lost: "Lost",
  lostNote: "The loan ends, and this copy can't be given again until it is found.",
  markLost: "Mark lost",
  lostOf: (title: string) => `Mark ${title} lost`,
  otherFor: (title: string) => `More for ${title}`,
  found: "Found",

  giveTitle: "Give a book",
  numberHint: "Typed or scanned. Leave it empty when the book has none.",
  bookTitle: "Title",
  bookTitleHint: "Needed when the number is new to the library.",
  author: "Author",
  dueOn: "Return date",
  dueHint: (days: number | null) => (days === null ? "The library has no number of days yet, so choose the day." : `The library's own ${days} day${s(days)}, or another day.`),
  on: "Given on",
  give: "Give",
  which: "The library has this title. Which copy is it?",
  whichMore: (shown: number) => `Only ${shown} copies are shown. If yours is not here, type its number above.`,
  newCopy: "New copy",
  newCopyNote: "None of these: another copy of it",
  giveCopy: (number: string | null, title: string) => (number ? `Give copy ${number} of ${title}` : `Give the copy of ${title} that has no number`),
  returnFrom: (title: string, name: string) => `Return ${title} from ${name}`,
  renewFor: (title: string, name: string) => `Renew ${title} for ${name}`,

  out: "Books out",
  showLate: (n: number) => `Late (${n})`,
  showAll: (n: number) => `All (${n})`,
  noneLate: "No book is late.",
  noneOut: "No book is out.",
  book: "Book",
  actions: "Return",

  done: {
    given: (title: string, name: string, day: string) => `${title} is given to ${name}, until ${formatDate(day)}.`,
    renewed: (title: string, day: string) => `${title} is now due on ${formatDate(day)}.`,
    returned: (title: string, daysLate: number) => (daysLate > 0 ? `${title} is back. It was ${daysLate} day${s(daysLate)} late.` : `${title} is back.`),
    lost: (title: string) => `${title} is marked lost.`,
    found: (title: string) => `${title} is back on the shelf.`,
  },
} as const;

/** What a save did, as it stands in the address (?done=); the book and the day are read again, never taken from the address. */
export const LIBRARY_DONE = ["given", "renewed", "returned", "lost", "found"] as const;
export type LibraryDone = (typeof LIBRARY_DONE)[number];
export const libraryDone = (asked: string): LibraryDone | null => LIBRARY_DONE.find((d) => d === asked) ?? null;
