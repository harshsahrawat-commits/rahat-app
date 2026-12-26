/**
 * The words the admin's set-up area shares across its pages: the menu, the
 * Overview, tab titles, and the plain-words refusals every action can return.
 * Each area's own page keeps its words beside it (session/copy.ts and so on);
 * copy.test.ts reads them all, under every choice of the school's words.
 *
 * Plain apostrophes, sentence case, no exclamation marks. Class and Section
 * carry capitals because they are the school's terms (part 1), and they come
 * from lib/terms.ts, so a school that says Grade or Division sees its own word.
 */

import type { Terms } from "@/lib/terms";

export type SetUpArea = {
  /** The last part of the address: /<school>/admin/<slug>. */
  slug: string;
  title: string;
  /** One line saying what the admin will set up here. */
  summary: string;
  /** Built, or still "Not ready yet". Every area is built since step 4b; the flag stays for the next one. */
  ready: boolean;
};

/** One group of School set-up: a heading over the areas that belong together. */
export type SetUpGroup = {
  /** The heading on the Overview and in School set-up's own menu. */
  title: string;
  areas: readonly SetUpArea[];
};

/**
 * School set-up in five groups, so the admin finds each area by what it is
 * about (audit F-254: the admin's screens are not adaptive, so Rahat arranges
 * everything for them to find easily; F-256: arrange the set-up pages
 * thoroughly, in simple terms). The group names and which area sits in which
 * group live here and nowhere else: the Overview, the menu and the step
 * numbers all follow this list, so a change of mind is one edit. Leave sits
 * with the staff it is for, as step 7: it needs nothing from Who teaches
 * what or the Timetable (its approvers are given on the Staff page, step 5).
 * Clubs, houses and teams opens Your school: the groups a child belongs to
 * across the whole school, put in the charge of staff who are added first.
 */
export function setUpGroups(t: Terms): readonly SetUpGroup[] {
  const area = areasBySlug(t);
  return [
    { title: "School year", areas: [area.session, area.calendar] },
    { title: t.Classes, areas: [area.classes, area.subjects] },
    { title: "Your staff", areas: [area.staff, area.departments, area.leave] },
    { title: "Teaching", areas: [area.teaching, area.timetable, area.attendance] },
    { title: "Your school", areas: [area.clubs, area.settings, area.documents, area.guide] },
  ];
}

/** The set-up areas, in the order a school is set up: the groups' order, which gives each its step number. */
export function setUpAreas(t: Terms): readonly SetUpArea[] {
  return setUpGroups(t).flatMap((g) => g.areas);
}

type AreaSlug =
  | "session"
  | "calendar"
  | "classes"
  | "subjects"
  | "staff"
  | "departments"
  | "clubs"
  | "teaching"
  | "timetable"
  | "leave"
  | "attendance"
  | "settings"
  | "documents"
  | "guide";

