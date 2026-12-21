/**
 * Every word the parent surface says.
 *
 * Collected in one object for one reason: it is the only way voice becomes
 * checkable. `parent-view.test.ts` walks this object and fails on an
 * exclamation mark or an emoji — both on the brand no-list — which a review
 * pass over eight components would eventually miss.
 *
 * Two strings are quoted verbatim from the rulings and are asserted word for
 * word in that test: the empty state, and what a denial costs (the owner's
 * wording of 23 September 2026, issue #108). They are not paraphrasable.
 *
 * WHAT IS DELIBERATELY NOT HERE: anything the /api/parent/* endpoints
 * already say. A refusal, a rate limit and a couldn't-load are written once, on
 * the route, and travel to the parent unrewritten — a second copy here would be
 * free to drift from the one that actually ships.
 *
 * Values are plain strings, never functions, so the walk can reach all of them.
 * A sentence that needs a school's name is split at the seam and joined in JSX.
 */
export const PARENT_COPY = {
  /** The name at the foot of the side menu when a parent's sign-in has no email (a phone sign-in). */
  menuName: "Your account",
  signOut: "Sign out",

  loading: "One moment.",

  failed: {
    heading: "Couldn't load",
    /** Over a page whose address isn't the family's, with the endpoint's own words beneath (#419). */
    notYours: "Not on your list",
    retry: "Try again",
  },

  empty: {
    heading: "Nothing linked yet",
    body: "This sign-in isn't linked to a child yet. Ask your school's office.",
  },

  /** Stage 1 — the school. Rendered as "<invited> <school name>." */
  school: {
    invited: "You've been invited as a parent at",
    question: "Is this your child's school?",
    yes: "Correct",
    no: "Not right",
  },

  /** Stage 2 — the children. Name and class only; never a date of birth. */
  children: {
    heading: "Confirm children",
    body: "The school linked these children to your email address. Confirm each one that belongs to your family.",
    confirm: "My child",
    saving: "Saving…",
    no: "Not mine",
  },

  /**
   * The one dialog. A no at either stage arrives here first. It asks the parent
   * to tell the office themselves too: the office sees the answer on the
   * child's record and the application's page, where it corrects the email
   * (docs/admissions.md, steps 9 and 9a), but only a call says what the right
   * address is.
   */
  dialog: {
    heading: "This isn't your family?",
    body: "You won't see anything about this family. Please tell the school's office, so they can correct the email they have for you.",
    confirm: "Not mine",
    cancel: "Go back",
  },

  /**
   * A child who has left the school (docs/leaving-plan.md, Part 8). Rendered
   * as "<lastDayWas><date>." then "<readUntil><date><readUntilEnd>".
   */
  left: {
    lastDayWas: "Last day at the school: ",
    readUntil: "You can read these pages and documents, and write to the office and the principal, until ",
    readUntilEnd: ". After that they close, and the school keeps its records.",
  },

  family: {
    heading: "Your children",
    /** The way out of a child's page that would not open. */
    home: "Children",
    details: "Details",
  },

  /**
   * A child's details on the family's page (the families-own-details plan,
   * P2): the family changes them, a change applies when it is saved, and the
   * page keeps who changed what (audit F-004, F-007, F-008, F-010).
   */
  childDetails: {
    intro: "These are yours to keep right. A change applies when you save it, and the school sees it at once.",
    introAfterLastDay: "You can read these details. They can't be changed after the last day.",
    address: "Address",
    addressHint: "The family's address: the same on all your children's pages.",
    parents: "Parents",
    ownSignIn: "Changes their own details from their own sign-in.",
    health: "Health",
    healthHint: "Your child's teachers and the school's medical room see these, and the medical room may update them too.",
    emergency: "Emergency contacts",
    emergencyHint: "Up to two people other than the parents the school can call.",
    emergencyName: "Name",
    emergencyRelation: "Relation",
    emergencyPhone: "Phone",
    who: "Who is this?",
    whoHint: "So the record says who made each change.",
    savingAs: "Saving as ",
    changes: "Changes",
    noChanges: "No changes yet.",
    was: "Was ",
    removed: "Removed",
    admissionNo: "Admission number",
    school: "School",
    schoolKeeps: "The school keeps these.",
    change: "Change",
    add: "Add",
    remove: "Remove",
    save: "Save",
    saving: "Saving",
    cancel: "Cancel",
    switchWho: "Switch",
    showAll: "Show all",
  },

  /**
   * The school's welcome guide (docs/admissions.md, step 11): what the school's
   * admin wrote, with each child's Class teacher and book list. Rendered as
   * "<welcomeTo> <school name>." when the family has one school.
   */
  /** The family's notices from the last year (#448; the owner's choice (a), 31 October 2026). */
  /** My memory: the parent's own diary at each school (the memory plan, pull request 5; decision 5). */
  memory: {
    menu: "My memory",
    heading: "My memory",
    intro: "Notes for yourself about your children and the school, child by child. Only you read them: not the school, not the teachers.",
    writeHeading: "Write note",
    boxLabel: "Your note",
    privateHint: "Only you read it: not the school, not the teachers.",
    about: "About",
    aboutNothing: "General",
    save: "Save note",
    listHeading: "By child",
    none: "You haven't written a note yet.",
    notAboutChild: "Not about a child",
    noLongerLinked: "A child no longer linked to you",
    noLongerLinkedCard: "Children no longer linked to you",
    preferencesHeading: "What I prefer",
    preferencesLead: "Only you read these: the school doesn't.",
    preferencesNone: "Nothing here yet.",
    addPreference: "Add preference",
    addPreferenceSave: "Add",
  },

  notices: {
    menu: "Notices",
    heading: "Notices",
    intro: "What the school has sent your family in the last year, newest first. Open one to read it.",
    none: "The school hasn't sent your family a notice in the last year.",
    withdrawn: "Withdrawn",
  },
  calendar: {
    /** One row and one page, with two tabs (the My calendar plan, question 3, answer (a)). */
    menu: "Calendar",
    heading: "Calendar",
    tabs: { label: "Which calendar", mine: "My calendar", school: "School calendar" },
    intro: "The holidays, exams, PTMs and events of your children's Classes, as the school has set them.",
    week: "Monday to Friday are school days, Sunday is not.",
    /** Before the Saturdays the school opens: "Saturdays: second and fourth Saturdays off" (lib/calendar/words.ts). */
    saturdays: "Saturdays:",
    /** After a child's name. */
    notSetUp: "'s school hasn't set up its calendar yet. Until it does, every day but Sunday is a school day.",
    comingUp: "Coming up",
    comingUpHint: "The next 30 days.",
    nothingSoon: "Nothing in the next 30 days.",
    /** When no child's school has set up its calendar: "nothing" would sound like no holidays. */
    nothingSoonNotSet: "No days are listed yet, because the school hasn't set up its calendar.",
    months: "Month by month",
    nothing: "Nothing on the calendar yet.",
    /** Before the children a day is for: "For Riya Sharma". */
    forChildren: "For",
  },
  guide: {
    menu: "Welcome guide",
    heading: "Welcome guides",
    welcomeTo: "Welcome to",
    intro: "What your school wants every new family to know, and the books for your child's Class.",
    parts: {
      timings: "School timings",
      firstDay: "First day",
      uniform: "Uniform",
      contacts: "Contacts",
    },
    notWritten: "The school hasn't written its welcome guide yet. Its office can tell you the timings and where to buy the uniform.",
    classTeacher: "Class teacher",
    bookList: "Book list",
    uploaded: "Uploaded",
    noBookList: "No book list here yet. The school adds it when it's ready.",
    open: "Open",
    openPage: "Open page",
    linksNote: "Each link works for ten minutes. Reload the page for new ones.",
    linksFailed: "Couldn't make the links to the book list just now. Reload the page.",
    /** Joined after the child's name: "Aarav's page". */
    childsPage: "'s page",
  },

  /**
   * The register. Sentences that carry a number are split at the seam and
   * joined in JSX: "In school on 46 of the 50 days marked."
   */
  attendance: {
    heading: "Attendance",
    none: "Nothing marked yet. Attendance shows here as soon as the teacher marks it.",
    inSchoolOn: "In school on",
    ofThe: "of the",
    daysMarked: "days marked.",
    /** When exactly one day has been marked, so the sentence still reads right. */
    onlyDayMarked: "In school on the one day marked.",
    onlyDayMissed: "Not in school on the one day marked.",
    /** Beside each month: "18 of 20 days in school". */
    of: "of",
    daysInSchool: "days in school",
    year: "School year",
    earlier: "Earlier months",
    /** The register's key. Both kinds of leave share one mark; the list names which. */
    onLeave: "On leave",
    recent: "Recent absences",
    noAbsences: "No absences marked.",
    /** What a mark in the register means. Also the words a screen reader hears. */
    status: {
      present: "In school",
      absent: "Absent",
      approvedLeave: "Approved leave",
      medicalLeave: "Medical leave",
      unmarked: "Not marked",
    },
    /** Column heads of the register, Monday first, as a school week runs. */
    weekdays: {
      mon: "Mo",
      tue: "Tu",
      wed: "We",
      thu: "Th",
      fri: "Fr",
      sat: "Sa",
      sun: "Su",
    },
  },

  /** A child's results (ResultsSection.tsx, results-view.ts). */
  results: {
    heading: "Results",
    none: "Nothing shared yet. Each test shows here once the teacher shares it with you.",
    session: "Session",
    everySession: "Every session",
    /** Under the heading: how to read the charts. */
    hint: "Each dot is one test, as a percentage of its full marks. The grey line is the class average, shown once five children have a mark. A ring below a chart means your child was absent for that test.",
    classAverage: "Class average",
    absent: "Absent",
    dash: "—",
    averageLater: "After 5 marks",
    /** "Latest: 21 out of 25 (84%) in Unit test 2". */
    latest: (mark: string, percent: number, test: string) => `Latest: ${mark} (${percent}%) in ${test}`,
    trend: {
      up: (percent: number) => `, up from ${percent}% in the test before.`,
      down: (percent: number) => `, down from ${percent}% in the test before.`,
      same: (percent: number) => `, the same ${percent}% as the test before.`,
      first: ".",
    },
    /** "Across these 4 tests: 78%. Class average: 71%." */
    across: (count: number, percent: number) => `Across ${count === 1 ? "this test" : `these ${count} tests`}: ${percent}%.`,
    classAcross: (percent: number) => `Class average: ${percent}%.`,
    allAbsent: "Absent for every test shown.",
    /** The chart's hover and focus. */
    point: (mark: string, percent: number) => `${mark} · ${percent}%`,
    /** What a screen reader hears for one test on a chart. */
    pointLabel: (p: { test: string; day: string; mark: string; average: string | null }) =>
      `${p.test}, ${p.day}: ${p.mark}${p.average ? `. Class average ${p.average}` : ""}`,
    chartLabel: (subject: string) => `${subject}: your child's percentage in each test, with the class average`,
    list: {
      heading: "Every test",
      heldOn: "Held on",
      test: "Test",
      mark: "Mark",
      average: "Class average",
      shared: "Shared with you",
      corrected: (day: string) => `Corrected on ${day}`,
    },
  },

  /** A child's remarks (RemarksSection.tsx, remarks-view.ts). */
  remarks: {
    heading: "Remarks",
    hint: "What your child's teachers wrote for the parent-teacher meeting. The Class teacher shares them after the meeting, and they stay here for good.",
    none: "Nothing shared yet. Your child's teachers' remarks show here once the Class teacher shares them after the parent-teacher meeting.",
    /** Over each meeting's remarks: "Shared after the parent-teacher meeting, 21 Nov 2026". */
    meeting: (day: string) => `Shared after the parent-teacher meeting, ${day}`,
    /** Over the remark about the child as a whole, where a subject remark names its subject. */
    whole: (first: string) => `About ${first} as a whole`,
    /** Under each remark. */
    by: (name: string) => `Written by ${name}`,
  },

  /** A child's documents (DocumentsSection.tsx, documents-view.ts; the documents' core, pull request 10, part c). */
  documents: {
    heading: "Documents",
    hint: "What the school issued for your child, the newest first. A corrected document keeps its earlier copy below it.",
    none: (first: string) => `Nothing yet. Certificates and letters the school issues for ${first} show here.`,
    /** Under each document's title: "DPS/CT/2026-27/0001 · Issued 3 Nov 2026". */
    line: (number: string, day: string) => `${number} · Issued ${day}`,
    replaces: (number: string) => `Corrects ${number}.`,
    replacedBy: (number: string) => `Replaced by ${number}. Use the newer copy.`,
    replacedTag: "Replaced",
    download: "Download PDF",
  },
} as const;
