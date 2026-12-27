/**
 * Quick links (habits, capability 4, slot 2; docs/habits.md, decision 9;
 * Harsh's Q1 a and Q2 a of the habits brief, 31 October 2026): up to four
 * pages of the person's own in the side menu, under the school's places, with
 * a small "Quick links" heading, so nothing above them ever moves.
 *
 * Pinned by hand from the first day ("Pin"); after the person's
 * month Rahat may suggest a page they usually open into a place their pins
 * leave empty, marked "Suggested", with one line saying why and one tap to
 * keep it or remove it. The suggestions are chosen at night
 * (habits_suggest_links(), migration 20261101120000_habits_nightly.sql); a
 * pin is never replaced.
 *
 * The rules a page needs to draw them, kept pure so they are tested without a
 * database: which rows are links and in what order, what a screen is called,
 * which of the menu's places a screen belongs to (a link to a page the person
 * can no longer open is set aside, not deleted, and returns when they can),
 * and the "because" line. The reads are app/[school]/quick-links.ts's.
 */

import { isScreen, isSubjectKind, isUuid, type SubjectKind } from "./screens";

/** Quick links hold four pages (decision 9; Apple's quick actions hold four). */
export const MAX_QUICK_LINKS = 4;

/**
 * The pages the side menu's own links open (components/app/SideMenu.tsx):
 * Rahat never suggests one of these as a Quick link, since the menu already
 * holds it (Harsh's choice (a), 1 November 2026). The nightly summary keeps
 * the same list (habits_suggest_links(), last set by migration
 * 20261226220000_the_medical_room_in_the_menu.sql), and the test holds the three
 * together. A person may still pin any of them.
 */
export const MENU_PLACES: readonly string[] = [
  "/",
  "/your-class",
  "/classes",
  "/students",
  "/staff",
  "/marks",
  "/homework",
  "/remarks",
  "/notices",
  "/messages",
  "/calendar",
  "/workspace",
  "/cover",
  "/timetable",
  "/leave",
  "/rules",
  "/admissions",
  "/salaries",
  "/fees",
  "/transport",
  "/library",
  "/medical-room",
  "/admin",
  "/fit",
  "/chats",
  "/memory",
  "/pay",
  "/feedback",
  "/me",
];

/** The words of Quick links, in the menu and the route. */
export const QUICK_LINKS_COPY = {
  heading: "Quick links",
  pin: "Pin",
  unpin: "Unpin",
  unpinLabel: "Unpin this page",
  pinned: "Pinned",
  suggested: "Suggested",
  keep: "Keep",
  remove: "Remove",
  keepLabel: (title: string) => `Keep ${title} in Quick links`,
  removeLabel: (title: string) => `Remove ${title} from Quick links`,
  full: "Quick links hold four pages. Unpin one first.",
  failed: "Couldn't change Quick links. Try again.",
} as const;

/** One row of habit_arrangement, as the read selects it. */
export type ArrangementRow = {
  id: string;
  kind: string;
  key: string;
  value: unknown;
  started_at: string;
};

/** A link before it is named: a pin, or a suggestion with what it rests on. */
export type LinkCandidate = {
  id: string;
  suggested: boolean;
  screen: string;
  subjectKind: SubjectKind | null;
  subjectId: string | null;
  /** A suggestion's habit, for its line: the usual hour, and the weekday or null for most days. */
  hour: number | null;
  weekday: number | null;
};

/** A link ready for the menu. */
export type QuickLink = Omit<LinkCandidate, "hour" | "weekday"> & {
  href: string;
  title: string;
  /** A suggestion's line: "You open it most afternoons". Null for a pin. */
  because: string | null;
};

const asRecord = (v: unknown): Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

/** The screen and record a row's value names, or null when it names none Rahat keeps. */
function target(value: unknown): Pick<LinkCandidate, "screen" | "subjectKind" | "subjectId"> | null {
  const v = asRecord(value);
  if (!isScreen(v.screen)) return null;
  const kind = v.subject_kind ?? null;
  const id = v.subject_id ?? null;
  if (kind === null && id === null) return { screen: v.screen, subjectKind: null, subjectId: null };
  if (!isSubjectKind(kind) || !isUuid(id)) return null;
  return { screen: v.screen, subjectKind: kind, subjectId: id.toLowerCase() };
}

/** The key pin_page() gives a page: "/students/[studentId]|child:<id>". */
export function pinKey(t: Pick<LinkCandidate, "screen" | "subjectKind" | "subjectId">): string {
  return t.screen + (t.subjectKind && t.subjectId ? `|${t.subjectKind}:${t.subjectId}` : "");
}

