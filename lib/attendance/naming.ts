/**
 * Naming a teacher for a day, on a Section's class attendance page (audit
 * F-046, the owner, 5 and 8 December 2026; docs/school-architecture.md,
 * part 9). The Class teacher, or the admin when the Class teacher named
 * nobody, names a colleague to take that Section's attendance on one day,
 * today or one of the next fourteen. The database decides all of it
 * (name_register_teacher(), migration 20261208100000, proven in the
 * tenant-isolation suite): who may name, which days, whom, and that naming
 * again replaces the earlier name. This file holds only what the screen
 * shows around it: the names still to come, who is offered, who is offered
 * "Take the name away", and the database's refusals in words.
 *
 * Pure: no Supabase, no React.
 */

import { dayWithWeekday } from "@/lib/school/dates";

/** One name kept for a day, as the class attendance page lists it. */
export type Naming = {
  /** The day named for, "2026-12-14". */
  day: string;
  staffId: string;
  staffName: string;
  /** Who named her, so the page can say whether the Class teacher or the admin did. */
  namedById: string;
  namedByName: string;
};

export const NAMING_WORDS = {
  heading: "Name a teacher for a day",
  hint: (section: string) =>
    `If you can't take ${section}'s attendance on a day in the next two weeks, name a teacher. They find it in their Waiting for you that day and can take it on that day only.`,
  teacher: "Teacher",
  chooseTeacher: "Choose a teacher",
  day: "Day",
  submit: "Name this teacher",
  pending: "Naming…",
  done: (name: string, day: string) => `${name} is named for ${dayWithWeekday(day) ?? day}.`,
  noColleagues: "No colleague on Rahat can be named yet.",
  listHeading: "Named so far",
  none: "Nobody is named for a day yet.",
  line: (name: string, day: string) => `${name}, ${dayWithWeekday(day) ?? day}`,
  namedBy: (name: string) => `named by ${name}`,
  takeAway: (name: string) => `Take the name away from ${name}`,
  takeAwayLabel: "Take the name away",
  takenAway: (day: string) => `The name for ${dayWithWeekday(day) ?? day} is taken away.`,
  refusals: {
    signIn: "Sign in again.",
    tryAgain: "Couldn't reach Rahat just now. Try again.",
    couldntSave: "Couldn't save. Try again.",
    badChoice: "Choose a teacher and a day.",
    day: "A teacher is named for today or one of the next 14 days of the school year.",
    notYours: "Only the Class teacher or the admin names a teacher for this class's attendance.",
    taken: "The Class teacher already named a teacher for that day, so only the Class teacher changes it.",
    staff: "Name a teacher of this school who is still here that day.",
    self: "Name someone else: you take this attendance yourself.",
  },
} as const;

/** The names for today and the days after it, earliest first: a day gone is gone from the page. */
export function upcomingNamings(rows: readonly Naming[], today: string): Naming[] {
  return rows.filter((n) => n.day >= today).sort((a, b) => a.day.localeCompare(b.day) || a.staffName.localeCompare(b.staffName));
}

/**
 * The colleagues offered to name: not the person naming (the database
 * refuses it) and not the school's admin (never accepted), each once, in name
 * order.
 * Whether someone is still here that day is the database's to say.
 */
export function colleaguesToName<T extends { staffId: string; name: string }>(
  people: readonly T[],
  who: { meStaffId: string; adminStaffIds: ReadonlySet<string> },
): T[] {
  const seen = new Set<string>();
  return people
    .filter((p) => p.staffId !== who.meStaffId && !who.adminStaffIds.has(p.staffId) && !seen.has(p.staffId) && !!seen.add(p.staffId))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Whether a name is offered "Take the name away": to the Class teacher for
 * any name, and to whoever gave it. The admin is not offered a name the
 * Class teacher gave, which the database would refuse (register_name_taken).
 */
export function canTakeNameAway(n: Naming, who: { meStaffId: string; iAmClassTeacher: boolean }): boolean {
  return who.iAmClassTeacher || n.namedById === who.meStaffId;
}

/** The database's refusal to name, in words; null for a hint it does not give. */
export function namingRefusal(hint: string | null | undefined): string | null {
  const w = NAMING_WORDS.refusals;
  switch (hint) {
    case "register_name_sign_in":
      return w.signIn;
    case "register_name_not_yours":
      return w.notYours;
    case "register_name_day":
      return w.day;
    case "register_name_taken":
      return w.taken;
    case "register_name_staff":
      return w.staff;
    case "register_name_self":
      return w.self;
    default:
      return null;
  }
}
