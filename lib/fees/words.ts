/**
 * The words of the Fee plan page (docs/fees.md, part 2), kept in one place so
 * a test can read every one of them: vitest here cannot render a component.
 * Buttons and labels are one or two words (CLAUDE.md).
 */

import type { TaxYearWords } from "./tax";
import type { TaxRefusal } from "./tax-certificate";

export const FEE_PLAN_WORDS = {
  title: "Fee plan",
  intro: (session: string) =>
    `The school's own fees for ${session}, head by head. Rahat charges only what is typed here, and works out what each child owes from it.`,
  back: "Fees",
  noSession: "This school has no current session yet. The admin sets one in School set-up first.",

  // No plan yet for the session.
  startTitle: "Start the plan",
  startHint: "First choose how two concessions for one child count. You can change it later.",
  combine: "Concessions",
  combineLarger: "Larger counts",
  combineLargerHint: "A child with a 10% and a 50% concession pays 50% less.",
  combineAdd: "Add up",
  combineAddHint: "A child with a 10% and a 50% concession pays 60% less, never more than 100%.",
  start: "Start plan",
  combineNow: (larger: boolean) => (larger ? "Two concessions for one child: the larger counts." : "Two concessions for one child: they add up, never past 100%."),
  change: "Change",

  // Heads.
  headsTitle: "Fee heads",
  noHeads: "No fee heads yet. Add the first one below, such as tuition.",
  headName: "Head",
  headNameHint: "As it reads on the school's receipt, such as Tuition or Transport.",
  chargedBy: "Charged by",
  byClass: "Class",
  byClassHint: "Every child pays their Class's amount.",
  byChoice: "Choice",
  byChoiceHint: "Only children on one of its choices pay, such as a bus band.",
  months: "Months",
  monthsHint: "The months it is charged.",
  dueDay: "Due day",
  dueDayHint: "Day of the month, 1 to 28.",
  dueOn: (day: number) => `Due on day ${day}`,
  addHead: "Add head",
  remove: "Remove",
  // A head or a concession goes with every child's choice or concession of
  // it, for good, so its button says so (CLAUDE.md, buttons and labels).
  deleteForever: "Delete forever",
  removeHint: "Deletes the head, its amounts and every child's choice of it.",
  removeConcessionHint: "Deletes the concession and takes it off every child given it.",
  // What the box before a delete names (components/app/ConfirmDelete.tsx).
  headWhat: (name: string) => `the fee head ${name}`,
  concessionWhat: (name: string) => `the concession ${name}`,
  choiceWhat: (choice: string, head: string) => `the choice ${choice} of ${head}`,

  // Amounts.
  amountsTitle: "Amounts a month",
  classHeadHint: "An amount for each Class it charges. Leave a Class empty and it pays nothing for this head.",
  choiceHeadHint: "One amount for each choice. Children are put on a choice from the Fees page.",
  noClasses: "This school has no Classes yet.",
  noChoices: "No choices yet.",
  choice: "Choice",
  amount: "Amount",
  amountFor: (name: string) => `Amount for ${name}`,
  saveAmounts: "Save amounts",
  addChoice: "Add choice",
  rupeesHint: "In rupees, such as 5000.",

  // Concessions.
  concessionsTitle: "Concessions",
  noConcessions: "No concessions yet.",
  concessionName: "Concession",
  concessionNameHint: "Such as Sibling or Staff child.",
  percent: "Percent",
  percentHint: "Above 0 and up to 100.",
  reduces: "Reduces",
  reducesHint: "The heads it takes off.",
  reducesNothing: "Reduces no head yet.",
  addConcession: "Add concession",
  percentOff: (pct: string, heads: string) => `${pct}% off ${heads}`,

  // After a save, and refusals.
  saved: "Saved.",
  signIn: "Sign in again to change the fee plan.",
  notYours: "Only whoever keeps fees at this school, and the admin, changes the fee plan.",
  couldntSave: "Couldn't save just now. Try again.",
  badName: "Type a name of 1 to 60 letters.",
  nameTaken: "That name is already used in this plan.",
  badAmount: "Type an amount in rupees, such as 5000 or 1500.50, under one crore.",
  badPercent: "Type a percentage above 0 and up to 100, such as 10.",
  badDueDay: "Choose a due day from 1 to 28.",
  badMonths: "Tick at least one month.",
  badChoice: "Type the choice's name and its amount.",
  choiceInUse: "Children are on this choice, so its amount for their Class can't be renamed or removed. Move them first.",
  headKind: "A head charged by Class can't change to choice while it has amounts, nor the other way. Remove it and add it again.",
  noHeadPicked: "Tick at least one head it reduces.",
  headPaid: "Payments were made against this head, so it stays in the plan. Take it off each Class or choice instead.",

  // Which heads count on the yearly fee certificate for income tax (docs/fees.md, part 9).
  taxTitle: "Income tax",
  taxHint:
    "Families download a yearly certificate of the fees they paid, for their income-tax return. The law counts tuition fees only: not a development fee, a donation, transport or another charge. Mark every head a family pays; while one they paid is unmarked, no certificate is made.",
  taxNoHeads: "No fee heads yet. Add the plan's heads first, then mark them here.",
  taxCounts: "Counts",
  taxNotCounted: "Not counted",
  taxUnmarked: "Not marked yet",
  taxLeft: (n: number) => (n === 0 ? "All marked" : n === 1 ? "1 head not marked yet" : `${n} heads not marked yet`),
  taxSave: "Save",
  taxMoved: "An answer here was changed after you opened the page, and it was kept. Check the answers below; anything else you changed is saved.",
  taxMovedToo: "An answer here was also changed after you opened the page, and it was kept. Check the answers below.",
  taxNone: "Choose Counts or Not counted for at least one head.",
} as const;

