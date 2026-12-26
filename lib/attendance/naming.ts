/**
 * Naming a teacher for a day, on a Section's class attendance page (audit
 * F-046, the owner, 5 and 8 December 2026; docs/school-architecture.md,
 * part 9). The Class teacher, or the admin when the Class teacher named
 * nobody, names a teacher to take that Section's attendance on one day,
 * today or one of the next fourteen: someone on the Teacher or the Principal
 * kind of account, never the office, accounts, the counsellor or the admin
 * (Harsh, 8 December 2026). The database decides all of it
 * (name_register_teacher(), migrations 20261208100000 and 20261208190000,
 * proven in the tenant-isolation suite): who may name, which days, whom,
 * and that naming again replaces the earlier name. This file holds only what the screen
 * shows around it: the names still to come, who is offered, the days offered,
 * who is offered "Remove" (the button that takes a name away), and the
 * database's refusals in words.
 *
 * Pure: no Supabase, no React.
 */

import { addDays } from "@/lib/attendance/register";
import { dayWithWeekday } from "@/lib/school/dates";

/** How many days ahead of today a name may be given for: the database's own fourteen. */
export const NAMING_DAYS_AHEAD = 14;

/**
 * Who may be named: teachers only (Harsh, 8 December 2026), meaning the
 * Teacher kind of account (PGT, TGT, PRT, NTT, PET) and the Principal kind (a
 * principal is a teacher with more responsibilities, the owner, 27 November
 * 2026), by the staff.role each kind gives. name_register_teacher()
 * (migration 20261208190000) accepts the same roles and no other, and the
 * same teachers alone are asked to take a register ("Ask a colleague to take
 * it", lib/requests/cover.ts; Harsh, 8 December 2026).
 */
export const NAMED_ROLES = ["teacher", "principal"] as const;

/** One name kept for a day, as the class attendance page lists it. */
export type Naming = {
  /** The day named for, "2026-12-14". */
  day: string;
  staffId: string;
  staffName: string;
  /** Who named her, so the page can say whether the Class teacher or the admin did. */
  namedById: string;
  namedByName: string;
  /** Whether an admin gave the name: another admin may change it, as the database allows. */
  namedByAdmin: boolean;
};

/** A stretch of days on which someone is the Section's Class teacher; `to` null is "until further notice". */
export type ClassTeacherSpan = { from: string; to: string | null };

export const NAMING_WORDS = {
  heading: "Name a teacher for a day",
  hint: (section: string) =>
    `If you can't take ${section}'s attendance on a day in the next two weeks, name a teacher. They find it in their Waiting for you that day and can take it on that day only.`,
  teacher: "Teacher",
  chooseTeacher: "Choose teacher",
  day: "Day",
  // Buttons are one or two plain words (Harsh, 8 December 2026; CLAUDE.md,
  // "Working with the owner"); the sentences around them stay sentences.
  submit: "Name",
  pending: "Saving…",
  done: (name: string, day: string) => `${name} is named for ${dayWithWeekday(day) ?? day}.`,
  noColleagues: "No teacher on Rahat can be named yet.",
  noDaysLeft: "No day is left in this school year to name a teacher for.",
  notBegun: (firstDay: string) => `The school year begins on ${dayWithWeekday(firstDay) ?? firstDay}, so no teacher can be named yet.`,
  listHeading: "Named so far",
  none: "Nobody is named for a day yet.",
  line: (name: string, day: string) => `${name}, ${dayWithWeekday(day) ?? day}`,
  namedBy: (name: string) => `named by ${name}`,
  /** Read by a screen reader for a row's button, so it says whose name goes. */
  takeAway: (name: string) => `Remove ${name}`,
  /** What the box that asks first names, after "You are about to remove". */
  takeAwayWhat: (name: string, day: string) => `${name} as the named teacher for ${dayWithWeekday(day) ?? day}`,
  takeAwayLabel: "Remove",
  takenAway: (day: string) => `The name for ${dayWithWeekday(day) ?? day} is taken away.`,
  refusals: {
    signIn: "Sign in again.",
    tryAgain: "Couldn't reach Rahat just now. Try again.",
    couldntSave: "Couldn't save. Try again.",
    badChoice: "Choose a teacher and a day.",
    day: "A teacher is named for today or one of the next 14 days of the school year.",
    notYours: "Only the Class teacher or the admin names a teacher for this class's attendance.",
    taken: "The Class teacher already named a teacher for that day, so only the Class teacher changes it.",
    staff: "Name a teacher who works at this school that day.",
    self: "Name someone else: you take this attendance yourself.",
  },
} as const;

/**
 * Whether a name still counts on its day: the one named is still on the
 * Teacher or the Principal kind of account (NAMED_ROLES), has joined by that
 * day (#1616) and has not left before it. A name that stopped counting opens nothing, keeps the
 * register from nobody and no longer stops the admin naming someone else
 * (registers_open_on() and name_register_teacher(), migration
 * 20261208190000, 20261226010000; #1262, #1264), so the page leaves it out of "Named so
 * far" rather than tell Mrs Sharma that Friday is taken care of.
 */
export function nameStillCounts(named: { role: string; joinedOn: string | null; leftOn: string | null }, day: string): boolean {
  return (
    (NAMED_ROLES as readonly string[]).includes(named.role) &&
    (named.joinedOn === null || named.joinedOn <= day) &&
    (named.leftOn === null || named.leftOn >= day)
  );
}

