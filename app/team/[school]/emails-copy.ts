/**
 * The words of the morning's questions as the Rahat team works on them (A9),
 * apart from everything else so the screen's own part, which runs in the
 * browser, takes the words and nothing of the server's (emails-view.ts holds
 * the rest). Never shown to anyone at a school.
 */

export const EMAIL_COPY = {
  approve: "Approve",
  approved: "Approved",
  takeBack: "Take back the approval",
  edit: "Change the words",
  save: "Save and approve",
  cancel: "Cancel",
  withdraw: "Withdraw",
  withdrawn: "Withdrawn",
  inPerson: "Ask this one yourself on your next visit.",
  sendTitle: (name: string) => `Email to ${name}`,
  willCarry: (n: number) => (n === 1 ? "It carries the 1 approved question below." : `It carries the ${n} approved questions below, a few at a time.`),
  firstLead: "This is the first email to this person, so it opens with Rahat's introduction. It says who at the school asked Rahat to learn.",
  askedByLabel: "Who at the school asked Rahat to learn",
  askedByHint: "As it should read in the email, for example: Mrs Kapoor, the principal",
  send: "Send the email",
  sending: "Sending…",
  sentOn: (when: string) => `The last email went on ${when}.`,
  failedOn: (when: string) => `The last email could not be sent on ${when}. Its questions can go in the next one.`,
  cannotSend: {
    gone: "This person is no longer on the case's list.",
    stopped: "This person said stop. Rahat sends them nothing more.",
    no_address: "Add this person's full email address on the list of people chosen to send them questions.",
    nothing: "Approve a question to this person to send it.",
  } as const,
  errors: {
    gone: "That question is no longer in the case. Reload the page.",
    sent: "That question has already gone, so its words stay as they were sent.",
    inEmail: "That question is in an email being sent. Wait a moment, then reload the page.",
    words: "Write the question in 1 to 2,000 characters.",
    askedBy: "Say who at the school asked Rahat to learn, in up to 300 characters.",
    noReplies: "Rahat cannot receive replies yet, so nothing was sent. The receiving address needs setting up first.",
    changed: "The questions changed while this email was being written. Reload the page and send again.",
    notSent: "The email could not be sent. Nothing was lost: its questions can go in the next one.",
    notRecorded: "The email went, but Rahat could not record it as sent. Reload the page before sending again.",
  },
};
