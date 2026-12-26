/**
 * The gaps in a school's set-up, as items in the admin's "Waiting for you":
 * a safeguard, so the admin does not miss anything they should be aware of
 * (the owner, 29 October 2026; docs/build-plan.md, step 1, decision 3). They
 * show at the top of School set-up, on the admin's home page and in the bell.
 *
 *   - No current session, or the current one has ended: Urgent, because the
 *     Sections, registers and teaching of the year hang on it.
 *   - The next session isn't set up: due on the current one's last day, and
 *     in the bell from 30 days before, because setting up a year is bigger
 *     work than most.
 *   - Sections with no Class teacher today, one card for them all: due today,
 *     since the Class teacher is the one Rahat reminds to take the register.
 *   - Subjects taught to a whole Section that nobody teaches today, one card:
 *     due today.
 *   - A Class teacher or a subject teacher whose last day comes with nobody
 *     after them, a card each: due that last day.
 *   - The current session has no calendar (School set-up, Calendar): due
 *     today. The next session has none: due on its first day, and in the bell
 *     from 30 days before, like its set-up.
 *   - A switched-on department with one person in it today, a card each, so a
 *     second can be named before illness or leave keeps its work waiting
 *     (docs/departments.md, "The heads-up when one is down to one person"). No deadline, so it waits in the list
 *     without ringing the bell: the database already refuses any change that
 *     would leave a switched-on department with nobody (docs/departments.md).
 *   - Families have chosen their children's clubs and the last day is over
 *     (docs/school-architecture.md, "Families choose the clubs"): due today,
 *     since every one of them waits to read which club their child is in.
 *
 * What only completes the set-up (Classes without subjects, the welcome
 * guide, book lists, settings) stays as a line on the overview's cards, so the
 * bell carries only gaps that cause trouble. Each card opens the area where
 * the gap is closed: Session and terms, Calendar, the Staff page's Class
 * teachers, Who teaches what, or the department on Departments. Pure: no Supabase, no React; the facts are read in
 * app/[school]/admin/setup-gaps.ts and the list made in app/[school]/waiting.ts.
 */

import { formatDate } from "@/lib/dates";
import type { Terms } from "@/lib/terms";
import type { WaitingItem } from "./items";

/** How many days before the current session ends its successor enters the bell. */
export const NEXT_SESSION_DAYS = 30;

/** A teacher whose last day comes with nobody after them. */
export type Leaving = {
  /** The assignment's id: stable for the same gap. */
  id: string;
  /** The teacher's name. */
  name: string;
  /** Class teacher of a Section, or teaching a subject to one. */
  kind: "class_teacher" | "subject";
  /** "8-B", or "Mathematics in 6-A". */
  where: string;
  /** The last day they hold it, YYYY-MM-DD in India. */
  lastDay: string;
};

/** A switched-on department with one person in it today. */
export type AloneInDepartment = {
  /** The department's id: stable for the same gap, and where its card opens. */
  id: string;
  /** The school's name for it: "Finance". */
  department: string;
  /** The one person in it today. */
  name: string;
};

/** What the reads found, for one school today. */
export type SetupFacts = {
  /** The session the school calls current, or null when it has none. */
  current: { name: string; endsOn: string } | null;
  /** Whether a session after the current one is set up. */
  nextSetUp: boolean;
  /** The current session's Sections with no Class teacher today, in the school's order: "6-A". */
  noClassTeacher: readonly string[];
  /** The subjects taught to a whole Section that nobody teaches today, in order: "Mathematics in 6-A". */
  untaught: readonly string[];
  /** The teachers leaving a Section or a subject with nobody after them. */
  leaving: readonly Leaving[];
  /** The current session and the next one, when its calendar isn't started. */
  noCalendar: readonly { name: string; startsOn: string; current: boolean }[];
  /** The switched-on departments with one person in it today, in the school's order. */
  alone: readonly AloneInDepartment[];
  /** The choice of clubs whose last day is over and whose places nobody has given yet. */
  clubPlaces: { round: string; lastDay: string } | null;
};

/** How many names a card lists before "and 3 more". */
const SHOWN = 5;

/** "6-A", "6-A and 7-C", "6-A, 7-C and 8-B", "6-A, 7-C, 8-B, 9-A, 9-B and 2 more". */
export function namesInWords(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  if (names.length <= SHOWN) return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `${names.slice(0, SHOWN).join(", ")} and ${names.length - SHOWN} more`;
}