/**
 * The person's links in their order: pins first, in the order pinned, then
 * Rahat's suggestions in the order suggested, leaving out a suggestion whose
 * page is pinned already (the night ends it). Not yet capped: a link the
 * person cannot open now is set aside first, then the four are counted.
 */
export function linkCandidates(rows: readonly ArrangementRow[]): LinkCandidate[] {
  const byTime = [...rows].sort((a, b) => a.started_at.localeCompare(b.started_at) || a.id.localeCompare(b.id));
  const pins: LinkCandidate[] = [];
  for (const r of byTime) {
    if (r.kind !== "pin") continue;
    const t = target(r.value);
    if (t) pins.push({ id: r.id, suggested: false, ...t, hour: null, weekday: null });
  }
  const pinned = new Set(pins.map(pinKey));
  const suggestions: LinkCandidate[] = [];
  for (const r of byTime) {
    const v = asRecord(r.value);
    if (r.kind !== "change" || v.slot !== "link") continue;
    const t = target(v);
    if (!t || pinned.has(pinKey(t))) continue;
    const hour = typeof v.hour === "number" ? v.hour : null;
    const weekday = typeof v.weekday === "number" ? v.weekday : null;
    suggestions.push({ id: r.id, suggested: true, ...t, hour, weekday });
  }
  return [...pins, ...suggestions];
}

/** The four the menu shows: every pin it can show, then suggestions in the places left. */
export function inPlaces<T extends { suggested: boolean }>(links: readonly T[]): T[] {
  const pins = links.filter((l) => !l.suggested).slice(0, MAX_QUICK_LINKS);
  const suggestions = links.filter((l) => l.suggested).slice(0, MAX_QUICK_LINKS - pins.length);
  return [...pins, ...suggestions];
}

/** The weekdays in the plural, Monday first, as ISO numbers them from 1. */
export const WEEKDAYS = ["Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays", "Sundays"];

/**
 * A suggestion's line, from the habit under it (the mock-up the owner chose,
 * 31 October 2026): "You open it most afternoons", "You open it most
 * Tuesdays". Never the hour itself, so it never feels like watching
 * (docs/habits.md, "Where a person sees it").
 */
export function becauseLine(hour: number | null, weekday: number | null): string {
  if (weekday !== null && weekday >= 1 && weekday <= 7) return `You open it most ${WEEKDAYS[weekday - 1]}`;
  if (hour === null) return "You open it most days";
  if (hour < 12) return "You open it most mornings";
  if (hour < 17) return "You open it most afternoons";
  return "You open it most evenings";
}

/** The menu's places a screen belongs to; a link shows only to someone the menu shows that place to. */
export type QuickLinkReach = {
  isAdmin: boolean;
  runsAdmissions: boolean;
  /** Whoever admits children at a CBSE school: Board registration, reached from Students (app/[school]/students/board-registration). */
  registersBoard: boolean;
  isClassTeacher: boolean;
  /** The principal and the admin: Classes, every Class's live view (Harsh, 3 November 2026). */
  seesClasses: boolean;
  usesMarks: boolean;
  /** Whoever sets a class homework today, its teacher or that day's substitute (groups_i_set_homework()): Homework (docs/homework.md). */
  setsHomework: boolean;
  writesRemarks: boolean;
  /** Whoever may write a notice to anyone (notice_audiences()): "Write notice". */
  writesNotices: boolean;
  /** Whoever may write one, sent one in the last year or holds one from a colleague who left: Notices (#1682). */
  opensNotices: boolean;
  /** Whoever looks after salaries (schools_i_pay()): Salaries, every employee's pay (the owner's 3a, 15 November 2026). */
  looksAfterSalaries: boolean;
  /** Whoever keeps fees, and the admin, at a school using Rahat's fees (schools_i_keep_fees()): Fees, every child's fees by Class and the fee plan (docs/fees.md). */
  keepsFees: boolean;
  /** Whoever keeps transport, and the admin, at a school using Rahat's transport (schools_i_keep_transport()): Transport, the school's buses (docs/transport.md). */
  keepsTransport: boolean;
  /** Whoever keeps the library, and the admin, at a school using Rahat's library (schools_i_keep_library()): Library, giving and taking back books (docs/library.md). */
  keepsLibrary: boolean;
  /** Whoever works in the medical room (schools_i_record_health()), and the admin, who only reads: Medical room, each child's visit (Harsh, 22 December 2026). */
  opensMedicalRoom: boolean;
  /** Whoever arranges cover at this school (sections_i_arrange()): Cover, who is away and who covers (the owner's 3a, 15 November 2026). */
  arrangesCover: boolean;
  /** The Timetable in Charge of some Section, not the admin (sections_i_timetable(); audit F-250): Timetable, the weeks of their Classes. */
  entersTimetable: boolean;
  /** Whoever receives the board's circulars at a CBSE school ("circulars.receive", boards_i_follow()): Board circulars (docs/board-circulars.md). */
  followsBoard: boolean;
};