/** The errors a save can come back with, by the short word the address carries. */
export const FEE_PLAN_ERRORS = {
  sign_in: FEE_PLAN_WORDS.signIn,
  not_yours: FEE_PLAN_WORDS.notYours,
  try_again: FEE_PLAN_WORDS.couldntSave,
  name: FEE_PLAN_WORDS.badName,
  name_taken: FEE_PLAN_WORDS.nameTaken,
  amount: FEE_PLAN_WORDS.badAmount,
  percent: FEE_PLAN_WORDS.badPercent,
  due_day: FEE_PLAN_WORDS.badDueDay,
  months: FEE_PLAN_WORDS.badMonths,
  choice: FEE_PLAN_WORDS.badChoice,
  choice_in_use: FEE_PLAN_WORDS.choiceInUse,
  head_kind: FEE_PLAN_WORDS.headKind,
  heads: FEE_PLAN_WORDS.noHeadPicked,
  head_paid: FEE_PLAN_WORDS.headPaid,
  tax_none: FEE_PLAN_WORDS.taxNone,
} as const;

export type FeePlanError = keyof typeof FEE_PLAN_ERRORS;

/** The words for an error the address carries; null for none or one Rahat never sends. */
export function feePlanError(raw: unknown): string | null {
  return typeof raw === "string" && raw in FEE_PLAN_ERRORS ? FEE_PLAN_ERRORS[raw as FeePlanError] : null;
}