/** A name kept in register_named_teachers, as the page reads it. */
export type KeptName = { day: string; staff_id: string; named_by: string };
/** A member of staff a kept name points at: the one named, or the one who named them. */
export type NamedPerson = { id: string; full_name: string | null; role: string; joined_on: string | null; left_on: string | null };

/**
 * What "Named so far" lists: each kept name for today or a day after it whose
 * person still counts that day (nameStillCounts), with who named them and
 * whether an admin did, earliest first. A name whose person moved off the
 * Teacher or Principal kind, left before the day or joins after it, holds nothing in the
 * database, so it is not listed as named (#1262).
 */
export function namesToList(
  kept: readonly KeptName[],
  people: readonly NamedPerson[],
  who: { adminStaffIds: ReadonlySet<string>; today: string },
): Naming[] {
  const byId = new Map(people.map((p) => [p.id, p] as const));
  return upcomingNamings(
    kept.flatMap((n) => {
      const person = byId.get(n.staff_id);
      if (!person || !nameStillCounts({ role: person.role, joinedOn: person.joined_on, leftOn: person.left_on }, n.day)) return [];
      return [
        {
          day: n.day,
          staffId: n.staff_id,
          staffName: person.full_name ?? "",
          namedById: n.named_by,
          namedByName: byId.get(n.named_by)?.full_name ?? "",
          namedByAdmin: who.adminStaffIds.has(n.named_by),
        },
      ];
    }),
    who.today,
  );
}

/** The names for today and the days after it, earliest first: a day gone is gone from the page. */
export function upcomingNamings(rows: readonly Naming[], today: string): Naming[] {
  return rows.filter((n) => n.day >= today).sort((a, b) => a.day.localeCompare(b.day) || a.staffName.localeCompare(b.staffName));
}

/**
 * The colleagues offered to name: the school's teachers (NAMED_ROLES, read by
 * the page as `teacherStaffIds`), so never the office, accounts, the
 * counsellor or the admin, and not the person naming (the database refuses
 * it), each once, in name order.
 * Whether someone works here that day is the database's to say.
 */
export function colleaguesToName<T extends { staffId: string; name: string }>(
  people: readonly T[],
  who: { meStaffId: string; teacherStaffIds: ReadonlySet<string> },
): T[] {
  const seen = new Set<string>();
  return people
    .filter((p) => p.staffId !== who.meStaffId && who.teacherStaffIds.has(p.staffId) && !seen.has(p.staffId) && !!seen.add(p.staffId))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * The first and the last day a name may be given for: today (or the session's
 * first day, when it has not begun) to two weeks ahead (or the session's last
 * day). `first` after `last` means no day is left. name_register_teacher()
 * decides the same days.
 */
export function namingDays(today: string, session: { startsOn: string; endsOn: string }): { first: string; last: string } {
  const ahead = addDays(today, NAMING_DAYS_AHEAD);
  return { first: today > session.startsOn ? today : session.startsOn, last: session.endsOn < ahead ? session.endsOn : ahead };
}

/**
 * The days the box offers the person: the same first and last day as
 * namingDays(), except that a Class teacher who is not the admin is offered
 * days only up to the end of their own time as the Section's Class teacher
 * (the later end, when they have more than one stretch). The days after it are
 * someone else's to name for, and name_register_teacher() would refuse them
 * ("register_name_not_yours"), so the box does not offer them (#1252, item
 * 1). The admin, and a Class teacher whose time has no end, keep the whole
 * stretch; so does someone with no stretch at all, because why that person
 * may not name is the database's to say. `first` after `last` means no day is
 * offered. Only the end is cut: the start of a Class teacher who begins on a
 * later day is intended (item 2; Harsh, B1's rule, 8 December 2026), and a
 * gap between two of someone's stretches is not cut out, because a date box
 * cannot skip days: the database refuses such a day in words.
 */
export function offeredDays(
  days: { first: string; last: string },
  who: { classTeacherSpans: readonly ClassTeacherSpan[]; iAmAdmin: boolean },
): { first: string; last: string } {
  if (who.iAmAdmin || who.classTeacherSpans.length === 0 || who.classTeacherSpans.some((s) => s.to === null)) return days;
  const lastEnd = who.classTeacherSpans.reduce((latest, s) => (s.to !== null && s.to > latest ? s.to : latest), "");
  return { first: days.first, last: lastEnd < days.last ? lastEnd : days.last };
}

/** Whether the person is the Section's Class teacher on that day, as the database counts it (both ends included). */
export function isClassTeacherOn(spans: readonly ClassTeacherSpan[], day: string): boolean {
  return spans.some((s) => s.from <= day && (s.to === null || s.to >= day));
}

/**
 * Whether a name is offered "Remove" (take the name away): to the Class teacher on
 * the day named for, and to the admin for a name an admin gave. The admin is
 * not offered a name the Class teacher gave, which the database would refuse
 * (register_name_taken), and a Class teacher whose time as one ends before
 * that day is not offered it either.
 */
export function canTakeNameAway(n: Naming, who: { classTeacherSpans: readonly ClassTeacherSpan[]; iAmAdmin: boolean }): boolean {
  return isClassTeacherOn(who.classTeacherSpans, n.day) || (who.iAmAdmin && n.namedByAdmin);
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