/** Every area's words, by its address. Where each one shows is setUpGroups' choice. */
function areasBySlug(t: Terms): Record<AreaSlug, SetUpArea> {
  const list: (SetUpArea & { slug: AreaSlug })[] = [
    {
      slug: "session",
      title: "Session and terms",
      summary: "Your academic session, such as 2026-27, its dates, and its terms.",
      ready: true,
    },
    {
      slug: "calendar",
      title: "Calendar",
      summary: "Each session's school days: which Saturdays you open, your holidays and breaks, exam weeks, PTMs and events.",
      ready: true,
    },
    {
      slug: "classes",
      title: `${t.Classes} and ${t.Sections}`,
      summary: `Your ${t.Classes} in the order your school runs them, from Nursery to ${t.Class} XII or however you name them, and each session's ${t.Sections}.`,
      ready: true,
    },
    {
      slug: "subjects",
      title: "Subjects",
      summary: `The subjects your school teaches, and which are taught in each ${t.Class}: to the whole ${t.Section}, or chosen by each child.`,
      ready: true,
    },
    {
      slug: "staff",
      title: "Staff",
      summary: "Everyone who works at your school: their post title, their kind of account in Rahat, and when they joined.",
      ready: true,
    },
    {
      slug: "departments",
      title: "Departments",
      summary: "The teams your school runs by, such as Finance and the Office: who is in each, its head, and its named jobs.",
      ready: true,
    },
    {
      slug: "clubs",
      title: "Clubs, houses and teams",
      summary: "The groups your children belong to across the school: your houses, clubs and teams, and who is in charge of each.",
      ready: true,
    },
    {
      slug: "teaching",
      title: "Who teaches what",
      summary: `Which teacher teaches each subject, to a whole ${t.Section} or to a teaching group.`,
      ready: true,
    },
    {
      slug: "timetable",
      title: "Timetable",
      summary: "The periods of your school day with their bell times, set for each session, and your rooms and labs.",
      ready: true,
    },
    {
      slug: "leave",
      title: "Leave",
      summary: `The kinds of leave your staff take and their days, which kinds a sick day comes off, and one person's own days. Who approves leave is given on the Staff page.`,
      ready: true,
    },
    {
      slug: "attendance",
      title: "Attendance rules",
      summary: `The least attendance a ${t.Class} needs in a school year, set by your board or by your school, such as 75% for ${t.Classes} 10 and 12.`,
      ready: true,
    },
    {
      slug: "settings",
      title: "Settings",
      summary: "Your school's name, board and UDISE code, its words for Class and Section, and its pass mark.",
      ready: true,
    },
    {
      slug: "documents",
      title: "Documents",
      summary: "Your school's letterhead and logo, the font of its documents, and the prefix of the numbers on what it issues.",
      ready: true,
    },
    {
      slug: "guide",
      title: "Welcome guide",
      summary: `What a new family reads after their first sign-in: your timings, the first day, the uniform, whom to contact, and each ${t.Class}'s book list.`,
      ready: true,
    },
  ];
  return Object.fromEntries(list.map((a) => [a.slug, a])) as Record<AreaSlug, SetUpArea>;
}

/** The area with this address, or null. */
export function findArea(slug: string, t: Terms): SetUpArea | null {
  return setUpAreas(t).find((a) => a.slug === slug) ?? null;
}