/** The words of the Fees page by Class, a Section's fees and one child's fees (docs/fees.md, part 2). */
export const FEES_WORDS = {
  title: "Fees",
  intro: (session: string) =>
    `What each Class owes for ${session}, worked out from the fee plan. Open a Section for its children, and a child to record a payment or set their choices and concessions.`,
  back: "Home",
  plan: "Fee plan",
  noSession: FEE_PLAN_WORDS.noSession,
  noPlan: "No fee plan for this session yet. Start it on the Fee plan page.",
  noSections: "This session has no Sections yet.",
  thisMonth: (month: string) => `Due in ${month}`,
  soFar: "Due so far",
  paidSoFar: "Paid so far",
  session: "Whole session",
  children: (n: number) => (n === 1 ? "1 child" : `${n} children`),
  section: "Section",
  open: (label: string) => `Open ${label}`,

  // A Section.
  backToFees: "Fees",
  sectionTitle: (label: string) => `${label} fees`,
  noChildren: "No child is in this Section today.",
  child: "Child",
  admissionNo: (no: string) => `Admission no. ${no}`,

  // One child.
  backToSection: "Fees",
  childTitle: (name: string) => `${name}'s fees`,
  // A leaving child (audit d55): the day only, never why or who told it.
  lastDay: (day: string) => `Last day at school: ${day}.`,
  owedByLastDay: (amount: string, months: string) => `Still owed up to then: ${amount} for ${months}.`,
  nothingByLastDay: "Nothing is owed up to then.",
  linesTitle: "Month by month",
  noLines: "Nothing is charged for this child in this session yet.",
  month: "Month",
  head: "Head",
  amount: "Amount",
  concessionOff: "Concession",
  due: "Due",
  paid: "Paid",
  dueBy: "Due by",
  monthTotal: (month: string) => `${month} total`,
  choicesTitle: "Choices",
  choicesHint: "Heads charged by choice, such as transport by bus band.",
  noChoiceHeads: "The fee plan has no head charged by choice.",
  noChoicesYet: "No choices yet.",
  concessionsTitle: "Concessions",
  noConcessionsInPlan: "The fee plan has no concessions.",
  noConcessionsYet: "No concessions yet.",
  from: "From",
  until: "Until",
  untilHint: "Leave empty while it goes on.",
  fromUntil: (from: string, until: string | null) => (until ? `${from} to ${until}` : `From ${from}`),
  add: "Add",
  remove: "Remove",
  choose: "Choose",
  // What the box before a delete names (components/app/ConfirmDelete.tsx).
  childChoiceWhat: (child: string, head: string) => `${child}'s ${head} choice`,
  childConcessionWhat: (child: string, concession: string) => `${child}'s concession ${concession}`,

  // After a save, and refusals.
  saved: "Saved.",
  signIn: "Sign in again to change a child's fees.",
  notYours: "Only whoever keeps fees at this school, and the admin, changes a child's fees.",
  couldntSave: "Couldn't save just now. Try again.",
  badMonth: "Choose the months, the last one not before the first.",
  badChoice: "Choose one of the head's choices that has an amount for this child's Class.",
  overlap: "This child already has that for some of those months. End the one they have first.",
} as const;

export const FEES_CHILD_ERRORS = {
  sign_in: FEES_WORDS.signIn,
  not_yours: FEES_WORDS.notYours,
  try_again: FEES_WORDS.couldntSave,
  months: FEES_WORDS.badMonth,
  choice: FEES_WORDS.badChoice,
  overlap: FEES_WORDS.overlap,
} as const;

export type FeesChildError = keyof typeof FEES_CHILD_ERRORS;

/** The words for an error the address carries; null for none or one Rahat never sends. */
export function feesChildError(raw: unknown): string | null {
  return typeof raw === "string" && raw in FEES_CHILD_ERRORS ? FEES_CHILD_ERRORS[raw as FeesChildError] : null;
}

/**
 * The words of recording a payment, its receipt and cancelling it, on a
 * child's fees page (docs/fees.md, part 4). Buttons and labels are one or
 * two words (CLAUDE.md).
 */
