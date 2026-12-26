/**
 * The words of the Library pages (docs/library.md), and which of them each
 * refusal of the database becomes. The hints are the ones the functions of
 * 20261223210000, 20261224220000, 20261227070000 and 20261227150000 raise.
 */

import { formatDate } from "@/lib/dates";
import { formatRupees } from "@/lib/pay/payslip";
import type { LateFee } from "./late-fee";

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
  late_fee: "This child has a book out and a late fee to pay, so the book was not given. Allow gives it anyway.",
  reference: "This is a reference copy: it stays in the library.",
  copy_out: "This copy is already with someone. Return it first.",
  copy_gone: "This copy is marked lost or withdrawn, so it can't be given.",
  borrower_away: "This person isn't at the school on that day.",
  day: "Choose today or a day in the past year, after this copy last came back.",
  renewals: "This book has been renewed as often as the library allows.",
  renew_early: "This would not move the day the book is due, so it was not renewed. Choose a later day.",
  ended: "This book has already come back.",
  mrp: "Type the MRP printed on the book, in rupees and at most ₹1,00,000, or 0 to charge nothing. The book is not marked lost.",
  reason: "Type why it is waived, at most 200 letters.",
  fee_settled: "This is already paid, in part or in full, or waived, or the family says it has paid.",
  fee_in_fees: "This school takes the library's money with the school fees, so it is paid there.",
} as const;

export type LibraryError = keyof typeof LIBRARY_ERRORS;

/** The hint of a refused save, as one of the errors above; anything unknown is try_again. */
const BY_HINT: Readonly<Record<string, LibraryError>> = {
  library_not_yours: "not_yours",
  library_no_rules: "no_rules",
  library_limit: "limit",
  library_late_fee: "late_fee",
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
  library_mrp: "mrp",
  library_reason: "reason",
  library_fee_settled: "fee_settled",
  library_fee_in_fees: "fee_in_fees",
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
/** What the family is told of a late fee when the book ends its loan; nothing when there is none. */
const feeOf = (fee: number | null) => (fee ? ` The late fee is ${formatRupees(fee)}.` : "");

/** What a family owes the library for: a book brought back late, or one the child lost. */
export type ChargeKind = "late" | "lost";
/** What becomes of a lost book's MRP when the book is found: taken away, or paid, at least in part, and so the school's to settle. */
export type FoundCharge = { amount: number; settled: "gone" | "paid" };

/** What the librarian is told of the MRP when a lost book is found; nothing where none was charged. */
export const foundCharge = (charge: FoundCharge | null) =>
  charge === null
    ? ""
    : charge.settled === "gone"
      ? ` The family no longer pays its MRP, ${formatRupees(charge.amount)}.`
      : " The family has paid for it, in part or in full, or says so: the school settles that with them, and asks for no more.";

/** A school's own late fee in words: "₹10 a day, at most ₹100". */
export const lateFeeWords = (fee: LateFee) =>
  fee.charged === "book"
    ? `${formatRupees(fee.amount)} for the book`
    : `${formatRupees(fee.amount)} a day${fee.most === null ? "" : `, at most ${formatRupees(fee.most)}`}`;

export const LIBRARY_WORDS = {
  title: "Library",
  back: "Home",
  books: "Books",
  rules: "Loan rules",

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
  childBooks: "Library books",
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
  mrp: "MRP",
  mrpHint: "In rupees, as printed on the book. The family pays it, and any late fee. Type 0 to charge nothing.",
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
  needsWord: "This child has a book out and a late fee to pay, so another book needs your word: after Give, press Allow.",
  allow: "Allow",
  allowFor: (book: string, name: string) => `Allow ${book} for ${name}`,
  allowNote: (book: string) => `Give ${book} in spite of the late fee. Your name is kept with it.`,
  allowedBy: (name: string) => `Allowed by ${name}`,
  which: "The library has this title. Which copy is it?",
  whichMore: (shown: number) => `Only ${shown} copies are shown. If yours is not here, type its number above.`,
  newCopy: "New copy",
  newCopyNote: "None of these: another copy of it",
  giveCopy: (number: string | null, title: string) => (number ? `Give copy ${number} of ${title}` : `Give the copy of ${title} that has no number`),
  returnFrom: (title: string, name: string) => `Return ${title} from ${name}`,
  renewFor: (title: string, name: string) => `Renew ${title} for ${name}`,

  lateFees: "Late fees",
  // The heading when a lost book is among them.
  toPay: "To pay",
  owes: (amount: number, onlyLate: boolean) => `Owes ${formatRupees(amount)}${onlyLate ? " in late fees" : ""}`,
  lostOn: (day: string) => `Lost on ${formatDate(day)}, to be paid at its MRP`,
  soFar: (amount: number) => `Late fee so far ${formatRupees(amount)}`,
  // The days that count, which can be fewer than the days late: days before the book was typed into Rahat are free.
  // Never "charged for": a school may charge once for the book, or stop at its most.
  feeDays: (days: number, until: string) => `${days} day${s(days)} counted, until ${formatDate(until)}`,
  feeOwed: (owed: number, amount: number) => (owed < amount ? `${formatRupees(owed)} left of ${formatRupees(amount)}` : formatRupees(amount)),
  feeInFees: "To be paid with the school fees",
  feeWaiting: "The family says it is paid. Accounts will confirm it.",
  feeIfLate: (fee: LateFee) => `If it comes back late, the family pays ${lateFeeWords(fee)}.`,
  waive: "Waive",
  waiveFor: (title: string, kind: ChargeKind) => (kind === "lost" ? `Waive the MRP of ${title}` : `Waive the late fee for ${title}`),
  reason: "Reason",
  reasonHint: "Such as: he was in hospital. It stays on record.",
  paid: "Paid",
  paidFor: (title: string, kind: ChargeKind) => (kind === "lost" ? `The MRP of ${title} is paid` : `The late fee for ${title} is paid`),
  paidNote: (amount: number) => `The library has taken ${formatRupees(amount)}. This can't be changed afterwards.`,
  markPaid: "Mark paid",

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
    returned: (title: string, daysLate: number, fee: number | null) => (daysLate > 0 ? `${title} is back. It was ${daysLate} day${s(daysLate)} late.` : `${title} is back.`) + feeOf(fee),
    lost: (title: string, fee: number | null, mrp: number | null) => `${title} is marked lost.${mrp ? ` The family pays its MRP, ${formatRupees(mrp)}.` : ""}${feeOf(fee)}`,
    waived: (title: string, kind: ChargeKind) => (kind === "lost" ? `The MRP of ${title} is waived.` : `The late fee for ${title} is waived.`),
    paid: (title: string, kind: ChargeKind) => (kind === "lost" ? `The MRP of ${title} is paid.` : `The late fee for ${title} is paid.`),
    found: (title: string, charge: FoundCharge | null) => `${title} is back on the shelf.${foundCharge(charge)}`,
  },
} as const;