/** Which place a screen needs, or null for a screen every member of staff has. */
export function screenNeeds(screen: string): keyof QuickLinkReach | null {
  const under = (base: string) => screen === base || screen.startsWith(`${base}/`);
  if (under("/admin")) return "isAdmin";
  // Fit my school is the admin's alone (decision card D-0010).
  if (under("/fit")) return "isAdmin";
  if (under("/admissions") || screen === "/students/admit") return "runsAdmissions";
  if (screen === "/students/board-registration") return "registersBoard";
  if (under("/your-class")) return "isClassTeacher";
  if (under("/classes")) return "seesClasses";
  if (under("/marks")) return "usesMarks";
  if (under("/homework")) return "setsHomework";
  if (under("/remarks")) return "writesRemarks";
  // A notice's own page opens for whoever it reached, writer or not; the
  // list is the Notices place's, and "Write a notice" its writers' alone.
  if (screen === "/notices/[noticeId]") return null;
  if (screen === "/notices") return "opensNotices";
  if (under("/notices")) return "writesNotices";
  if (under("/salaries")) return "looksAfterSalaries";
  if (under("/fees")) return "keepsFees";
  if (under("/transport")) return "keepsTransport";
  if (under("/library")) return "keepsLibrary";
  if (under("/medical-room")) return "opensMedicalRoom";
  if (under("/cover")) return "arrangesCover";
  if (under("/timetable")) return "entersTimetable";
  if (under("/circulars")) return "followsBoard";
  return null;
}

/**
 * Whether someone's menu holds the place a screen belongs to. A Section's
 * results are Marks' for whoever keeps or reads marks, and Classes' for the
 * principal and the admin, whose menu shows Marks only when they keep a
 * group's marks themselves (Harsh, 3 November 2026).
 */
export function reachesScreen(screen: string, reach: QuickLinkReach): boolean {
  const needs = screenNeeds(screen);
  if (needs === null || reach[needs]) return true;
  return screen === "/marks/sections/[sectionId]" && reach.seesClasses;
}

/**
 * What a screen about no record is called in Quick links: the page's own
 * name, as its tab title has it. A screen not here is not one a person can
 * pin (an admin area whose name is in the address, a page not found, a
 * month's payslip, named by the month in its address). One Workspace
 * document is not pinned either: a visit keeps no record of which document
 * it was (lib/habits/screens.ts names no kind for it).
 */
export const SCREEN_TITLES: Readonly<Record<string, string>> = {
  "/your-class": "Your Class",
  "/your-class/report-cards": "Report cards",
  "/report-cards": "Report cards to issue",
  "/classes": "Classes",
  "/classes/attendance-rules": "Attendance rules",
  "/students": "Students",
  "/students/admit": "Admit a child",
  "/students/board-registration": "Board registration",
  "/staff": "People",
  "/marks": "Marks",
  "/homework": "Homework",
  "/remarks": "Remarks",
  "/notices": "Notices",
  "/notices/new": "Write notice",
  "/messages": "Messages",
  "/messages/new": "New message",
  "/calendar": "Calendar",
  "/calendar/meeting/new": "New meeting or class",
  "/cover": "Substitution",
  "/timetable": "Timetable",
  "/leave": "Leave",
  "/rules": "School rules",
  "/workspace": "Workspace",
  "/me": "My details",
  "/me/habits": "How Rahat arranges your screens",
  "/pay": "My pay",
  "/feedback": "Feedback and ideas",
  "/updates": "New updates in Rahat",
  "/salaries": "Salaries",
  "/fees": "Fees",
  "/library": "Library",
  "/library/books": "Books",
  "/library/rules": "Loan rules",
  "/fees/plan": "Fee plan",
  "/fees/not-paid": "Fees not paid",
  "/fees/to-confirm": "Payments to confirm",
  "/fees/ways": "Online payments",
  "/transport": "Transport",
  "/medical-room": "Medical room",
  "/circulars": "Board circulars",
  "/memory": "My memory",
  "/memory/skills": "Your skills",
  "/chats": "Your chats",
  "/admissions": "Applications",
  "/admissions/settings": "Admissions settings",
  "/admissions/poster": "QR poster",
  "/admissions/entry-level": "Entry-level admissions",
  "/admissions/entry-level/claims": "Checking claims",
  "/admissions/entry-level/draws": "Draws of lots",
  "/admissions/entry-level/draws/screen": "Draw on screen",
  "/admissions/entry-level/draws/slips": "Slips for the draw",
  "/admissions/entry-level/lists": "Lists",
  "/admissions/entry-level/questions": "Questions from parents",
  "/admin": "School set-up",
  "/fit": "Fit my school",
  "/admin/attendance": "Attendance rules",
  "/admin/calendar": "Calendar set-up",
  "/admin/classes": "Classes",
  "/admin/clubs": "Clubs, houses and teams",
  "/admin/clubs/houses": "Give houses",
  "/admin/clubs/points": "House points",
  "/admin/clubs/choices": "Club choices",
  "/admin/clubs/choices/places": "Club places",
  "/admin/departments": "Departments",
  "/admin/documents": "Document look",
  "/admin/guide": "Welcome guide",
  "/admin/leave": "Leave set-up",
  "/admin/session": "Session and terms",
  "/admin/settings": "School settings",
  "/admin/staff": "Staff",
  "/admin/staff/add": "Add person",
  "/admin/staff/people": "Your staff",
  "/admin/staff/kinds": "Kinds of account",
  "/admin/staff/titles": "Post titles",
  "/admin/staff/class-teachers": "Class teachers",
  "/admin/staff/responsibilities": "Other responsibilities",
  "/admin/subjects": "Subjects",
  "/admin/teaching": "Teaching",
  "/admin/timetable": "Timetable set-up",
};