export const FEES_PAY_WORDS = {
  // Record payment.
  recordTitle: "Record payment",
  recordHint: "Tick what the family is paying for. Each amount starts at what is still owed; change it for a part payment.",
  nothingOwed: "Nothing is owed for this session just now.",
  pay: "Pay",
  stillOwed: "Owed",
  total: "Total",
  totalNow: (amount: string) => `Total ticked: ${amount}`,
  receivedOn: "Received on",
  way: "Paid by",
  reference: "Reference",
  referenceHint: "The cheque or draft number, or the UPI or bank reference. Not needed for cash.",
  payer: "Received from",
  payerHint: "Who paid, as the receipt shows it, such as Sunita Mehta.",
  record: "Record",

  // After recording.
  recorded: (number: string) => `Payment recorded. Receipt ${number} is in the child's documents, and the family sees it.`,
  recordedNotShown: (number: string) =>
    `Payment recorded with receipt ${number}, but Rahat couldn't show it to the family. Press Show family beside it under Payments.`,
  recordedNotPrinted:
    "Payment recorded, but Rahat couldn't print its receipt just now. Print it again from Payments below in ten minutes; it gets a new number.",
  cancelled: (number: string) => `Done. Cancellation ${number} replaces the receipt, and those months are owed again.`,
  cancelledNotShown: (number: string) =>
    `Done, with cancellation ${number}, but Rahat couldn't show it to the family. Press Show family beside it under Payments.`,
  cancelledNotPrinted: "Done, but Rahat couldn't print the cancellation just now. Print it again from Payments below in ten minutes.",
  printed: (number: string) => `Printed as ${number}.`,
  printedNotShown: (number: string) => `Printed as ${number}, but Rahat couldn't show it to the family. Press Show family beside it under Payments.`,
  printFailed: "Rahat couldn't print it just now. Print it again in ten minutes; it gets a new number.",
  shownNow: (number: string) => `Done. ${number} is in the family's Documents now.`,

  // Payments.
  paymentsTitle: "Payments",
  noPayments: "No payments recorded for this session yet.",
  receipt: "Receipt",
  standing: "Standing",
  standsWords: { received: "Received", returned: "Returned", cancelled: "Cancelled" } as Record<string, string>,
  returnedOn: (day: string) => `Returned by the bank on ${day}`,
  cancelledOn: (day: string, note: string | null) => (note ? `Cancelled on ${day}: ${note}` : `Cancelled on ${day}`),
  notPrinted: "Not printed",
  printing: "Printing",
  download: "Download",
  printAgain: "Print again",
  printAgainHint: "Its printing failed. Printing again gives it a new number.",
  returned: "Returned",
  returnedHint: "The bank returned it, such as a cheque that bounced.",
  cancel: "Cancel",
  cancelHint: "Recorded in error. Say why; the reason is on the cancellation.",
  on: "On",
  why: "Why",
  confirm: "Confirm",
  showFamily: "Show family",
  showFamilyHint: (number: string) => `The family can't see ${number} yet, because showing it to them failed.`,

  // Refusals.
  signIn: "Sign in again to record a payment.",
  notYours: "Only whoever keeps fees at this school, and the admin, records or cancels a payment.",
  couldntSave: "Couldn't save just now. Try again.",
  badLines: "Tick at least one month and head to pay for.",
  badAmount: "Type each amount in rupees, more than 0, such as 7000 or 1500.50.",
  badWay: "Choose how it was paid.",
  badReference: "Type the cheque or draft number, or the UPI or bank reference, in up to 100 letters.",
  badDay: "Choose the day it was received: today, or up to a year before.",
  badPayer: "Type who paid in up to 100 letters.",
  tooMuch: "That is more than is still owed for one of the ticked lines. Check the amounts; another payment may have been recorded a moment ago.",
  noPlan: "This child has no fees for the session to pay yet.",
  noPrefix: "The school has no document number prefix yet, so Rahat can't number a receipt. The admin sets it in School set-up › Documents.",
  notStanding: "This payment is already returned or cancelled.",
  cashNotReturned: "Cash can't be returned by a bank. Cancel it instead, with the reason.",
  badCancelDay: "Choose a day from when it was received up to today.",
  badNote: "Say why it is cancelled, in up to 300 letters.",
  notDue: "It is printed already, or its printing started under ten minutes ago. Wait a little and reload the page.",
  notShown: "Rahat couldn't show it to the family just now. Try again in a minute.",
} as const;

export const FEES_PAY_ERRORS = {
  sign_in: FEES_PAY_WORDS.signIn,
  not_yours: FEES_PAY_WORDS.notYours,
  try_again: FEES_PAY_WORDS.couldntSave,
  lines: FEES_PAY_WORDS.badLines,
  amount: FEES_PAY_WORDS.badAmount,
  way: FEES_PAY_WORDS.badWay,
  reference: FEES_PAY_WORDS.badReference,
  day: FEES_PAY_WORDS.badDay,
  payer: FEES_PAY_WORDS.badPayer,
  too_much: FEES_PAY_WORDS.tooMuch,
  no_plan: FEES_PAY_WORDS.noPlan,
  no_prefix: FEES_PAY_WORDS.noPrefix,
  standing: FEES_PAY_WORDS.notStanding,
  cash: FEES_PAY_WORDS.cashNotReturned,
  cancel_day: FEES_PAY_WORDS.badCancelDay,
  note: FEES_PAY_WORDS.badNote,
  not_due: FEES_PAY_WORDS.notDue,
  not_printed: FEES_PAY_WORDS.recordedNotPrinted,
  cancel_not_printed: FEES_PAY_WORDS.cancelledNotPrinted,
  print_failed: FEES_PAY_WORDS.printFailed,
  not_shown: FEES_PAY_WORDS.notShown,
  year: "That year's fees can't be recorded from here. Open the child's fees again and choose the year under Earlier years.",
} as const;

