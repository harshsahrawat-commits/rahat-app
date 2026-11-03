/**
 * The words of Report cards for whoever issues them (the documents' core,
 * pull request 11, part b, second half): the principal (whoever holds
 * reports.issue for the children) and the school's admin look at each
 * Section's cards for a term, issue them child by child, or send one back to
 * the Class teacher with a note (the owner's answer 2a of 3 November 2026),
 * and download every issued card as one PDF to print for the parent-teacher
 * meeting (answer 3a).
 */

export const ISSUER_CARDS_COPY = {
  tabTitle: "Report cards — Rahat",
  heading: "Report cards",
  notIssuer: "Report cards are issued by the principal and the school's admin.",
  notIssuerHint: "A Class teacher looks over and sends her Section's cards from Your Class.",
  term: "Term",
  noTerms: "The school's terms aren't set for this session yet, so there are no report cards to issue. The admin sets them in School set-up.",
  intro: "Each class's report cards for the term. A Class teacher sends her cards here once she has looked them over; you issue them child by child, or send one back with a note.",
  classes: "The classes",
  noClasses: "There are no classes in your reach this session.",
  cls: "Class",
  waitingCol: "Waiting for you",
  issuedCol: "Issued",
  sentBackCol: "Sent back",
  open: "Open",
  counts: (n: number) => (n === 0 ? "—" : String(n)),

  // A Section's page.
  back: "← Report cards",
  backTo: (label: string) => `← ${label}`,
  title: (label: string) => `Report cards for ${label}`,
  summary: (total: number, waiting: number, issued: number) =>
    [
      total === 1 ? "1 child." : `${total} children.`,
      waiting === 0 ? "No card is waiting for you." : waiting === 1 ? "1 card is waiting for you." : `${waiting} cards are waiting for you.`,
      issued === 0 ? null : issued === 1 ? "1 is issued." : `${issued} are issued.`,
    ]
      .filter(Boolean)
      .join(" "),
  noChildren: "No children are in this class today.",
  children: "The children",
  roll: "Roll",
  name: "Name",
  card: "The card",
  dash: "—",
  here: "Open on the right",
  sentNote: (name: string, note: string) => `${name}'s note: “${note}”`,
  repliedNote: (name: string, reply: string) => `${name} sent it back: “${reply}”`,
  someone: "Someone",
  status: {
    waiting: "Waiting for you",
    sent_back: "Sent back",
    issued: (number: string) => `Issued as ${number}`,
    notSent: "Not sent yet",
    notThen: "Not in this class during the term",
  },
  cardOf: (name: string) => `${name}'s card`,
  emptyHint: "A place in grey has no record in Rahat yet; on the issued card it is left blank, to fill in by hand.",
  notThenCard: (name: string) => `${name} wasn't in this class during the term, so there's no card for it.`,

  // Issuing and sending back.
  issue: "Issue this card",
  issueAgain: (number: string) => `Issue again, replacing ${number}`,
  issueNotSent: "The Class teacher hasn't sent this card yet. You can still issue it as it stands.",
  issuing: "Issuing…",
  issued: (number: string, replaced: string | null) => (replaced ? `Issued as ${number}, replacing ${replaced}.` : `Issued as ${number}.`),
  issuedHint: "Families see report cards after the parent-teacher meeting, when the Class teacher shares the remarks.",
  issuedShown: "The family sees it now: this class's cards for the term were already shared after the parent-teacher meeting.",
  sendBack: "Send back",
  sendBackLabel: "What should the Class teacher change?",
  sendBackHint: "She sees your note above the card, changes it and sends it again.",
  sendBackYes: "Send it back",
  sendingBack: "Sending back…",
  sentBack: "Sent back to the Class teacher.",
  cancel: "Cancel",
  issueAll: (n: number) => (n === 1 ? "Issue the 1 card waiting" : `Issue all ${n} cards waiting`),
  issueAllSure: (n: number) =>
    `Issue ${n === 1 ? "this card" : `these ${n} cards`} now? Each gets its own number and is printed once. Rahat issues them one by one; keep this page open until it's done.`,
  issueAllYes: "Yes, issue them",
  issuingAll: (done: number, n: number) => `Issuing ${done + 1} of ${n}…`,
  issuedAll: (done: number, failed: number) =>
    [done === 1 ? "Issued 1 card." : `Issued ${done} cards.`, failed === 0 ? null : failed === 1 ? "1 couldn't be issued; it is still waiting." : `${failed} couldn't be issued; they are still waiting.`]
      .filter(Boolean)
      .join(" "),

  // Download all for printing.
  printHeading: "For the meeting",
  printHint: (label: string) => `One PDF with every issued card of ${label}, in roll-number order, to print and hand over at the parent-teacher meeting.`,
  print: "Download all for printing",
  finding: "Finding the cards…",
  joining: (done: number, n: number) => `Putting the cards together… ${done} of ${n}`,
  printed: (n: number) => (n === 1 ? "Downloaded 1 card." : `Downloaded ${n} cards in one PDF, in roll-number order.`),
  printFailed: "A card couldn't be fetched, so nothing was downloaded. Try again.",
} as const;
