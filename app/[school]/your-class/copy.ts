/**
 * The words of "Your Class" (app/[school]/your-class): a Class teacher's own
 * place for everything about their Section (the owner, 29 October 2026).
 * "Class" here is the everyday word for 8-B, as the owner wrote it. Plain
 * apostrophes, sentence case, no exclamation marks, English only.
 */

import type { DayCounts } from "@/lib/attendance/register";

export const YOUR_CLASS_COPY = {
  title: (label: string) => `Your Class: ${label}`,
  tabTitle: "Your Class — Rahat",
  heading: "Your Class",
  which: "You're the Class teacher of more than one class. Which one?",
  notClassTeacher: "Your Class is for Class teachers, and you aren't the Class teacher of a class today.",
  notClassTeacherHint: "If that's wrong, ask the admin to update it in School set-up.",
  /** For the admin, who would otherwise be told to ask the admin (#1386): Class teachers are set on Staff. */
  notClassTeacherAdmin: { before: "Change this in ", link: "School set-up", after: "." },
  today: "Today's attendance",
  todayCounts: (c: DayCounts) =>
    c.total === 0
      ? "No children are in this class today."
      : c.notMarked === 0
        ? `Everyone marked: ${c.present} present, ${c.absent} absent, ${c.onLeave} on leave`
        : `${c.total - c.notMarked} of ${c.total} marked`,
  /** Before the names of the children a leave keeps away today: "Away today: Aarav (family matter)". */
  awayToday: "Away today:",
  takeAttendance: "Take attendance",
  seeAttendance: "Attendance register",
  children: "Children",
  childrenCount: (n: number) => (n === 1 ? "1 child" : `${n} children`),
  results: "Results",
  resultsHint: "Every subject's published tests. A test shows here once its teacher publishes it.",
  dash: "—",
  /** The next parent-teacher meeting, with the times families come by roll number (audit F-286; ./ptm.ts). */
  ptm: "Parent-teacher meeting",
  ptmWhen: (when: string) => `Next meeting: ${when}`,
  ptmHint: "Each family comes at the time for their child's roll number, set by the school in Settings, and sees the same time on their calendar.",
  ptmNoTimes: "The school hasn't set times by roll number in Settings, so families aren't given a time.",
  ptmNoTime: "No time",
  ptmNoTimeHint: "Their roll number is missing, isn't a whole number, or comes after the last slot before midnight. Tell their families when to come.",
  reportCards: "Report cards",
  reportCardsHint: "Each child's card for the term, filled from the register, the published marks and the remarks.",
  openReportCards: "Report cards",
} as const;

/** The words of "Report cards" in Your Class (app/[school]/your-class/report-cards; the documents' core, pull request 11). */
export const REPORT_CARDS_COPY = {
  tabTitle: "Report cards — Rahat",
  heading: "Report cards",
  back: "← Your Class",
  title: (label: string) => `Report cards for ${label}`,
  term: "Term",
  noTerms: "The school's terms aren't set for this session yet, so there's no term to fill the cards for. The admin sets them in School set-up.",
  noStage: (label: string) =>
    `Rahat can't tell which stage's report card ${label} prints, because its Class isn't matched to the usual list of Classes. The admin can match it in School set-up.`,
  rahatsCard: "The school hasn't chosen its own report card for this stage yet, so these are filled on Rahat's card. The admin chooses the card in School set-up › Documents.",
  summary: (total: number, complete: number, empty: number, none: number) =>
    [
      total === 1 ? "1 child." : `${total} children.`,
      complete === 1 ? "1 card is complete." : `${complete} cards are complete.`,
      empty === 0 ? null : empty === 1 ? "1 has a place left empty." : `${empty} have a place left empty.`,
      none === 0 ? null : none === 1 ? "1 child wasn't in this class during the term." : `${none} children weren't in this class during the term.`,
    ]
      .filter(Boolean)
      .join(" "),
  noChildren: "No children are in this class today.",
  children: "The children",
  roll: "Roll",
  name: "Name",
  card: "The card",
  complete: "Complete",
  empty: (places: string[]) => `${places.length === 1 ? "1 place" : `${places.length} places`} left empty: ${places.join(", ")}`,
  notThen: "Not in this class during the term",
  open: "open on the right",
  putRight: "A missing mark or remark is put right where it lives, in Marks or Remarks, and the card fills itself again.",
  /** Under the table, in a Class that keeps a progress card, whose levels fill Learning areas once shared. */
  putRightCard: { before: "Learning areas fill in once the term's progress cards are shared, on ", link: "Progress card", after: "." },
  cardOf: (name: string) => `${name}'s card`,
  emptyHint: "A place in grey has no record in Rahat yet.",
  notThenCard: (name: string) => `${name} wasn't in this class during the term, so there's no card for it.`,

  // Typing on a card (pull request 11, part b; the owner's answer 1a).
  typedHeading: "Typed on this card",
  typedHint: "Rahat keeps no record of these, so you type them. A place left empty prints as a blank line, to fill in by hand at the meeting.",
  typedEmpty: "Left empty: it prints as a blank line.",
  save: "Save",
  saving: "Saving…",
  saved: "Saved. The card shows it.",
  lockedWaiting: "This card is with the principal, so what's typed on it can't be changed until it's issued or sent back.",
  lockedIssued: "This card has been issued. An issued card is changed by the principal correcting it.",

  // Where each card stands (answer 2a).
  status: { waiting: "With the principal", sent_back: "Sent back", issued: "Issued" },
  sentBack: (name: string, when: string | null) => `Sent back by ${name}${when ? ` on ${when}` : ""}:`,
  quoted: (text: string) => `“${text}”`,

  // Sending the cards to the principal.
  sendHeading: "Send to the principal",
  sendReady: (n: number, empty: number, again: number) =>
    [
      n === 1 ? "1 card is ready to send." : `${n} cards are ready to send.`,
      again === 0 ? null : again === 1 ? "1 of them was sent back and goes again." : `${again} of them were sent back and go again.`,
      empty === 0 ? null : empty === 1 ? "1 has a place left empty, which prints as a blank line." : `${empty} have a place left empty, which prints as a blank line.`,
    ]
      .filter(Boolean)
      .join(" "),
  allSent: "Every card is with the principal or issued.",
  noteLabel: "Principal note",
  noteHint: "Optional. It goes with every card you send now.",
  sendButton: (n: number) => (n === 1 ? "Send 1 card to the principal" : `Send ${n} cards to the principal`),
  sendSure: (n: number) =>
    `Send ${n === 1 ? "this card" : `these ${n} cards`} to the principal? While ${n === 1 ? "it's" : "they're"} with the principal, what's typed on ${n === 1 ? "it" : "them"} can't be changed. The principal issues each card, or sends it back to you with a note.`,
  sendYes: "Yes, send",
  sending: "Sending…",
  cancel: "Cancel",
  sent: (n: number) => (n === 1 ? "Sent 1 card to the principal." : `Sent ${n} cards to the principal.`),
} as const;