export type FeesPayError = keyof typeof FEES_PAY_ERRORS;

/** The words for an error the address carries; null for none or one Rahat never sends. */
export function feesPayError(raw: unknown): string | null {
  return typeof raw === "string" && raw in FEES_PAY_ERRORS ? FEES_PAY_ERRORS[raw as FeesPayError] : null;
}

/** The yearly fee certificate for income tax on a child's fees page (docs/fees.md, part 9), as Accounts reads it; the family's words are PARENT_COPY.fees.tax. */
export const FEES_TAX_WORDS = {
  title: "Tax certificate",
  /** familyDays: the school's days after a last day that a family still opens their child's pages (90 unless it chose another number, #1187), worded as LEAVING_COPY.intro words them. */
  intro: (familyDays: number) =>
    `For the family's income-tax return: the tuition fees received from April to March, with each receipt and who paid it. ${
      familyDays > 0
        ? `The family gets it on their own Fees page too, until ${familyDays === 1 ? "1 day" : `${familyDays} days`} after the child leaves.`
        : "The family gets it on their own Fees page too, up to the child's last day only."
    }`,
  nothingPaid: "No fees paid yet.",
  make: "Make certificate",
  download: "Download",
  plan: "Fee plan",

  counts: (amount) => `${amount} of what was paid counts.`,
  running: "The year is still running, so a certificate made now counts payments up to today.",
  issued: (number, total, day) => `${number} · ${total} · Issued ${day}`,
  soFar: (day) => `It counts payments up to ${day}. One for the whole year can be made after 31 March.`,
  changed: (number) => `${number} is out of date: something it says has changed. A new certificate replaces it.`,
  lapsed: (number) => `${number} is no longer valid: a payment it counted was returned or cancelled.`,
  emptied: (number) => `${number} is out of date: the fees it counted no longer count for income tax.`,
  heads: (heads) => `Not marked for income tax yet: ${heads}. Mark them on the Fee plan page, then make the certificate.`,
  none: "Nothing paid in this year counts for income tax.",
  making: "Being printed. Reload the page in two minutes.",

  made: (number: string) => `Certificate ${number} is ready to download below.`,
  madeNotShown: (number: string) => `Certificate ${number} is made, but Rahat couldn't show it to the family. Press Make certificate again.`,
} as const satisfies TaxYearWords & Record<string, unknown>;

export const FEES_TAX_ERRORS: Record<TaxRefusal | "failed" | "sign_in", string> = {
  sign_in: "Sign in again to make a certificate.",
  not_yours: "Only whoever keeps fees at this school, the admin and the child's family make this certificate.",
  heads: "A fee this family paid isn't marked for income tax yet. Mark it on the Fee plan page first.",
  nothing: "Nothing paid in that year counts for income tax.",
  making: "It is being printed. Reload the page in two minutes.",
  no_prefix: "The school has no document number prefix yet, so Rahat can't number a certificate. The admin sets it in School set-up › Documents.",
  try_again: "Couldn't make it just now. Try again.",
  failed: "Rahat couldn't print it just now. Make it again in two minutes; it gets a new number.",
};

export type FeesTaxError = keyof typeof FEES_TAX_ERRORS;

/** The words for an error the address carries; null for none or one Rahat never sends. */
export function feesTaxError(raw: unknown): string | null {
  return typeof raw === "string" && raw in FEES_TAX_ERRORS ? FEES_TAX_ERRORS[raw as FeesTaxError] : null;
}

