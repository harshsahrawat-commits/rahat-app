/**
 * The words of Marks (app/[school]/marks) and of its actions
 * (app/actions/marks.ts), in one place: the picker that asks which class's
 * marks to see or edit, a group's tests, adding a test, the mark sheet,
 * Publish and Share (step 1's marks flow; the owner, 29 October 2026).
 *
 * "Class" is the everyday word a teacher uses for 8-B, as the owner wrote it
 * ("Which class's marks do you want to see or edit?"), not the school's word
 * for a year of school. Plain apostrophes, sentence case, no exclamation
 * marks, English only.
 */

import { formatDate } from "@/lib/dates";
import { readyToPublish, type SheetCounts } from "@/lib/marks/sheet";

export const MARKS_COPY = {
  title: "Marks",
  tabTitle: "Marks — Rahat",
  question: "Which class's marks do you want to see or edit?",
  yourTeaching: "Your teaching",
  yourTeachingHint: "Add tests, enter marks, publish them and share them with parents.",
  resultsYouSee: "Results you can see",
  resultsYouSeeHint: "Every subject's published tests.",
  nothing: "No class's marks are yours to see or edit.",
  nothingHint: "If that's wrong, ask the admin to update it in School set-up.",
  /** For the admin, who would otherwise be told to ask the admin (#1386): who teaches what is set in School set-up. */
  nothingAdmin: { before: "Change this in ", link: "School set-up", after: "." },
  testsCount: (n: number) => (n === 0 ? "No tests yet" : n === 1 ? "1 test" : `${n} tests`),

  back: "Marks",
  group: {
    tabTitle: (label: string) => `Marks, ${label} — Rahat`,
    tests: "Tests",
    none: "No tests yet. Add the first one below.",
    columns: { test: "Test", heldOn: "Held on", outOf: "Out of", dueBy: "Marks due by", stands: "Where it stands" },
    addHeading: "Add test",
  },

  state: {
    working: (c: SheetCounts) =>
      c.total === 0
        ? c.elsewhere
          ? "You enter none of its marks"
          : "No children yet"
        : readyToPublish(c)
          ? c.elsewhere
            ? "Every child you enter marks for has one"
            : "Every child has a mark: ready to publish"
          : `Marks being entered: ${c.total - c.missing} of ${c.total}`,
    published: "Published",
    shared: "Shared with parents",
  },

  form: {
    name: "Name",
    nameHint: "As your school calls it: Unit Test 1, PT-1, Half-Yearly.",
    namePlaceholder: "Unit Test 1",
    outOf: "Out of",
    heldOn: "Held on",
    dueBy: "Marks due",
    dueByHint: "The date your principal gave. If none was given, the date set for the exam week the test is in; otherwise a week after the test, or the next school day if that is a holiday.",
    term: "Term",
    noTerm: "No term",
    part: "Part of assessment",
    noPart: "None",
    optional: "Optional",
    also: "Also add it for",
    alsoHint: "Each class gets its own copy, published and shared on its own.",
    add: "Add test",
    adding: "Adding…",
    save: "Save changes",
    saving: "Saving…",
    change: "Edit test",
    cancel: "Cancel",
    saved: "Saved.",
  },

  test: {
    tabTitle: (name: string, label: string) => `${name}, ${label} — Rahat`,
    facts: (f: { label: string; heldOn: string | null; outOf: string; dueBy: string | null }) =>
      [
        f.label,
        f.heldOn ? `Held on ${formatDate(f.heldOn)}` : null,
        `Out of ${f.outOf}`,
        f.dueBy ? `Marks due by ${formatDate(f.dueBy)}` : null,
      ]
        .filter(Boolean)
        .join(" · "),
    counts: (c: SheetCounts) =>
      [
        `${c.marked} marked`,
        c.absent > 0 ? `${c.absent} absent` : null,
        c.missing > 0 ? `${c.missing} still to do` : c.elsewhere ? "everyone listed done" : "everyone done",
      ]
        .filter(Boolean)
        .join(" · "),
    average: (avg: string, outOf: string) => `Class average: ${avg} out of ${outOf}`,
    averageLater: "The class average shows once 5 marks are in.",
    noChildren: "No children were in this class on the day of the test.",
    /** Children the school has someone else enter the marks of, or see (#1672). */
    notListed: (n: number, o: { enters: boolean; publishes: boolean }) =>
      [
        `${n === 1 ? "1 child of this class isn't" : `${n} children of this class aren't`} listed, because you don't ${o.enters ? "enter" : "see"} their marks.`,
        "If that's wrong, ask the admin to update it in School set-up.",
        o.enters && o.publishes ? "If they have no mark when you publish the test, they stay blank." : null,
      ]
        .filter(Boolean)
        .join(" "),
    frozen: "Published: the marks can't be changed. To correct one, unpublish the test first.",
    readOnly: "Only the teachers of this class change its marks.",
  },

  sheet: {
    roll: "Roll",
    name: "Name",
    mark: "Mark",
    markLabel: (name: string, outOf: string) => `Mark for ${name}, out of ${outOf}`,
    absent: "Absent",
    absentLabel: (name: string) => `${name} was absent`,
    none: "—",
    // A child with no mark on a published test (Harsh, 22 December 2026, audit F-268): never a zero.
    noMark: "No mark yet",
    note: {
      add: "Add note",
      edit: "Change note",
      label: (name: string) => `Note for ${name}`,
      placeholder: "Left the last question",
      hint: "Only you see it.",
      save: "Save note",
      saving: "Saving…",
      cancel: "Cancel",
      saved: "Note saved.",
      cleared: "Note removed.",
    },
  },

  release: {
    publish: "Publish",
    publishing: "Publishing…",
    publishHint:
      "Once published, the marks are frozen, and the Class teacher, the principal and the others who see published marks can see them. Parents can't, until you share it with them.",
    notReady: (missing: number) =>
      missing === 1
        ? "1 child has no mark yet. You can still publish: they stay blank, and out of the class average."
        : `${missing} children have no mark yet. You can still publish: they stay blank, and out of the class average.`,
    // Publish with gaps asks first (Harsh, 22 December 2026, audit F-268, pick b).
    gaps: (missing: number) => (missing === 1 ? "1 child has no mark. Publish anyway?" : `${missing} children have no mark. Publish anyway?`),
    anyway: "Publish anyway",
    // The open question once the last blank is filled (#1757). Whether the children who aren't listed have a mark isn't known here (#1672).
    noGaps: (elsewhere: number) => (elsewhere > 0 ? "Every child listed has a mark." : "No child is left without a mark."),
    // A box holds a value that is not a mark, so Publish would go without what the teacher typed (#1782).
    boxRefused: (child: string) => `Not published. ${child}'s mark was not taken: correct it first.`,
    back: "Back",
    // A test never published can be deleted, its marks with it (Harsh, 22 December 2026, audit F-268, pick c).
    delete: "Delete",
    deleteAria: (name: string) => `Delete ${name}`,
    // The shared box (components/app/ConfirmDelete.tsx) reads "You are about to delete Unit test 6." and asks
    // "Do you still want to delete it?"; this line says what goes with the test.
    deleteNote: (marks: number, elsewhere = 0) => {
      // Children who aren't listed (#1672) lose their marks too, and whether they have any isn't known here.
      const theirs = elsewhere === 1 ? "any mark of the child who isn't listed" : `any marks of the ${elsewhere} children who aren't listed`;
      if (elsewhere > 0) {
        return marks === 0
          ? `${theirs[0]!.toUpperCase()}${theirs.slice(1)} ${elsewhere === 1 ? "goes" : "go"} with it, for good.`
          : `The ${marks === 1 ? "1 mark listed here goes" : `${marks} marks listed here go`} with it, for good, and so ${elsewhere === 1 ? "does" : "do"} ${theirs}.`;
      }
      return marks === 0 ? "It has no marks yet." : marks === 1 ? "Its 1 mark goes with it, for good." : `Its ${marks} marks go with it, for good.`;
    },
    deleteConfirm: "Delete forever",
    deleting: "Deleting…",
    share: "Share marks",
    sharing: "Sharing…",
    shareHint: "Each family sees their own child's mark, with the class average once 5 marks are in.",
    unpublish: "Unpublish",
    unpublishing: "Unpublishing…",
    unpublishHint: "Everyone else, parents included, stops seeing the test until you publish it again.",
    unshare: "Stop sharing",
    unsharing: "Stopping…",
    again: "Publish & share",
    againHint: "Parents saw this test before. Its families see the corrected marks, with \"Corrected on\" beside any mark that changed.",
    history: "What happened",
    step: {
      published: (who: string | null, when: string) => (who ? `Published by ${who}, ${when}` : `Published, ${when}`),
      unpublished: (who: string | null, when: string) => (who ? `Unpublished by ${who}, ${when}` : `Unpublished, ${when}`),
      shared: (who: string | null, when: string) => (who ? `Shared with parents by ${who}, ${when}` : `Shared with parents, ${when}`),
      unshared: (who: string | null, when: string) =>
        who ? `Stopped sharing with parents by ${who}, ${when}` : `Stopped sharing with parents, ${when}`,
    },
  },

  results: {
    heading: "Results",
    tabTitle: (label: string) => `Results, ${label} — Rahat`,
    hint: "Every subject's published tests. A test shows here once its teacher publishes it.",
    noneYet: "No tests have been published for this class yet.",
    noChildren: "No children are in this class today.",
    roll: "Roll",
    name: "Name",
    outOf: (outOf: string) => `out of ${outOf}`,
    average: "Class average",
    averageLater: "After 5 marks",
    absent: "Absent",
    dash: "—",
    // A child of the test with no mark: never a zero (Harsh, 22 December 2026, audit F-268).
    noMark: "No mark yet",
    childHeading: "Marks",
    childColumns: { subject: "Subject", test: "Test", heldOn: "Held on", mark: "Mark", average: "Class average" },
    markOutOf: (mark: string, outOf: string) => `${mark} out of ${outOf}`,
  },

  // Speaking marks onto the sheet (voice V3, docs/voice.md). Rahat never talks
  // back: what it heard and did is written here, beside the sheet.
  speak: {
    button: "Speak marks",
    hint: 'Say a name and the mark, like "Aarav Sharma forty-two". Say "roll order" to go down the list, and "undo" to take one back.',
    recent: "What Rahat heard",
    heard: (words: string) => `Heard: "${words}"`,
    saved: (name: string, mark: string) => `${name}: ${mark}`,
    which: (heard: string) => `Which child is "${heard}"? Choose, or say the full name and the mark again.`,
    didYouMean: (name: string, heard: string) => `Did you mean ${name}? Rahat heard "${heard}".`,
    pick: (name: string, roll: string | null) => (roll ? `${name}, roll ${roll}` : name),
    /** A name that is, or may be, a child's of the class whose marks the school has someone else enter (#1672). */
    notYours: (names: string[]) => `You don't enter ${names.map((n) => `${n}'s`).join(" or ")} marks.`,
    notYoursSaved: (names: string[]): string => `Nothing was saved. ${MARKS_COPY.speak.notYours(names)}`,
    /** A question about a name, with those it may mean whose marks she doesn't enter: they have no button, and this says why. */
    asked: (question: string, notYours: string[]): string => (notYours.length > 0 ? `${question} ${MARKS_COPY.speak.notYours(notYours)}` : question),
    notOnSheet: (heard: string) => `No child on this sheet matches "${heard}". Say the name again.`,
    refused: (name: string, why: string) => `${name}: ${why}`,
    notWhole: (mark: string) => `Didn't catch the whole mark in "${mark}". Say the name and the mark again.`,
    unclear: (heard: string) => `Didn't catch whose mark "${heard}" is. Say the name and the mark.`,
    undone: (name: string) => `Took back ${name}'s mark.`,
    cleared: "Cleared that.",
    nothingToUndo: "There's no spoken mark to take back.",
    rollOrder: "Going in roll order.",
    next: "Next",
    nextIs: (name: string) => `Next in roll order: ${name}.`,
    allDone: "Every child in roll order has a mark.",
    rollOrderStopped: 'Roll order has stopped, because a child is no longer on this sheet. Say "roll order" to start it again.',
    notSaved: (name: string, why: string) => `${name}'s mark wasn't saved. ${why}`,
  },

  refusals: {
    signIn: "Sign in again.",
    tryAgain: "Couldn't reach Rahat just now. Try again.",
    notYours: "Only the teachers of this class add its tests and change its marks.",
    noName: "Give the test a name.",
    nameTooLong: "Keep the name under 80 characters.",
    badOutOf: "Write what the test is out of, as a number above 0.",
    badDate: "That date doesn't look right.",
    noDate: "Write the day the test was held.",
    outsideSession: "The test has to be held inside the class's session.",
    dueBeforeTest: "Marks can't be due before the test is held.",
    badTerm: "Choose one of the session's terms.",
    badPart: "Choose a part of assessment from the list.",
    notANumber: "Write the mark as a number, or press Absent.",
    negative: "A mark can't be below 0.",
    overMax: (outOf: string) => `The mark can't be above ${outOf}.`,
    tooPrecise: "Use at most two decimals, like 21.5.",
    notInClass: "That child wasn't in this class on the day of the test.",
    maxBelowMark: "A mark already given is above that. Change that mark first.",
    dateStrandsMarks: "A child with a mark wasn't in this class on that day.",
    wasPublished: "This test was published once, so it stays. Correct its marks instead.",
    // Publish found blanks the page had not asked about: the page asks again with this number (audit F-268).
    gapsChanged: (missing: number) =>
      missing === 1 ? "1 child has no mark. Publish anyway?" : `${missing} children have no mark. Publish anyway?`,
    published: "The test is published. Unpublish it to correct it.",
    notPublished: "Publish the test before sharing it with parents.",
    markFirst: "Give a mark or Absent first, then add a note.",
    noteTooLong: "Keep the note under 500 characters.",
    couldntSave: "Couldn't save. Try again.",
  },
} as const;
