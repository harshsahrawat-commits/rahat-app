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
    // A child's details confirmed each session and when the school asks (audit F-009 a, F-005 a).
    confirmHeading: "Confirmation",
    confirmHint: "Read every detail below. When they are all right, confirm them.",
    confirmHintChecks: (labels: string[]) =>
      `Check ${labels.join(", ")} and change what is wrong first. When every detail below is right, confirm them.`,
    checksHeading: "To check",
    /** What the official forms ask of every child and the family has not given: "Still empty: Gender, Category". */
    stillEmpty: (labels: string[]) => `Still empty: ${labels.join(", ")}`,
    confirmNow: "Confirm",
    askedFor: "Needed for: ",
    intro: "These are yours to keep right. A change applies when you save it, and the school sees it at once.",
    introAfterLastDay: "You can read these details. They can't be changed after the last day.",
    // child_record() gives a child's gender and category to these alone (20261225070000).
    categoryHint: "Boards and the government ask for gender and category. Only the child's family, the school's admin and the staff who admit children see both.",
    address: "Address",
    addressHint: "The family's address: the same on all your children's pages.",
    parents: "Parents",
    ownSignIn: "Changes their own details from their own sign-in.",
    health: "Health",
    // Every member of staff reads all four in the "In an emergency" box on the child's page (child_emergency_card(), Harsh, 14 December 2026).
    healthHint: "Every member of the school's staff sees these, so they can help in an emergency. The medical room may update them too.",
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
    apaarId: "APAAR ID",
    pen: "PEN",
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
    // A parent's own contact email (the families plan, reading 5; audit F-011 b).
    contactEmail: "Contact email",
    contactEmailHint: "Rahat emails you here. The school's office keeps the email you sign in with.",
    newEmail: "New email",
    newEmailHint: "Rahat emails a six-digit code to it. It becomes your contact email once you type the code here, and Rahat tells the address you sign in with.",
    sendCode: "Send code",
    sending: "Sending",
    codeSent: (email: string) => `Rahat emailed a six-digit code to ${email}. It works for 10 minutes.`,
    code: "Six-digit code",
    confirm: "Confirm",
    confirming: "Confirming",
    noContactEmail: "None: Rahat emails the address you sign in with.",
    removedContactEmail: (email: string) => `the contact email ${email}`,
    afterRemovingContactEmail: "Rahat will email the address you sign in with instead.",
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
    /** A notice its sender closed after its deadline before the family did it (should-have a46). */
    closed: "Closed",
  },
  fees: {
    /** A row in the side menu once a child's school keeps fees in Rahat (docs/fees.md, part 6). */
    menu: "Fees",
    heading: "Fees",
    intro: "Each child's fees month by month, head by head, as on a fee receipt. Pay the school directly from here, or at the office.",
    office: "The school takes fees at the office.",
    session: (name: string) => `Session ${name}`,
    month: "Month",
    head: "Fee head",
    due: "Due",
    paid: "Paid",
    waiting: "Waiting",
    owed: "Owed",
    dueOn: (day: string) => `Due ${day}`,
    states: { owed: "Owed", waiting: "Waiting for the school to confirm", paid: "Paid" },
    nothing: "Nothing is owed. Receipts are in each child's Documents.",
    pay: (amount: string) => `Pay ${amount}`,
    payAhead: "Pay ahead",
    payTitle: (name: string) => `Pay ${name}'s fees`,
    chooseMonths: "Months",
    /** Said under the form when I've paid is tapped with no month ticked. */
    noMonths: "Choose a month to pay.",
    tooMany: "That is too many months for one payment. Choose fewer.",
    total: (amount: string) => `Total ${amount}`,
    /** The Pay box's breakdown, head by head, of what the ticked months come to (Harsh, 22 December 2026). */
    breakdown: "What you pay",
    charge: "Charge",
    concession: "Concession",
    toPay: "To pay",
    totalLabel: "Total",
    breakdownHint: "Paid counts what you paid before and what waits for the school to confirm.",
    ways: { label: "Way to pay", upi: "UPI", bank: "Bank transfer" },
    upiHint: (note: string) => `Scan with any UPI app. The amount and the note ${note} are filled in.`,
    openApp: "Open app",
    upiTo: (name: string, id: string) => `To ${name} (${id})`,
    bankHint: (note: string) => `Pay the school's account from your bank, and write ${note} in the transfer's remarks so the school finds it.`,
    holder: "Account holder",
    account: "Account number",
    ifsc: "IFSC",
    bank: "Bank",
    noteLabel: "Note",
    noteLoading: "Making the note…",
    afterPaying: "After paying",
    reference: "Bank reference",
    referenceHint: "The UTR or reference number your app shows once the payment goes through.",
    paidOn: "Paid on",
    sent: "I've paid",
    sending: "Sending…",
    close: "Close",
    told: (note: string) => `Thank you. The school will confirm ${note} once it reaches its bank; the receipt then appears in Documents.`,
    claimsTitle: "Your payments",
    claimStates: {
      waiting: "Waiting for the school to confirm",
      confirmed: "Confirmed: the receipt is in Documents",
      not_received: "The school did not receive it. These months are owed again.",
    },
    claimLine: (amount: string, way: string, reference: string, day: string) => `${amount} by ${way}, reference ${reference}, paid ${day}`,
    schoolNote: (note: string) => `The school's note: ${note}`,
    /** The yearly fee certificate for income tax, a row for each year the family paid in (docs/fees.md, part 9; lib/fees/tax.ts). */
    tax: {
      heading: "Tax certificate",
      intro: "For a parent's income-tax return: the tuition fees the school received from April to March, with each receipt and who paid it.",
      get: "Get certificate",
      getting: "Making it…",
      download: "Download",
      made: (number: string) => `${number} is ready. It is in Documents too.`,
      counts: (amount: string) => `${amount} of what was paid counts.`,
      running: "The year is still running, so a certificate made now counts payments up to today.",
      issued: (number: string, total: string, day: string) => `${number} · ${total} · Issued ${day}`,
      soFar: (day: string) => `It counts payments up to ${day}. One for the whole year can be made after 31 March.`,
      changed: (number: string) => `${number} is out of date: something it says has changed. A new certificate replaces it.`,
      lapsed: (number: string) => `${number} is no longer valid: a payment it counted was returned or cancelled.`,
      emptied: (number: string) => `${number} is out of date: the fees it counted no longer count for income tax.`,
      heads: (heads: string) => `The school hasn't marked these fees for income tax yet: ${heads}. Ask its office, then get the certificate here.`,
      none: "Nothing paid in this year counts for income tax.",
      making: "Being printed. Open Fees again in two minutes.",
    },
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

  /** A child's homework (HomeworkSection.tsx); the lines under each piece are lib/homework/by-day.ts. */
  homework: {
    heading: "Homework",
    none: (first: string) => `Nothing is due. What ${first}'s teachers set shows here with the day it is due.`,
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
    /** Under each remark: "Written by Priya Sharma on 10 Dec 2026" (audit F-267: each remark with its date). */
    by: (name: string, day: string) => `Written by ${name} on ${day}`,
  },

  /** The house, clubs and teams a child is in (GroupsSection.tsx). */
  groups: {
    heading: "House, clubs and teams",
    kinds: { house: "House", club: "Club", team: "Team" },
    post: {
      captain: (first: string) => `${first} is captain.`,
      vice_captain: (first: string) => `${first} is vice-captain.`,
    },
    /** With the teachers' names, joined where it is drawn. */
    inCharge: (names: string) => `In charge: ${names}`,
    /** Their own house's alone (the owner, 22 December 2026). */
    points: (total: string) => `Points this year: ${total}`,
  },

  /** A child's visits to the medical room (MedicalRoomSection.tsx). */
  medicalRoom: {
    heading: "Medical room",
    /** Also said when the nurse kept a visit from the family, so it never claims there was none. */
    none: "No visits to show.",
    /** Over each visit: "22 Dec 2026, 10:40 am". */
    when: (day: string, time: string) => `${day}, ${time}`,
    given: (what: string) => `Given: ${what}`,
    keptBack: "The reason is not written here. Ask the school.",
    wrong: "Written by mistake.",
    by: (name: string) => `Written by ${name}`,
    all: "Show all",
  },

  /** Choosing one child's clubs while the school asks (ClubChoices.tsx; the owner, 22 December 2026), and the line on the child's page that leads there (GroupsSection.tsx). */
  clubs: {
    heading: (first: string) => `${first}'s clubs`,
    /** By how many choices the family gives: three, or as many as there are clubs on offer. */
    asks: [
      () => "",
      (first: string, day: string) => `Say by the end of ${day} if ${first} joins this club.`,
      (_first: string, day: string) => `Give a first and a second choice by the end of ${day}.`,
      (_first: string, day: string) => `Give a first, a second and a third choice by the end of ${day}.`,
    ],
    /** After it, how the places are given (whenClubsFill()). */
    whenFull: {
      draw: "If a club fills up, the children who chose are put in one random order, and each in turn gets the highest choice that still has a place.",
      turns: "If a club fills up, the children take turns: one who came late in the last draw comes early in this one, and each in turn gets the highest choice that still has a place.",
      first_come: "If a club fills up, children whose families chose first go first.",
      school: "The school decides which child gets a place in each club.",
    },
    /** After "first_come". A family asked again because a club it chose is gone keeps its turn (choose_clubs()). */
    losesTurn: "If you change your choices, your child goes behind those who chose before.",
    keepsTurn: "Your child keeps the same turn when you choose again now.",
    none: "The school isn't asking about clubs now.",
    /** The heading over the clubs, for a screen reader. */
    offered: "Clubs to choose from",
    learns: "What children learn",
    places: (n: number) => (n === 1 ? "1 place" : `${n} places`),
    ranks: ["First", "Second", "Third"],
    /** The one button when a single club is on offer. */
    join: "Choose",
    rankAria: (rank: string, club: string) => `${rank} choice: ${club}`,
    joinAria: (club: string) => `Choose ${club}`,
    yours: "Your choices",
    notYet: "Not chosen yet",
    noClub: "No club",
    noClubHint: (first: string) => `Tick this if ${first} joins none of these clubs this time.`,
    save: "Save",
    saving: "Saving…",
    unfinished: ["", "Choose the club, or tick No club.", "Give both choices, or tick No club.", "Give all three choices, or tick No club."],
    saved: (day: string) => `Saved. You can change it until the end of ${day}.`,
    chosenBy: (who: string, day: string) => `Chosen by ${who} on ${day}.`,
    /** On the child's page while the school asks. */
    asking: (day: string) => `Families choose clubs until the end of ${day}.`,
    chose: (names: string) => `Your family chose ${names}.`,
    choseNone: "Your family chose no club this time.",
    choose: "Choose clubs",
    change: "Change choices",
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
    /** A fee certificate for income tax that counted a payment since returned or cancelled (docs/fees.md, part 9). */
    lapsed: "No longer valid: a payment it counted was returned or cancelled. Get a new one from Fees.",
    replacedTag: "Replaced",
    download: "Download PDF",
  },
} as const;