/** Online payments (docs/fees.md, part 7): the ways families may pay the school from Rahat. */
export const FEES_WAYS_WORDS = {
  title: "Online payments",
  back: "Fees",
  home: "Home",
  intro: "Families pay the school directly, by UPI or bank transfer, then tell Rahat the bank's reference. Accounts confirms each payment once it reaches the school's bank, and only then is the receipt made. Only you, the admin, set or change these details, and the principal is told of each change.",
  introSeeOnly: "Families pay the school directly, by UPI or bank transfer, to these details, which their QR carries. Only the admin sets or changes them.",
  upi: "UPI",
  upiOn: "Accept UPI",
  qr: "QR picture",
  qrHint: "A photo or screenshot of the school's own UPI QR, as the bank gave it. Rahat reads the UPI ID and name from it; nothing is uploaded.",
  reading: "Reading the QR…",
  read: "Read from the QR. Check them before saving.",
  unreadable: "Rahat couldn't find a UPI QR in that picture. Try a sharper one, or type the UPI ID and name below.",
  notUpi: "That QR isn't a UPI payment code Rahat can read. Type the UPI ID and name below.",
  upiId: "UPI ID",
  upiIdHint: "Such as nextgen.school@okaxis.",
  upiName: "Name",
  upiNameHint: "The name families' apps show, as on the QR.",
  merchantCode: "Merchant code",
  merchantCodeHint: "Four digits, on a bank's merchant QR only.",
  bank: "Bank transfer",
  bankOn: "Accept transfers",
  holder: "Account holder",
  account: "Account number",
  ifsc: "IFSC",
  bankName: "Bank",
  optional: "Optional",
  save: "Save",
  saved: "Saved. Families see the ways switched on when they open Fees.",
  toConfirm: "To confirm",
  link: "Online payments",
} as const;

export const FEES_WAYS_ERRORS = {
  sign_in: "Sign in again to change the ways to pay.",
  not_yours: "Only the school's admin changes the ways to pay.",
  try_again: "Couldn't save just now. Try again.",
  upi_id: "Type the school's UPI ID, such as nextgen.school@okaxis.",
  upi_name: "Type the name the payment goes to, in up to 100 letters.",
  upi_code: "A merchant code is four digits. Leave it empty for a UPI ID that isn't a merchant's.",
  bank_holder: "Type the account holder's name, in up to 100 letters.",
  bank_account: "Type the account number: 9 to 18 digits.",
  bank_ifsc: "Type the IFSC: 11 letters and digits, such as HDFC0001234.",
  bank_name: "Type the bank's name in up to 100 letters, or leave it empty.",
} as const;

export type FeesWaysError = keyof typeof FEES_WAYS_ERRORS;

export function feesWaysError(raw: unknown): string | null {
  return typeof raw === "string" && raw in FEES_WAYS_ERRORS ? FEES_WAYS_ERRORS[raw as FeesWaysError] : null;
}

/** Payments to confirm (docs/fees.md, part 7): the families' "I've paid", waiting for Accounts. */
export const FEES_CLAIMS_WORDS = {
  title: "Payments to confirm",
  back: "Fees",
  intro: "Families who paid the school directly and gave the bank's reference. Find each in the school's bank statement by its reference or its note, then confirm it, which makes the receipt, or say it didn't arrive.",
  none: "Nothing to confirm. Families' payments appear here when they press I've paid.",
  child: "Child",
  paidBy: "Paid by",
  amount: "Amount",
  months: "Months",
  reference: "Reference",
  note: "Note",
  paidOn: "Paid on",
  ways: { upi: "UPI", bank_transfer: "Bank transfer" } as Record<string, string>,
  receivedOn: "Received on",
  receivedOnHint: "The day it reached the school's bank. Empty: the day the family gave.",
  confirm: "Confirm",
  notReceived: "Not received",
  why: "Note",
  whyHint: "For the family, optional, such as: Not in our statement by 28 December. Please check with your bank.",
  confirmed: (number: string) => `Confirmed. Receipt ${number} is in the child's documents, and the family sees it.`,
  confirmedNotShown: (number: string) =>
    `Confirmed with receipt ${number}, but Rahat couldn't show it to the family. The admin can show it from the child's documents.`,
  confirmedNotPrinted:
    "Confirmed, but Rahat couldn't print its receipt just now. Print it again from the child's fees page in ten minutes; it gets a new number.",
  toldNotReceived: "Done. The family is told it didn't arrive, and those months are owed again.",
} as const;