/** What a save did, as it stands in the address (?done=); the book and the day are read again, never taken from the address. */
export const LIBRARY_DONE = ["given", "renewed", "returned", "lost", "found", "waived", "paid"] as const;
export type LibraryDone = (typeof LIBRARY_DONE)[number];
export const libraryDone = (asked: string): LibraryDone | null => LIBRARY_DONE.find((d) => d === asked) ?? null;

/** The words of the Loan rules page. */
export const RULES_WORDS = {
  title: "Loan rules",
  intro: "A Class left empty follows the row for every Class. Where nothing is typed there is no limit, and the return date is chosen by hand. Books already out keep the day they are due.",
  who: "For",
  staff: "Staff",
  children: "Children",
  everyClass: "every Class",
  boxes: { days: "Days", books: "Books", renewals: "Renewals" },
  boxNotes: { days: "a book may be kept", books: "at once", renewals: "of one book" },
  boxOf: (box: string, who: string) => `${box}, ${who}`,
  lateFee: "Late fee",
  lateFeeIntro: "What a family pays when a child's book comes back late. Staff pay none. Books already out keep the late fee they were given on.",
  charged: "Charged",
  charges: { none: "None", day: "Each day", book: "Each book" },
  amount: "Amount",
  amountHint: { day: "In rupees, for each day late.", book: "In rupees, for each late book." },
  most: "At most",
  mostHint: "In rupees, for one book. Leave empty for no limit.",
  save: "Save",
  saved: "The loan rules are saved.",
} as const;

const RULE_ERRORS = {
  rules_part: () => "Some of this is saved, but not all of it. Check what the page shows now, put it right and press Save again.",
  fee_charged: () => "Choose how the late fee is charged. Nothing was saved.",
  fee_amount: () => "The late fee is an amount in rupees, above 0 and at most ₹10,000. Nothing was saved.",
  fee_most: () => "The most for one book is at least the amount for a day, and at most ₹1,00,000. Nothing was saved.",
  rule_half: (who: string) => `${who}: fill in all three numbers, or none. Nothing was saved.`,
  rule_days: (who: string) => `${who}: days are a whole number from 1 to 365. Nothing was saved.`,
  rule_books: (who: string) => `${who}: books are a whole number from 0 to 50. Nothing was saved.`,
  rule_renewals: (who: string) => `${who}: renewals are a whole number from 0 to 20. Nothing was saved.`,
} as const;

/** The words for a mistake in one row of the loan rules, or null for anything else. */
export function ruleError(asked: string | undefined, who: string | undefined): string | null {
  if (asked === "rules_part" || asked === "fee_charged" || asked === "fee_amount" || asked === "fee_most") return RULE_ERRORS[asked]();
  return asked && who && Object.hasOwn(RULE_ERRORS, asked) ? RULE_ERRORS[asked as keyof typeof RULE_ERRORS](who) : null;
}