export const ADMIN_COPY = {
  areaName: "School set-up",
  titles: {
    area: "School set-up — Rahat",
    forArea: (title: string) => `${title} — School set-up — Rahat`,
    notFound: "Page not found — Rahat",
    /** School set-up, opened by the school's other staff: the page says it is the admin's (#228). */
    refused: "Not for you — Rahat",
  },
  railLabel: "School set-up",
  overviewLink: "Overview",
  overview: {
    title: "School set-up",
    intro: (t: Terms) =>
      `This is where you tell Rahat how your school works: its sessions, ${t.Classes} and ${t.Sections}, subjects, staff, and who teaches what. Rahat then fits itself to your school, instead of your school fitting Rahat.`,
    listTitle: "What to set up",
    notReady: "Not ready yet",
    stepLabel: (n: number) => `Step ${n}`,
    note: "Your staff see what you set up here, on their home page and in the attendance register.",
    /** One short status line per built area, in parts the page separates. */
    status: {
      noSession: "No session yet",
      noCurrentSession: "No current session chosen",
      currentSession: (name: string) => `Current session: ${name}`,
      termCount: (n: number) => (n === 0 ? "no terms" : n === 1 ? "1 term" : `${n} terms`),
      noClasses: (t: Terms) => `No ${t.Classes} yet`,
      classCount: (t: Terms, n: number) => (n === 1 ? `1 ${t.Class}` : `${n} ${t.Classes}`),
      sectionCount: (t: Terms, n: number, session: string) =>
        n === 0 ? `no ${t.Sections} in ${session} yet` : n === 1 ? `1 ${t.Section} in ${session}` : `${n} ${t.Sections} in ${session}`,
      noSubjects: "No subjects yet",
      subjectCount: (n: number) => (n === 1 ? "1 subject" : `${n} subjects`),
      classesWithSubjects: (t: Terms, set: number, total: number, session: string) =>
        `${set} of ${total} ${total === 1 ? t.Class : t.Classes} have subjects for ${session}`,
      staffCount: (n: number) => (n === 1 ? "1 staff member" : `${n} staff`),
      withoutSignIn: (n: number) => `${n} without a sign-in`,
      departmentsOn: (on: number, total: number) => `${on} of ${total} ${total === 1 ? "department" : "departments"} on`,
      studentGroups: (houses: number, clubs: number, teams: number) =>
        [
          houses === 1 ? "1 house" : `${houses} houses`,
          clubs === 1 ? "1 club" : `${clubs} clubs`,
          teams === 1 ? "1 team" : `${teams} teams`,
        ],
      sectionsWithClassTeacher: (t: Terms, n: number, total: number) =>
        `${n} of ${total} ${total === 1 ? t.Section : t.Sections} ${total === 1 ? "has" : "have"} a Class teacher`,
      subjectsWithoutTeacher: (n: number) =>
        n === 0 ? "every subject has a teacher" : n === 1 ? "1 subject without a teacher" : `${n} subjects without a teacher`,
      periodCount: (n: number, session: string) =>
        n === 0 ? `No bell times for ${session} yet` : n === 1 ? `1 period in ${session}` : `${n} periods in ${session}`,
      roomCount: (n: number) => (n === 0 ? "no rooms yet" : n === 1 ? "1 room" : `${n} rooms`),
      leaveKinds: (n: number) => (n === 1 ? "1 kind of leave" : `${n} kinds of leave`),
      leaveApprovers: (n: number) =>
        n === 0 ? "the principal approves all leave" : n === 1 ? "1 Leave approver" : `${n} Leave approvers`,
      attendanceRules: (t: Terms, n: number, total: number, session: string) =>
        n === 0
          ? `No attendance rules for ${session} yet`
          : `${n} of ${total} ${total === 1 ? t.Class : t.Classes} ${n === 1 ? "has" : "have"} a rule for ${session}`,
      words: (t: Terms) => `Words: ${t.Class} and ${t.Section}`,
      passMark: (n: number | null) => (n === null ? "Pass mark not set" : `Pass mark ${n}%`),
      letterhead: (layout: string) => `Letterhead: ${layout}`,
      font: (name: string) => `Font: ${name}`,
      prefix: (prefix: string | null) => (prefix ? `Numbers begin ${prefix}` : "No number prefix yet"),
      guideParts: (n: number, total: number) => (n === 0 ? "Nothing written yet" : `${n} of ${total} parts written`),
      bookLists: (t: Terms, n: number, total: number) => `book lists for ${n} of ${total} ${total === 1 ? t.Class : t.Classes}`,
      calendarNotStarted: (session: string) => `No calendar for ${session} yet`,
      calendarSaturdays: (saturdays: string) => `Saturdays: ${saturdays}`,
      // Entries, not days: a five-day break is one entry.
      calendarDays: (n: number) => (n === 0 ? "nothing added" : n === 1 ? "1 entry added" : `${n} entries added`),
    },
  },
  area: {
    notReadyTitle: "Not ready yet.",
    notReadyBody:
      "This part of School set-up is being built. It will appear here when it is ready, and nothing you do in Rahat today needs it.",
    back: "← Overview",
  },
  notFound: {
    title: "This page doesn't exist.",
    body: "The address may be mistyped, or the page may have been removed. Your work is safe.",
    action: "School set-up",
  },
  error: {
    title: "Couldn't load this.",
    body: "Rahat could not read your school's set-up just now. Nothing you saved is lost.",
    retry: "Try again",
  },
  loading: "One moment…",
  /** Refusals any set-up action can return. */
  refusals: {
    signIn: "Sign in again.",
    notAdmin: "Only your school's admin can change this.",
    tryAgain: "Couldn't save. Try again in a moment.",
  },
  /** Words the forms share. */
  common: {
    save: "Save",
    saving: "Saving…",
    saved: "Saved.",
    cancel: "Cancel",
    edit: "Edit",
    remove: "Remove",
    optional: "Optional",
  },
} as const;
