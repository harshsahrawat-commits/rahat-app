/**
 * The words of Salaries, the accounts office's view of every employee's pay
 * (docs/pay.md; group 2's salary flow, pull request 3), and of its Tick paid.
 * Kept in one place so a test can read every one of them: vitest here cannot
 * render a component.
 */

export const SALARIES_WORDS = {
  title: "Salaries",
  intro:
    "Every employee's pay, month by month, as you record it on Rahat. Tick people paid on the day the money goes; each of them then sees the month on My pay. Only whoever looks after salaries, whoever the admin lets see them, and the school's admin see this page.",
  /** The intro for someone the admin gave "See salaries" (audit F-017, b22): they read, and record nothing. */
  introSeeOnly:
    "Every employee's pay, month by month, as whoever looks after salaries records it on Rahat. You can see it here, but not change it.",
  back: "Back home",
  /** "52 of 60 recorded, 50 paid" on a month's card and above its list. */
  counts: (recorded: number, onStaff: number, paid: number) => `${recorded} of ${onStaff} recorded, ${paid} paid`,
  openMonth: (month: string) => `Open ${month}`,
  countsFailed: "Couldn't count this month just now.",
  /** The month picker under the list, for a month older than the list goes. */
  another: "Other month",
  anotherHint: "Any month up to this one.",
  /** A month the picker sent that is not one, or one still to come. */
  anotherWrong: (thisMonth: string) => `Choose a month up to ${thisMonth}, written like 2026-10.`,
  open: "Open",

  // A month's page.
  backToSalaries: "Salaries",
  monthTitle: (month: string) => `${month} salaries`,
  nobody: "Nobody was on the staff in this month, as Rahat's staff list has it.",
  /** Under a month's counts, for someone who only sees salaries. */
  seeOnly: "You can see this month but not record it: whoever looks after salaries records each month.",
  name: "Name",
  status: "Paid",
  net: "Net pay",
  /** A member of staff recorded with no name yet. */
  noName: "No name yet",
  employeeCode: (code: string) => `Employee code ${code}`,
  /** A person with no payslip for the month at all. */
  nothing: "Nothing recorded",
  notPaid: "Not paid yet",
  doesNotAddUp: "Does not add up",
  seePayslip: "See payslip",
  choose: (name: string) => `Choose ${name}`,
  chooseAll: "Choose everyone on the list",
  chooseUnpaid: "Choose unpaid",
  chosen: (n: number) => (n === 1 ? "1 person chosen" : `${n} people chosen`),
  paidOn: "Paid on",
  paidOnHint: "The day the money went: today or before, never after.",
  tickPaid: "Tick paid",
  untick: "Mark unpaid",
  saving: "Saving…",
  chooseFirst: "Choose at least one person first.",
  chooseDay: "Choose the day they were paid first.",
  saved: (changed: number, already: number) =>
    [changed === 1 ? "1 change saved." : `${changed} changes saved.`, already > 0 ? (already === 1 ? "1 was already so." : `${already} were already so.`) : null]
      .filter(Boolean)
      .join(" "),

  // Tick paid's refusals.
  signIn: "Sign in again to record salaries.",
  notYours: "Only whoever looks after salaries at this school records them.",
  month: "This month can't be recorded yet: a month is recorded once it has come.",
  paidLater: "A pay day can't be after today. Tick people paid on the day the money goes.",
  paidFar: "That pay day is too far from the month. Check the day.",
  staffUnknown: "Someone chosen was not on the staff in this month. Reload the page and try again.",
  tooMany: "Tick up to 2,000 people at a time.",
  couldntSave: "Couldn't save just now. Try again.",

  // A person's payslip, for the accounts office.
  backToMonth: (month: string) => `${month} salaries`,
  personTitle: (name: string, month: string) => `${name}, ${month} payslip`,
  nothingForPerson: "Nothing is recorded for this person in this month yet. Tick them paid on the month's list, and their payslip starts here.",
  nothingForPersonSeeOnly: "Nothing is recorded for this person in this month yet.",
  earlier: "Earlier records of this month",
  earlierHint:
    "Each correction or tick is kept as a new record, and the newest is the one in force. The person sees only the newest; a download of an earlier one says it was replaced.",
  recorded: (day: string) => `Recorded on ${day}`,
  download: "Download PDF",
} as const;