export const FEES_CLAIMS_ERRORS = {
  sign_in: "Sign in again to confirm a payment.",
  not_yours: "Only whoever keeps fees at this school, and the admin, confirms a family's payment.",
  try_again: "Couldn't save just now. Try again.",
  standing: "That payment is already confirmed or marked not received. Reload the page.",
  day: "Choose a day from when the family paid up to today.",
  too_much: "Those months were paid another way meanwhile, so this can't be confirmed. Mark it not received with a note, and refund the family if the money arrived.",
  note: "Keep the note to 300 letters.",
  no_prefix: "The school has no document number prefix yet, so Rahat can't number a receipt. The admin sets it in School set-up › Documents.",
  not_printed: FEES_CLAIMS_WORDS.confirmedNotPrinted,
} as const;

export type FeesClaimsError = keyof typeof FEES_CLAIMS_ERRORS;

export function feesClaimsError(raw: unknown): string | null {
  return typeof raw === "string" && raw in FEES_CLAIMS_ERRORS ? FEES_CLAIMS_ERRORS[raw as FeesClaimsError] : null;
}

// ─── Fees not paid and the principal's tile (docs/fees.md, part 8) ──────────

export const FEES_NOT_PAID_WORDS = {
  title: "Fees not paid",
  link: "Not paid",
  back: "Fees",
  intro: (today: string) =>
    `Every family that still owes for a month whose due day has passed, as of ${today}, the longest late first. Brothers and sisters are one family.`,
  none: "No family is late. Every month that has fallen due is paid or waiting for you to confirm.",
  family: "Family",
  months: "Months",
  lateSince: "Late since",
  owed: "Still owed",
  days: (n: number) => (n === 1 ? "1 day" : `${n} days`),
  waitingTitle: "Waiting for you to confirm",
  waitingIntro: "These families said they paid every late month. Confirm or mark each payment under To confirm.",
  waiting: "Waiting",
  openChild: (name: string) => `Open ${name}'s fees`,
  unnamed: "Unnamed child",
  lastDay: (day: string) => `Last day ${day}`,
  toConfirm: "To confirm",
  alsoWaiting: (amount: string) => `${amount} more waiting for you to confirm.`,
};

// ─── Last year's unpaid fees after Make current (#1606, docs/fees.md, part 10) ───

export const FEES_EARLIER_WORDS = {
  /** The box on a child's fees page for this year, naming each earlier year. */
  title: "Earlier years",
  hint: "Fees from an earlier session stay owed until paid. Open a year to record a payment for it; its receipt names that year.",
  owed: (amount: string) => `${amount} still owed`,
  paid: "Paid in full",
  open: "Open",
  openYear: (year: string) => `Open ${year}'s fees`,
  /** The marking at the top of an earlier year's page. */
  banner: (year: string) => `Session ${year}, an earlier year`,
  bannerHint: (year: string) =>
    `Payments recorded here are for ${year}'s months, and their receipts name ${year}. ${year}'s choices and concessions are kept as they were and can no longer be changed.`,
  thisYear: "This year",
  /** The Fees page's line and the Section page's column. */
  stillOwed: (year: string, amount: string, families: number) =>
    `Still owed from ${year}: ${amount}, ${families === 1 ? "1 family" : `${families} families`}.`,
  column: "Earlier years",
  /** Fees not paid, a list for each earlier year. */
  notPaidTitle: (year: string) => `Still owed from ${year}`,
  notPaidIntro: (year: string) => `Families who still owe for ${year}. These are not part of this year's figures.`,
  /** Fees not paid with nobody late this year while an earlier year has families listed below: this year only. */
  noneThisYear: (year: string) => `No family is late for ${year}. Every month of ${year} that has fallen due is paid or waiting for you to confirm.`,
} as const;

/** The principal's and the admin's tile on the home page: numbers only, never a family. */
export const FEES_TILE_WORDS = {
  label: "Fees",
  count: (paid: string, due: string) => `${paid} of ${due}`,
  line: "paid of what has fallen due",
  nothingDue: "Nothing has fallen due yet this session.",
  late: (n: number) => (n === 0 ? "No family late." : n === 1 ? "1 family late." : `${n} families late.`),
  failed: "Couldn't add up the fees just now. Try again in a minute.",
};
