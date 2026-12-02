/**
 * The words of "Your time at the school" (the leaving plan, Part 9 and check
 * 8): the one page a member of staff sees in the days after their last day,
 * with their payslips, their own files to read and download, and messages to
 * the office. Kept here so the page, its forms and the tests share them.
 */

export const YOUR_TIME_WORDS = {
  title: (school: string) => `Your time at ${school}`,
  intro: (lastDay: string, until: string) =>
    `Your last day was ${lastDay}. Until ${until} you can see your payslips, read and download your own files, and write to the office. After that, Rahat no longer shows you this school.`,

  payHeading: "Your payslips",
  payEmpty: "The accounts office has not recorded a payslip of yours.",
  seePayslip: "See payslip",
  backToYourTime: "Back to Your time at the school",

  filesHeading: "Your files",
  filesIntro: "The files you owned on your last day, to read and download. Nothing here can be changed now.",
  filesEmpty: "You had no files in the Workspace.",
  download: (kind: string) => `Download as ${kind}`,
  downloadFile: "Download",
  kinds: { document: "Document", sheet: "Sheet", slides: "Presentation", upload: "File" } as Record<string, string>,
  fileFailed: "That file couldn't be opened. Try again.",

  officeHeading: "Write to the office",
  officeIntro: "Questions about your pay, your papers or your last days go to the office. The office is the only one you can write to now.",
  titleLabel: "What it is about",
  bodyLabel: "Your message",
  send: "Send to the office",
  sending: "Sending…",
  sent: (name: string) => `Sent to ${name}.`,
  yourQuestions: "Your messages to the office",
  noQuestions: "You have not written to the office since your last day.",
  open: "Waiting for the office",
  answered: "The office answered",
  closed: "Closed",
  seeConversation: "Open",

  replyLabel: "Write again",
  reply: "Send",
  you: "You",
  office: "The office",

  errors: {
    title: "Say in a few words what it is about.",
    titleLong: "Keep what it is about to 120 characters.",
    body: "Write your message.",
    bodyLong: "Keep your message to 2,000 characters.",
    over: "Your time at the school has ended, so this can't be sent.",
    nobody: "Nobody is in the office today to receive it. Try again on the next school day.",
    closed: "The office has closed this question, so this can't be sent.",
    tryAgain: "That didn't go through. Try again.",
  },
} as const;

/** What a Rahat file downloads as from the page (app/api/documents/[documentId]/download); an upload downloads as it was. */
export const YOUR_TIME_DOWNLOADS: Record<string, { as: "pdf" | "xlsx"; label: string } | undefined> = {
  document: { as: "pdf", label: "PDF" },
  sheet: { as: "xlsx", label: "Excel file" },
  slides: { as: "pdf", label: "PDF" },
};

/** Whether an address is Your time at the school or a page beneath it, the only pages a leaver is shown in their days. */
export function isYourTimePath(pathname: string, school: string): boolean {
  const home = `/${school}/your-time`;
  return pathname === home || pathname.startsWith(`${home}/`);
}

/** Where one of the leaver's questions to the office stands: whose turn it is while it is open. */
export function questionStatus(state: string, lastMessageSide: string | null | undefined): string {
  if (state !== "open") return YOUR_TIME_WORDS.closed;
  return lastMessageSide === "recipient" ? YOUR_TIME_WORDS.answered : YOUR_TIME_WORDS.open;
}
