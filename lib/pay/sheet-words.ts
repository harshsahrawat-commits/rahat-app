/**
 * The words of "Upload the month's sheet" on Salaries (docs/pay.md; group 2's
 * salary flow, pull request 4), kept in one place so a test can read every
 * one of them: vitest here cannot render a component.
 */

import type { Role } from "./sheet";

export const SHEET_WORDS = {
  title: "Upload the month's sheet",
  intro:
    "Upload the salary sheet you already keep, as Excel (.xlsx) or CSV, one row a person. Rahat reads its headings and names, shows you what it read, and saves nothing until you press Save. It works out no pay: every amount is your sheet's own.",
  template: "Download a template",
  templateHint: "With this month's staff already filled in. Your own sheet works as well.",
  templating: "Preparing the template…",
  file: "The sheet",
  paidOn: "Paid on (optional)",
  paidOnHint:
    "For a sheet with no Paid on column: the day the money went. Leave it empty to keep each person's paid or not paid as it is, and tick them paid later.",
  check: "Check the sheet",
  checking: "Reading the sheet…",
  columnsTitle: "How Rahat read the columns",
  columnsHint: "Change any column Rahat read wrongly; the sheet is checked again. Next month's sheet is read the same way.",
  heading: "Heading in your sheet",
  holds: "Holds",
  roles: {
    skip: "Not used",
    name: "Name",
    code: "Employee code",
    email: "Email",
    paidOn: "Paid on",
    earning: "An earning",
    deduction: "A deduction",
    gross: "Gross pay",
    deductions: "Total deductions",
    net: "Net pay",
  } satisfies Record<Role, string>,
  ready: (n: number) => (n === 1 ? "1 person to save." : `${n} people to save.`),
  already: (n: number) => (n === 1 ? "1 is already so." : `${n} are already so.`),
  leftOut: (n: number) => (n === 1 ? "1 row has no amounts and is left out." : `${n} rows have no amounts and are left out.`),
  problemsTitle: (n: number) => (n === 1 ? "1 row to fix first" : `${n} rows to fix first`),
  problemsHint: "Fix these in the sheet and upload it again. Nothing is saved while any is left.",
  notesTitle: "Saved as the sheet gives them",
  missingTitle: (n: number) => (n === 1 ? "1 person on the staff is not on the sheet" : `${n} people on the staff are not on the sheet`),
  missingMore: (n: number) => `and ${n} more`,
  row: (n: number) => `Row ${n}`,
  save: "Save the sheet",
  saving: "Saving…",
  saved: (changed: number, already: number) =>
    [changed === 1 ? "1 payslip saved." : `${changed} payslips saved.`, already > 0 ? (already === 1 ? "1 was already so." : `${already} were already so.`) : null]
      .filter(Boolean)
      .join(" "),

  problems: {
    amount: (words: string, heading: string) => `"${words}" under ${heading} is not an amount in rupees.`,
    day: (words: string) => `"${words}" under Paid on is not a day. Write it like 01/11/2026.`,
    noOne: "This row has amounts but no name, email or employee code.",
    notFound: (words: string, month: string) => `No one on the staff in ${month} is "${words}". Check the spelling, or add their email.`,
    sameName: (name: string) => `Two people on the staff are called ${name}. Add the email of the one this row is for.`,
    disagree: "This row's name, email and employee code point to different people. Check which is right.",
    twice: (other: number) => `The same person as row ${other}.`,
    paidLater: "Paid on is after today. Leave it empty, and tick them paid on the day the money goes.",
    paidFar: (month: string) => `Paid on is too far from ${month}. Check the day.`,
  },
  doesNotAddUp: (name: string) =>
    `${name}: the lines, the totals and the net pay don't all agree. It is saved as the sheet gives it, and shows "Does not add up".`,

  errors: {
    noFile: "Choose the sheet first.",
    tooBig: "That file is larger than 2 MB. Save just the month's sheet and upload that.",
    notASheet: "Upload an Excel file (.xlsx) or a CSV file.",
    unreadable: "Rahat could not open that file. Save it again as .xlsx or CSV and upload that.",
    noHeadings:
      "Rahat could not find the headings row: a row near the top with a column for the names (or emails, or employee codes) and the amounts' headings.",
    tooMany: "The sheet has more than 2,000 people. Upload it in parts.",
    twoColumns: (role: string) => `Two columns are both read as ${role}. Choose Not used for one of them.`,
    noOne: "Choose the column that holds the names, the emails or the employee codes.",
    tooManyLines: "More than 40 columns are read as earnings and deductions. Choose Not used for the ones a payslip does not need.",
    nothing: "No row has an amount or a day paid to save.",
    nothingNew: "Nothing new to save: every row is already so.",
    fixFirst: (n: number) => (n === 1 ? "Fix the row above first; nothing was saved." : `Fix the ${n} rows above first; nothing was saved.`),
    changed: "The sheet or the staff changed since it was checked. Check it again.",
  },
  templateSheet: "Salary register",
  templateName: (month: string) => `Salary register, ${month}.xlsx`,
  /** The template's headings, in the order a register has them; Rahat reads each as guessRole() does. */
  templateColumns: [
    "Name",
    "Employee code",
    "Email",
    "Basic pay",
    "House rent allowance",
    "Dearness allowance",
    "Conveyance",
    "Provident fund",
    "Professional tax",
    "Income tax (TDS)",
    "Gross pay",
    "Total deductions",
    "Net pay",
    "Paid on",
  ],
} as const;
