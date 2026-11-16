/**
 * The words of My pay, the payslip page and the payslip's PDF (docs/pay.md;
 * group 2's salary flow, pull request 2). Kept in one place so a test can
 * read every one of them: vitest here cannot render a component.
 */

export const PAY_WORDS = {
  /** The page's heading. */
  title: "My pay",
  intro: "Your salary month by month, as your school's accounts office records it on Rahat. Only you and whoever looks after salaries at your school see it.",
  back: "Back to your home",
  empty: "Nothing here yet. When your school's accounts office records a month's salary on Rahat, it appears here.",
  /** "Paid on 1 November 2026", or this. */
  notPaid: "Not paid yet",
  doesNotAddUpShort: "Does not add up",
  seePayslip: "See the payslip",

  /** The way in from My details, beside "How Rahat arranges your screens". */
  fromMyDetails: {
    heading: "Your pay",
    hint: "Your salary month by month, as your school's accounts office records it on Rahat, with each month's payslip to download.",
    open: "See my pay",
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
  download: "Download as PDF",
  preparing: "Preparing the PDF…",
  recordedOn: (day: string) => `Recorded on Rahat on ${day}.`,
  /** On the PDF of a version a later correction replaced. */
  replaced: (day: string) => `Not the payslip in force: the accounts office recorded a correction to this month on ${day}. The month's payslip on My pay is the one that stands.`,

  // The PDF's refusals, which the browser shows as they are.
  signIn: "Sign in to download your payslip.",
  gone: "This payslip isn't there, or isn't yours to download.",
  tooMany: "That's a lot of downloads in a minute. Wait a moment and try again.",
  failed: "Couldn't make the PDF just now. Try again.",
} as const;
