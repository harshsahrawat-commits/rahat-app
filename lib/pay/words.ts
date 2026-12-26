/**
 * The words of My pay, the payslip page and the payslip's PDF (docs/pay.md;
 * group 2's salary flow, pull request 2). Kept in one place so a test can
 * read every one of them: vitest here cannot render a component.
 */

export const PAY_WORDS = {
  /** The page's heading. */
  title: "My pay",
  intro: "Your salary month by month, as your school's accounts office records it on Rahat. Only you, your school's admin, whoever looks after salaries and whoever the admin lets see salaries can see it.",
  back: "Back home",
  empty: "Nothing here yet. When your school's accounts office records a month's salary on Rahat, it appears here.",
  /** "Paid on 1 November 2026", or this. */
  notPaid: "Not paid yet",
  doesNotAddUpShort: "Does not add up",
  seePayslip: "See payslip",

  /** The way in from My details, beside "How Rahat arranges your screens". */
  fromMyDetails: {
    heading: "Your pay",
    hint: "Your salary month by month, as your school's accounts office records it on Rahat, with each month's payslip to download.",
    open: "My pay",
  },

  // The payslip page.
  backToPay: "My pay",
  payslipTitle: (month: string) => `${month} payslip`,
  earnings: "Earnings",
  deductions: "Deductions",
  gross: "Gross pay",
  totalDeductions: "Total deductions",
  net: "Net pay",
  employeeCode: "Employee code",
  noLines: "The accounts office recorded this month without a payslip's lines, so there is only what is shown above.",
  doesNotAddUp:
    "These figures don't add up: the lines, the totals and the net pay don't all agree. Rahat shows them exactly as the accounts office's sheet gave them. If something looks wrong, ask the accounts office.",
  download: "Download PDF",
  preparing: "Making PDF…",
  recordedOn: (day: string) => `Recorded on Rahat on ${day}.`,
  /** On the PDF of a version a later correction replaced. */
  replaced: (day: string) => `Not the payslip in force: the accounts office recorded a correction to this month on ${day}. The month's payslip on My pay is the one that stands.`,

  /**
   * "Not received", under a month's payslip (the owner's 4a of 15
   * November 2026): it reaches whoever looks after salaries as something to
   * do in Messages (app/actions/pay-ask.ts).
   */
  notReceived: {
    heading: "If this salary has not reached you",
    hint: "Tell whoever looks after salaries at your school, here on Rahat. Their answer comes to you in Messages.",
    button: "Not received",
    finding: "Finding…",
    /** pay_contact()'s person when their staff record has no name yet. */
    someone: "A member of staff",
    /** Shown before Send, with the name pay_contact() gave. */
    goesTo: (name: string) => `This goes to ${name}, who looks after salaries at your school. You'll see their answer in Messages.`,
    /** Shown before Send while Finance is on (D6), by the school's name for it. */
    goesToDepartment: (department: string) =>
      `This goes to ${department}, who look after salaries at your school. You'll see their answer in Messages.`,
    /**
     * Shown under where it goes: the day Rahat sets, the first school day on or after today, and what happens
     * once it is late (audit F-034 b: late work climbs, as far as the principal, who sees the name and title). It
     * says nothing of the words: a principal among those it goes to (a place in Finance, or the one person) reads them.
     */
    climbs: (day: string) =>
      `If it isn't done by ${day}, Rahat reminds them and then moves it up the line, as far as the principal, who sees your name and this title.`,
    /** Finance, when the school's name for it reads as nothing. */
    finance: "Finance",
    noteLabel: "Note (optional)",
    noteHint: "For example, if your bank account changed.",
    send: "Send",
    sending: "Sending…",
    cancel: "Cancel",
    close: "Close",
    /** The request's title in both sides' lists: "October 2026 salary not received". */
    title: (month: string) => `${month} salary not received`,
    /** The request's first words, before anything the person adds. */
    bodyPaid: (month: string, paidOn: string) =>
      `My payslip for ${month} on Rahat says it was paid on ${paidOn}, but I have not received it.`,
    bodyNotPaid: (month: string) => `My payslip for ${month} on Rahat says it is not paid yet, and I have not received it.`,
    // Its refusals.
    nobody: "Nobody else at your school looks after salaries on Rahat yet, so this can't be sent here. Ask the accounts office in person.",
    outOfReach: (name: string) => `${name} can't be written to on Rahat today. Ask the accounts office in person.`,
    /** Where it goes changed between the screen and Send (another person, or Finance switched on or off): the screen shows the new one, and Send goes again. */
    changed: (name: string) => `Whoever looks after salaries has changed: this now goes to ${name}. Press Send again to send it to them.`,
    noteLong: (most: number) => `Keep what you add to ${most} characters.`,
    gone: "This month's payslip isn't there any more. Go back to My pay.",
    signIn: "Sign in again to send this.",
    notStaff: "Only the school's staff can send this.",
    tryAgain: "Couldn't send it just now. Try again.",
    loadFailed: "Couldn't find who looks after salaries just now. Try again.",
  },

  /**
   * The home page's "For your information" line once a month of the person's
   * own pay is paid (build order, reading 3): "October salary paid on 1
   * November", never the amount, since staffroom screens are shared.
   */
  info: {
    what: (month: string, paidOn: string) => `${month} salary paid on ${paidOn}`,
    detail: (month: string) => `Your payslip for ${month}`,
    action: "See payslip",
  },

  /**
   * The tile on the home page of the principal and the admin (the owner's 3a; Harsh, 13 December 2026): how many staff
   * are paid for a month, numbers only, never a name or an amount.
   */
  tile: {
    label: "Salaries",
    /** "58 of 60" large, then "staff paid for October 2026". */
    count: (paid: number, onStaff: number) => `${paid} of ${onStaff}`,
    paidFor: (month: string) => `staff paid for ${month}`,
    /** How many have a record but are not paid yet, when any. */
    notPaid: (n: number) => (n === 1 ? "1 recorded, not paid yet" : `${n} recorded, not paid yet`),
    nothing: (month: string) => `No salaries recorded on Rahat for ${month} yet.`,
    who: "The accounts office records them on Rahat.",
    /** For the admin, who records them herself (#1051). */
    yours: "Record them under Salaries.",
    failed: "Couldn't count this month's salaries just now. Reload the page to try again.",
  },

  // The PDF's refusals, which the browser shows as they are.
  signIn: "Sign in to download your payslip.",
  gone: "This payslip isn't there, or isn't yours to download.",
  tooMany: "That's a lot of downloads in a minute. Wait a moment and try again.",
  failed: "Couldn't make the PDF just now. Try again.",
} as const;
