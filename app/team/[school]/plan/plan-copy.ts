/**
 * The words of the week-two plan's page and the limits on what the owner
 * types there (A11), apart from plan-view.ts so the page's forms, which run
 * in the browser, take only these and none of the case's readers.
 */

import type { LibraryMark, OwnerAnswer } from "@/lib/adapting/plan";

export const PLAN_COPY = {
  title: "The week-two plan",
  back: "Back to the case file",
  toPlan: "The week-two plan",
  toPlanLead: "Make the plan the heads read from this case, check it, and record their go-ahead.",
  lead:
    "The one document the school's heads read at the start of week two: what Rahat will set up, how the school does things, where it said two things, and what Rahat does not do yet. Rahat makes it from the case by plain rules, and it never says who said what. You check it before the heads see it, then record their go-ahead.",
  noVersion: "No version of the plan has been made yet.",
  make: {
    title: "Make a new version",
    lead: "Rahat makes the plan from the case as it stands now, with the lines below. A version never changes once made: a change is the next version.",
    finance: "Who will be in Finance and can sign in",
    financeHint: "One name a line. The plan does not go to the heads without at least one.",
    access: "Who will be able to see what",
    accessHint: 'One change a line, in plain words: "Mr Verma in Accounts will be able to see every employee\'s payslip".',
    button: (n: number) => `Make version ${n}`,
    busy: "Making the plan…",
    done: (n: number) => `Version ${n} is made.`,
    changed: (n: number) => `The case has changed since version ${n} was made.`,
    unchanged: (n: number) => `Version ${n} is still what the case makes.`,
  },
  version: {
    heading: (n: number, day: string) => `Version ${n}, made on ${day}`,
    older: "Earlier versions",
    show: (n: number) => `Show version ${n}`,
    cannotShow: "Rahat can't show this version.",
    missingTitle: "What keeps this version from the heads",
    namesTitle: "Lines that hold the name of someone chosen",
    namesLead: "A name in a line can be set-up (\"Mrs Kapoor leads Science\"). Read each before the heads do, in case a line was written as who said it.",
    nameLine: (name: string, text: string) => `${name}: "${text}"`,
    ready: "Ready for your check.",
    checked: (day: string) => `You checked it on ${day}.`,
    goAhead: (day: string, from: string) => `The heads gave their go-ahead on ${day}: ${from}.`,
    check: "I have checked it",
    checking: "Saving…",
    takeBackCheck: "Take back my check",
    goAheadFrom: "Who gave the go-ahead",
    goAheadHint: 'In your words: "Mrs Kapoor and Mr Verma, at the meeting on 2 December".',
    recordGoAhead: "Record the heads' go-ahead",
    takeBackGoAhead: "Take back the go-ahead",
    openChoices: "The heads still have a choice to make in this version. Record their choices, then make the next version.",
    document: "The plan as the heads read it",
  },
  pdf: {
    download: "Download as PDF, for the school",
    downloadHint: "The plan as the principal and the school's other decision makers read it, to give their go-ahead on.",
    notChecked: "Check this version first: the school reads only what you have checked.",
    gone: "That version is not in this case file.",
    failed: "The PDF couldn't be made. Try again.",
    tooMany: "That's a lot of downloads at once. Wait a moment, then carry on.",
  },
  gaps: {
    title: "Your answer on what Rahat does not do yet",
    lead: "The plan tells the heads, for each of these, whether Rahat is building it for this school, building it for every school, or does not plan it. Built for this school, it is a part of Rahat switched on for them, ready for any later school that needs it.",
    none: "Nothing in the case needs this answer.",
    need: (why: string) => `Rahat would need: ${why}`,
    buildHere: "Building it for this school",
    build: "Building it for every school",
    notPlanned: "Not planned",
    answered: {
      build_for_this_school: "Your answer: Rahat is building this for this school.",
      build_for_every_school: "Your answer: Rahat is building this for every school.",
      not_planned: "Your answer: this is not planned.",
    } as Record<OwnerAnswer, string>,
    change: "Change the answer",
  },
  library: {
    lead: "Before your answer, check what Rahat already has: the code, the code graph, the shared memory and the product map. A module another school has switched on counts.",
    found: "What you found, or where you looked",
    foundHint: "In plain words, for whoever reads the case next.",
    built: "Rahat already does this",
    partlyBuilt: "Rahat does part of this",
    isNew: "Rahat has nothing like this",
    marked: {
      built: "Checked: Rahat already does this. Sort it again as something that fits.",
      partly_built: "Checked: Rahat does part of this.",
      new: "Checked: Rahat has nothing like this.",
    } as Record<LibraryMark, string>,
    change: "Change the check",
    takeBack: "Take the check back",
    cancel: "Cancel",
    where: "Where Rahat already has it",
    whereHint: "It becomes a finding that fits there, and the plan sets it up with the rest.",
    choosePlace: "Choose a place",
    sortAgain: "Sort it as something that fits",
  },
  choices: {
    title: "The heads' choices",
    lead: "Where the school said two things. The plan asks the heads to choose; record what they chose here.",
    none: "The school has not said two things anywhere in the case.",
    choose: "The heads chose this",
    chosen: (day: string) => `The heads chose this, recorded on ${day}.`,
    takeBack: "Take back the choice",
  },
  refusals: {
    gone: "That is no longer in this case file. Reload the page.",
    struck: "That finding was struck out. Reload the page.",
    notGap: "That finding is not something Rahat does not do yet.",
    notAccount: "That is not one of the things the school said here.",
    finance: "Write at most 20 names, each under 200 characters.",
    access: "Write at most 60 lines, each under 400 characters.",
    from: "Say who gave the go-ahead, in under 300 characters.",
    found: "Say what you found, or where you looked, in under 2,000 characters.",
    place: "Choose where in Rahat it already is.",
    unchecked: "Check what Rahat already has first.",
    sameAsLatest: (n: number) => `Nothing has changed since version ${n}.`,
    raced: "Another version was made at the same moment. Reload the page.",
    notLatest: "A newer version has been made since. Reload the page.",
    notReady: "This version is not ready: something still keeps it from the heads.",
    notChecked: "Check this version first.",
    hasGoAhead: "The heads' go-ahead is already recorded on a version. Take it back there first.",
    openChoices: "The heads still have a choice to make in this version.",
    cannotRead: "Rahat can't read this version.",
    applied: "This version stands applied to the school, so its go-ahead stays. Put the plan back first.",
  },
} as const;

/** The most names of people in Finance, and the most lines on who can see what, a version takes. */
export const FINANCE_MAX = 20;
export const FINANCE_CHARS = 200;
export const ACCESS_MAX = 60;
export const ACCESS_CHARS = 400;
export const GO_AHEAD_FROM_CHARS = 300;
/** The longest note of what the check of Rahat found, as the database keeps it. */
export const LIBRARY_FOUND_CHARS = 2000;
