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
  today: "Today's attendance",
  todayCounts: (c: DayCounts) =>
    c.total === 0
      ? "No children are in this class today."
      : c.notMarked === 0
        ? `Everyone marked: ${c.present} present, ${c.absent} absent, ${c.onLeave} on leave`
        : `${c.total - c.notMarked} of ${c.total} marked`,
  takeAttendance: "Take attendance",
  seeAttendance: "Open the register",
  children: "Children",
  childrenCount: (n: number) => (n === 1 ? "1 child" : `${n} children`),
  results: "Results",
  resultsHint: "Every subject's published tests. A test shows here once its teacher publishes it.",
  dash: "—",
  reportCards: "Report cards",
  reportCardsHint: "Each child's card for the term, filled from the register, the published marks and the remarks.",
  openReportCards: "Look at the report cards",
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
  cardOf: (name: string) => `${name}'s card`,
  emptyHint: "A place in grey has no record in Rahat yet.",
  notThenCard: (name: string) => `${name} wasn't in this class during the term, so there's no card for it.`,
} as const;
