/**
 * The words of the progress card (app/[school]/your-class/progress-card;
 * audit F-162): the card a Class teacher of Nursery, LKG or UKG (and Class 1
 * or 2 where the school chooses) fills each term in place of tests and marks.
 * Plain apostrophes, sentence case, no exclamation marks, English only.
 * Buttons and labels are one or two words (CLAUDE.md).
 */

import { AREA_REMARK_MAX } from "@/lib/progress-card/areas";

export const PROGRESS_CARD_COPY = {
  tabTitle: "Progress card — Rahat",
  heading: "Progress card",
  title: (label: string) => `Progress card: ${label}`,
  /** A Section of last year's, whose cards stay open once the school year is over (#1649). */
  lastYearSection: (label: string, year: string) => `${label}, ${year}`,
  lastYearNote: (year: string) =>
    `${year} is over. Its cards stay open so you can finish and share them; once shared, the families read them.`,
  back: "Your Class",
  /** On Your Class, beside the link. */
  panel: "Progress card",
  panelHint: "Each child's level in six areas of growth this term, with your remarks. The families read it once you share it.",
  open: "Progress card",
  notCovered: (label: string) => `${label} keeps marks, not a progress card. The progress card is for the youngest Classes, once the school has it.`,
  /** For a Class teacher whose Sections all keep marks: "1-A keeps marks…", "1-A and 2-B keep marks…". */
  noneCovered: (labels: readonly string[]) =>
    labels.length === 1
      ? `${labels[0]} keeps marks, not a progress card. The progress card is for the youngest Classes, once the school has it.`
      : `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]} keep marks, not a progress card. The progress card is for the youngest Classes, once the school has it.`,
  noTerms: "There are no terms in this session yet, so there's no card to fill. The admin adds the terms in School set-up.",
  noChildren: "No children have been in this class this term.",
  term: "Term",
  children: "Children",
  roll: "Roll",
  name: "Name",
  card: "Card",
  notStarted: "Not started",
  filled: (n: number, of: number) => `${n} of ${of} areas`,
  allFilled: "All areas",
  sharedOn: (day: string) => `Shared on ${day}`,
  here: "open",
  summary: (children: number, finished: number, shared: number) =>
    `${children === 1 ? "1 child" : `${children} children`}: ${finished} ${finished === 1 ? "card" : "cards"} finished, ${shared} shared.`,
  /** Under a child's name, for one who sat in the Section this term and has since moved to another or left. */
  notHereNow: (label: string) => `No longer in ${label}`,
  cardOf: (name: string) => `${name}'s card`,
  levelLegend: "Each area is Beginner (Stream), Progressing (Mountain) or Proficient (Sky), NCERT's three levels.",
  level: "Level",
  remark: "Remark",
  remarkHint: `Optional, up to ${AREA_REMARK_MAX.toLocaleString("en-IN")} characters. Never where the child stands in the class.`,
  noLevel: "None yet",
  save: "Save",
  saving: "Saving…",
  saved: "Saved.",
  /** Beside the words saying someone saved the card first: opens the card as it now stands. */
  reopen: "Open again",
  /** Over a shared card: when it went to the family, and who last wrote it (the one who shared it can be someone else). */
  sharedCard: (day: string, writer: string | null) =>
    writer
      ? `Shared with the family on ${day}. Written by ${writer}. A shared card is kept as it is.`
      : `Shared with the family on ${day}. A shared card is kept as it is.`,
  /** Beside Save while the card holds changes not saved yet. */
  notSaved: "Not saved yet.",
  /** When Share is pressed while the open card holds changes not saved yet. */
  saveFirst: (name: string) => `Save ${name}'s card first: its changes aren't saved yet, and Share sends cards as they were last saved.`,
  share: "Share",
  shareHint: (n: number, unfinished: number) =>
    (n === 0
      ? "Share sends this term's finished cards, with a level in every area, to the families. None is waiting to be shared."
      : `Share sends this term's ${n === 1 ? "finished card" : `${n} finished cards`} to the families. A shared card can't be changed.`) +
    (unfinished === 0
      ? ""
      : ` ${unfinished === 1 ? "1 card isn't" : `${unfinished} cards aren't`} finished yet: ${unfinished === 1 ? "it stays" : "they stay"} open until each area has a level.`),
  shareAsk: (n: number) => (n === 1 ? "Share 1 card with the family?" : `Share ${n} cards with the families?`),
  shareNo: "Back",
  sharing: "Sharing…",
  sharedCount: (n: number) => (n === 1 ? "1 card shared." : `${n} cards shared.`),
  refusals: {
    signIn: "Sign in again.",
    tryAgain: "Couldn't reach Rahat just now. Try again.",
    notClassTeacher: "Only the child's Class teacher fills and shares the progress card.",
    off: "This class doesn't keep a progress card.",
    term: "That term hasn't started yet, or isn't this session's.",
    areas: "Pick a level in each area you fill in, and keep each remark to 1,000 characters.",
    shared: "This card has been shared with the family, so it is kept as it is.",
    remarkWithoutLevel: (area: string) => `Pick a level for ${area} to keep its remark.`,
    rank: (phrase: string) => `A remark never says where a child stands in the class. Reword "${phrase}".`,
    couldntSave: "Couldn't save the card just now. Try again.",
    stale: "Someone saved this card after you opened it. Open it again to see what they saved, then make your changes.",
    couldntShare: "Couldn't share the cards just now. Try again.",
  },
} as const;
