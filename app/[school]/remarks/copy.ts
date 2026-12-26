/**
 * The words of Remarks (app/[school]/remarks) and of its actions
 * (app/actions/remarks.ts), in one place: the picker that asks whose remarks
 * to write, a class's list with who has a remark, the write box with the
 * "About the child" panel, the Class teacher's list and Share, and the
 * Remarks part of a child's page and of Your Class (step 1's remarks flow;
 * the owner, 30 October 2026).
 *
 * "Class" is the everyday word a teacher uses for 8-B, as in Your Class and
 * Marks. Plain apostrophes, sentence case, no exclamation marks, English
 * only.
 */

import { istDayOf } from "@/lib/admissions/status-view";
import { formatDate } from "@/lib/dates";

/** The most a remark holds (remarks_body_check): about 300 words. */
export const REMARK_MAX = 2000;

/**
 * A brother or sister on the "About the child" panel, as remark_child_siblings()
 * answers: the Class today while at school, or, once they have left, the last
 * day and the reason the office recorded (#1250).
 */
export type Sibling = { name: string; label: string | null; leftOn: string | null; reason: string | null };

/** One row of remark_child_siblings() as the panel shows it: the last day and the reason travel with the name (#1250). */
export function siblingFromRow(row: { full_name: string; class_label: string | null; left_on: string | null; leaving_reason: string | null }): Sibling {
  return { name: row.full_name, label: row.class_label, leftOn: row.left_on, reason: row.leaving_reason };
}