export function setupCopy(terms: Terms) {
  return {
    noSession: {
      what: "No current session",
      detail: `${terms.Sections}, registers and teaching hang on it.`,
    },
    ended: {
      what: "The current session has ended",
      detail: (name: string, on: string) => `${name} ended on ${formatDate(on)}. Make the next one current.`,
    },
    nextSession: {
      what: "The next session isn't set up",
      detail: (name: string, on: string) => `${name} ends on ${formatDate(on)}`,
    },
    noClassTeacher: {
      what: (names: readonly string[]) =>
        names.length === 1
          ? `${names[0]} has no Class teacher`
          : `${names.length} ${terms.Sections} have no Class teacher`,
      detail: "Nobody is reminded to take their register.",
      detailOne: "Nobody is reminded to take its register.",
    },
    untaught: {
      what: (names: readonly string[]) =>
        names.length === 1 ? `Nobody teaches ${names[0]}` : `${names.length} subjects have nobody teaching them`,
    },
    leaving: {
      what: (l: Leaving) =>
        l.kind === "class_teacher"
          ? `${l.name} is Class teacher of ${l.where} until ${formatDate(l.lastDay)}`
          : `${l.name} teaches ${l.where} until ${formatDate(l.lastDay)}`,
      detail: "Nobody takes over the day after.",
    },
    noCalendar: {
      what: (name: string) => `Set up the calendar for ${name}`,
      detail: "Which Saturdays you open, your holidays and breaks, and your exam weeks.",
      detailNext: (on: string) => `It starts on ${formatDate(on)}.`,
    },
    alone: {
      /**
       * "the Office" reads as the school says it; a department of the school's
       * own keeps its name. Only someone who can sign in keeps a department
       * staffed (#901), so a driver beside them does not make two.
       */
      what: (a: AloneInDepartment) =>
        `${a.name} is the only one in ${a.department === "Office" ? "the Office" : a.department} who can sign in`,
      detail: "If they are away, its work waits. Put in a second person who can sign in.",
    },
    clubPlaces: {
      what: "Give the clubs their places",
      detail: (lastDay: string) => `Families chose until ${formatDate(lastDay)}. They read their child's club once you give the places.`,
      action: "Give places",
    },
    // One or two words, as every button (the owner, 8 December 2026; #1387):
    // the card's own words already say which page it opens.
    openSession: "Open",
    openCalendar: "Open Calendar",
    openTeaching: "Open",
    openStaff: "Open Staff",
    openDepartments: "Open Departments",
  };
}

/** The set-up gaps as waiting items, for the admin. */
export function setupItems(slug: string, facts: SetupFacts, today: string, terms: Terms): WaitingItem[] {
  const copy = setupCopy(terms);
  const session = `/${slug}/admin/session`;
  const calendar = `/${slug}/admin/calendar`;
  const teaching = `/${slug}/admin/teaching`;
  // Class teachers are given on the Staff page, under its "Class teachers".
  const classTeachers = `/${slug}/admin/staff/class-teachers`;
  const base = { arrivedOn: today, arrived: null, urgent: false } as const;

  // With no session running, the year's own gaps wait until there is one.
  if (!facts.current) {
    return [
      {
        ...base,
        key: "setup:no-session",
        what: copy.noSession.what,
        detail: copy.noSession.detail,
        dueOn: null,
        urgent: true,
        href: session,
        action: copy.openSession,
      },
    ];
  }
  if (facts.current.endsOn < today) {
    return [
      {
        ...base,
        key: `setup:session-ended:${facts.current.endsOn}`,
        what: copy.ended.what,
        detail: copy.ended.detail(facts.current.name, facts.current.endsOn),
        dueOn: null,
        urgent: true,
        href: session,
        action: copy.openSession,
      },
    ];
  }

  const items: WaitingItem[] = [];
  if (!facts.nextSetUp) {
    items.push({
      ...base,
      key: `setup:next-session:${facts.current.endsOn}`,
      what: copy.nextSession.what,
      detail: copy.nextSession.detail(facts.current.name, facts.current.endsOn),
      dueOn: facts.current.endsOn,
      startsBefore: NEXT_SESSION_DAYS,
      href: session,
      action: copy.openSession,
    });
  }

  for (const c of facts.noCalendar) {
    items.push({
      ...base,
      key: `setup:no-calendar:${c.startsOn}`,
      what: copy.noCalendar.what(c.name),
      detail: c.current ? copy.noCalendar.detail : `${copy.noCalendar.detailNext(c.startsOn)} ${copy.noCalendar.detail}`,
      dueOn: c.current ? today : c.startsOn,
      ...(c.current ? {} : { startsBefore: NEXT_SESSION_DAYS }),
      href: calendar,
      action: copy.openCalendar,
    });
  }

  if (facts.noClassTeacher.length > 0) {
    const names = facts.noClassTeacher;
    items.push({
      ...base,
      key: "setup:no-class-teacher",
      what: copy.noClassTeacher.what(names),
      detail:
        names.length === 1
          ? copy.noClassTeacher.detailOne
          : `${namesInWords(names)}. ${copy.noClassTeacher.detail}`,
      dueOn: today,
      href: classTeachers,
      action: copy.openStaff,
    });
  }

  if (facts.untaught.length > 0) {
    const names = facts.untaught;
    items.push({
      ...base,
      key: "setup:untaught",
      what: copy.untaught.what(names),
      detail: names.length === 1 ? null : namesInWords(names),
      dueOn: today,
      href: teaching,
      action: copy.openTeaching,
    });
  }

  for (const l of facts.leaving) {
    items.push({
      ...base,
      key: `setup:leaving:${l.id}`,
      what: copy.leaving.what(l),
      detail: copy.leaving.detail,
      dueOn: l.lastDay,
      ...(l.kind === "class_teacher"
        ? { href: classTeachers, action: copy.openStaff }
        : { href: teaching, action: copy.openTeaching }),
    });
  }

  if (facts.clubPlaces) {
    items.push({
      ...base,
      key: `setup:club-places:${facts.clubPlaces.round}`,
      what: copy.clubPlaces.what,
      detail: copy.clubPlaces.detail(facts.clubPlaces.lastDay),
      dueOn: today,
      href: `/${slug}/admin/clubs/choices/places`,
      action: copy.clubPlaces.action,
    });
  }

  for (const a of facts.alone) {
    items.push({
      ...base,
      key: `setup:alone:${a.id}`,
      what: copy.alone.what(a),
      detail: copy.alone.detail,
      dueOn: null,
      href: `/${slug}/admin/departments#department-${a.id}`,
      action: copy.openDepartments,
    });
  }

  return items;
}