/**
 * What a screen about one record is called, given the record's name: "7-C
 * register" (the mock-up's), "Marks, Science 8-B", the child's own name.
 * Null for a screen that is not about a record of that kind.
 */
export function titleAbout(screen: string, name: string): string | null {
  switch (screen) {
    case "/sections/[sectionId]/attendance":
      return `${name} register`;
    case "/marks/sections/[sectionId]":
      return `Results, ${name}`;
    case "/marks/groups/[groupId]":
      return `Marks, ${name}`;
    case "/marks/tests/[testId]":
      return name;
    case "/remarks/sections/[sectionId]":
    case "/remarks/groups/[groupId]":
      return `Remarks, ${name}`;
    case "/report-cards/[sectionId]":
      return `Report cards to issue, ${name}`;
    case "/classes/[classId]":
    case "/classes/sections/[sectionId]":
      return name;
    case "/classes/sections/[sectionId]/children":
      return `Children of ${name}`;
    case "/classes/sections/[sectionId]/attendance":
      return `Attendance in ${name}`;
    case "/classes/sections/[sectionId]/term-attendance":
      return `Attendance this term, ${name}`;
    case "/classes/sections/[sectionId]/teachers":
      return `Teachers of ${name}`;
    case "/classes/sections/[sectionId]/coming-up":
      return `Coming up for ${name}`;
    case "/classes/sections/[sectionId]/notices":
      return `Notices to ${name}'s families`;
    case "/classes/sections/[sectionId]/analytics":
      return `How ${name} is doing`;
    case "/classes/sections/[sectionId]/remarks":
      return `Remarks for ${name}`;
    case "/remarks/children/[studentId]":
      return `Remark about ${name}`;
    case "/students/[studentId]":
      return name;
    case "/admissions/[applicationId]":
      return `Application, ${name}`;
    case "/admissions/[applicationId]/accept":
      return `Accept ${name}`;
    case "/admin/staff/[staffId]":
      return name;
    case "/admin/classes/[classId]":
      return name;
    case "/admin/subjects/[classId]":
      return `Subjects, ${name}`;
    case "/admin/timetable/sections/[sectionId]":
    case "/timetable/sections/[sectionId]":
      return `Timetable, ${name}`;
    case "/admin/timetable/teachers/[staffId]":
      return `${name}'s week`;
    case "/notices/[noticeId]":
      return name;
    case "/fees/sections/[sectionId]":
      return `Fees, ${name}`;
    case "/fees/children/[studentId]":
      return `${name}'s fees`;
    default:
      return null;
  }
}

/** Whether "Pin" is offered on a screen: one Quick links can name. Never the home page, which is Home. */
export function canPin(screen: string, subjectId: string | null): boolean {
  if (subjectId === null) return Object.hasOwn(SCREEN_TITLES, screen);
  return titleAbout(screen, "x") !== null;
}

/**
 * Whether "Pin" is offered to this person on a screen: one Quick
 * links can name (canPin) and their own Quick links could show (reachesScreen).
 * A page someone reaches only by a link, such as a Section's read-only
 * attendance page for the office (audit F-035), is neither pinned nor shown
 * for them, so the button is not offered: a pin that is saved and never shown
 * would hold one of their four places for good.
 */
export function pinnableFor(screen: string, subjectId: string | null, reach: QuickLinkReach): boolean {
  return canPin(screen, subjectId) && reachesScreen(screen, reach);
}