const count = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n.toLocaleString("en-IN")} ${many}`);

export const REMARKS_COPY = {
  title: "Remarks",
  tabTitle: "Remarks — Rahat",
  question: "Whose remarks do you want to write?",
  yourClass: "Your Class",
  yourClassLabel: (label: string) => `${label} (your Class)`,
  yourClassHint: "Your remark about each child as a whole, what the subject teachers have written, and sharing them after the meeting.",
  yourTeaching: "Your teaching",
  yourTeachingHint: "A remark about each child for the subject you teach them.",
  nothing: "You don't teach a class or look after one today.",
  nothingHint: "You can still write a remark about a child from their page under Students.",
  written: (n: number, total: number) => `${n} of ${total} written`,
  back: "Remarks",

  /** A child's row: how many of the person's remarks are waiting for the meeting (several through the term, audit F-267). */
  status: { written: (n: number) => `${n.toLocaleString("en-IN")} written`, notYet: "Not written yet" },
  write: "Write",
  /** Opens the child's remark page to write another, beside those already written. */
  add: "Add",
  dash: "—",

  group: {
    tabTitle: (label: string) => `Remarks, ${label} — Rahat`,
    hint: "Remarks about each child for the next parent-teacher meeting, as many as you like through the term, each with the day you wrote it. You can change yours until the Class teacher shares them after the meeting.",
    none: "No children are in this class today.",
    columns: { roll: "Roll no.", child: "Child", remark: "Your remarks" },
  },

  section: {
    tabTitle: (label: string) => `Remarks, ${label} — Rahat`,
    title: (label: string) => `Remarks, ${label} (your Class)`,
    hint: "Your remarks about each child as a whole, and what each subject teacher has written. Everyone can change theirs until you share them.",
    none: "No children are in your Class today.",
    columns: { roll: "Roll no.", child: "Child", yours: "Your remarks", subjects: "Subject teachers" },
    subjectsWritten: (names: string) => `Written: ${names}`,
    subjectsNotYet: (names: string) => `Not yet: ${names}`,
    noSubjects: "None yet",
  },

  share: {
    heading: "After the parent-teacher meeting",
    ready: (remarks: number, children: number) =>
      `${count(remarks, "remark", "remarks")} about ${count(children, "child", "children")} ready to share.`,
    none: "No remarks are waiting to be shared.",
    cardsReady: (cards: number, term: string) =>
      `${count(cards, "report card", "report cards")} for ${term} issued and not yet shown to families.`,
    hint: "Share once the meeting is done. Every remark about the children of your Class is shared, whoever wrote it, and the next round starts empty. The term's issued report cards reach the families in the same tap.",
    button: "Share remarks",
    buttonWithCards: "Share remarks & cards",
    buttonCardsOnly: "Share cards",
    termLabel: "Term",
    termOption: (term: string, cards: number) => `${term} (${count(cards, "card", "cards")})`,
    question: (remarks: number) =>
      `Share ${count(remarks, "remark", "remarks")} with families? Once shared, these remarks can't be changed or taken back.`,
    questionWithCards: (remarks: number, cards: number, term: string) =>
      `Share ${count(remarks, "remark", "remarks")} and ${count(cards, "report card", "report cards")} for ${term} with families? Once shared, the remarks can't be changed or taken back, and the families keep the cards.`,
    questionCardsOnly: (cards: number, term: string) =>
      `Show ${count(cards, "report card", "report cards")} for ${term} to families? Once shown, they can't be taken back.`,
    later: (term: string) => `Report cards for ${term} issued later for children of your Class reach their families at once.`,
    confirm: "Share them",
    sharing: "Sharing…",
    cancel: "Cancel",
    done: (n: number) =>
      n === 0 ? "There was nothing left to share." : `${count(n, "remark", "remarks")} shared. They're kept as they are from now on, and the next round starts empty.`,
    doneWithCards: (remarks: number, cards: number, term: string) =>
      remarks === 0
        ? `${count(cards, "report card", "report cards")} for ${term} shown to families.`
        : `${count(remarks, "remark", "remarks")} and ${count(cards, "report card", "report cards")} for ${term} shared. The remarks are kept as they are from now on, and the next round starts empty.`,
  },

  writer: {
    tabTitle: (name: string) => `Remark about ${name} — Rahat`,
    title: (name: string) => `Remark about ${name}`,
    whole: "Overall",
    which: "Which remark",
    label: (first: string, subject: string | null) => (subject ? `Your ${subject} remark about ${first}` : `Your remark about ${first} as a whole`),
    hint: "Strengths, what to work on, and how home can help.",
    characters: (n: number) => `${n.toLocaleString("en-IN")} of ${REMARK_MAX.toLocaleString("en-IN")} characters`,
    keep: "You can change it until the Class teacher shares the meeting's remarks.",
    /** Over the person's remarks in this subject still waiting for the meeting (audit F-267). */
    yours: "Not shared yet",
    yoursHint: "Write as many as you like through the term. Each keeps the day you wrote it, and the family sees that day.",
    /** "Written 10 Dec 2026", the day as it was in India. */
    writtenOn: (iso: string) => `Written ${formatDate(istDayOf(iso))}`,
    /** Marks the remark open in the box, in place of its Change link. */
    changing: "Open below",
    /** Opens that remark in the box. */
    change: "Change",
    /** Leaves the remark being changed and opens an empty box for a new one. */
    fresh: "New remark",
    /** Beside Change or New remark when that box holds words she typed and has not saved (review of #1614). */
    waiting: "holds your unsaved words",
    /** Under the box when it opens with the words she left in it unsaved. */
    restored: "Your unsaved words are back in the box. Save to keep them.",
    /** Above the box over words she hadn't saved when their remark was shared, or stopped being hers to change (#1647). */
    letGo: "These words weren't saved before their remark was shared or stopped being yours to change, so they are not in it. Copy them if you still need them.",
    /** Puts those words away once she has them. */
    letGoDone: "Done",
    /** Under the box when she saved a new remark and stayed to see such words. */
    savedHere: "Your remark is saved. It's under Not shared yet.",
    save: "Save",
    saving: "Saving…",
    remove: "Delete",
    removeAria: "Delete this remark",
    removeWhat: "this remark",
    removeNote: "It hasn't been shared, so nobody else will see it again.",
    cancel: "Cancel",
    notYours: "You don't write remarks about this child.",
    notYoursHint: "A teacher writes remarks about the children they teach or look after.",
    backTo: { list: "List", child: "Child", yourClass: "Your Class", remarks: "Remarks" },
  },

  about: {
    heading: (first: string) => `About ${first}`,
    hint: "To jog your memory: the child compared only with themselves, never with other children.",
    results: "Results",
    resultsYours: "In the subjects you teach this child.",
    // The list is also empty when the school has taken "See marks" away from the writer for this child (#1570), so it never says that nothing is published.
    noResults: "No published results that you can see yet.",
    mark: (got: string, outOf: string) => `${got} of ${outOf}`,
    absent: "Absent",
    attendance: "Attendance this year",
    attendanceCounts: (c: { present: number; absent: number; onLeave: number }) =>
      `Present ${count(c.present, "day", "days")}, away ${count(c.absent, "day", "days")}, on leave ${count(c.onLeave, "day", "days")}.`,
    stretch: (from: string, to: string, days: number) => `Away ${formatDate(from)} to ${formatDate(to)} (${days} school days)`,
    noAttendance: "No register has been taken for this child this year yet.",
    earlier: "What you wrote before",
    noEarlier: "Nothing of yours has been shared about this child yet.",
    notes: "Your notes",
    notesHint: "Only you see these.",
    noNotes: (first: string) => `You haven't written any notes about ${first}.`,
    /** "Written 10 Dec 2026": several in one subject through the term each keep their day (audit F-267). */
    writtenOn: (iso: string) => `Written ${formatDate(istDayOf(iso))}`,
    /** The day as it was in India: a remark shared at 1 am belongs to that day, not the one before. */
    sharedOn: (iso: string) => `Shared ${formatDate(istDayOf(iso))}`,
    family: "Brothers and sisters",
    /**
     * One brother or sister: at school, the name and the Class today; once they
     * have left, the last day and the reason the office recorded, as "Riya
     * Sharma, left on 31 Mar 2026: Passed Class XII" (Harsh, 8 December 2026, #1250).
     */
    sibling: (s: Sibling) =>
      s.leftOn ? `${s.name}, left on ${formatDate(s.leftOn)}${s.reason ? `: ${s.reason}` : ""}` : s.label ? `${s.name}, ${s.label}` : s.name,
  },

  child: {
    heading: "Remarks",
    write: "Write remark",
    open: "Not shared yet",
    openHint: "For the next parent-teacher meeting. Only the writer and the Class teacher see these until they're shared.",
    sharedOn: (iso: string) => `Shared after the meeting, ${formatDate(istDayOf(iso))}`,
    whole: "About the child as a whole",
    by: (name: string, subject: string | null) => (subject ? `${name}, ${subject}` : name),
    /** "10 Dec 2026": the day the remark was written, as it was in India (audit F-267). */
    writtenOn: (iso: string) => formatDate(istDayOf(iso)),
    change: "Change",
    none: "No remarks yet.",
  },

  yourClassPart: {
    heading: "Remarks",
    hint: "For the next parent-teacher meeting.",
    yours: (mine: number, total: number) => `Your remark about the child as a whole: ${mine} of ${total} written`,
    others: (n: number) => `From subject teachers: ${count(n, "remark", "remarks")} so far`,
    open: "Open remarks",
  },

  refusals: {
    signIn: "Sign in again.",
    tryAgain: "Couldn't reach Rahat just now. Try again.",
    notYours: "You don't write remarks about this child.",
    notYourRemark: "This isn't a remark you wrote, or it has been deleted. Open the list again.",
    empty: "Write the remark first.",
    tooLong: `A remark is up to ${REMARK_MAX.toLocaleString("en-IN")} characters. Shorten it a little.`,
    rank: (phrase: string) => `A remark never says where a child stands in the class. Reword "${phrase}".`,
    subject: "You don't teach this child that subject today.",
    shared: "This remark has been shared, so it can't be changed or deleted.",
    notClassTeacher: "Only the Class teacher of this class shares its remarks.",
    cardTerm: "This term isn't one of the current session's. Reload the page.",
    couldntSave: "Couldn't save just now. Try again.",
    /**
     * A Save sent again with other words after the first one's answer was lost: Rahat had saved the first words (#1638). The
     * words stay in the box for her to choose (part 56's review of #1763); the remark may have been shared since, with no
     * Change (its second reading).
     */
    savedBefore: "Your earlier Save already wrote this remark, so these words weren't saved. Save again to keep them as a new remark or, while that remark isn't shared yet, copy them into it with Change.",
  },
} as const;
