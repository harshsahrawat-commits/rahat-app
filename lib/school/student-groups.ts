/**
 * A school's houses, clubs and teams (docs/school-architecture.md, "Houses,
 * clubs and teams"; migration 20261223080000): what one may be called, the
 * colours a house may have, and which responsibility puts a teacher in charge
 * of each. The database decides all of it again; the test beside this file
 * reads the migration, so the two lists never part.
 */

import { cleanName } from "./validate";

export const STUDENT_GROUP_KINDS = ["house", "club", "team"] as const;
export type StudentGroupKind = (typeof STUDENT_GROUP_KINDS)[number];

export function isStudentGroupKind(value: unknown): value is StudentGroupKind {
  return typeof value === "string" && (STUDENT_GROUP_KINDS as readonly string[]).includes(value);
}

export const STUDENT_GROUP_NAME_MAX = 40;
export const STUDENT_GROUP_NOTE_MAX = 200;

/** A house's colour: the word the admin picks, and the ink its spot is drawn in. */
export const HOUSE_COLOURS = {
  red: { label: "Red", ink: "#C62828" },
  blue: { label: "Blue", ink: "#1E5AA8" },
  green: { label: "Green", ink: "#2E7D32" },
  yellow: { label: "Yellow", ink: "#F2B807" },
  orange: { label: "Orange", ink: "#E5701A" },
  purple: { label: "Purple", ink: "#6A3E9C" },
  pink: { label: "Pink", ink: "#E27AA5" },
  white: { label: "White", ink: "#FFFFFF" },
} as const;
export type HouseColour = keyof typeof HOUSE_COLOURS;

export function isHouseColour(value: unknown): value is HouseColour {
  return typeof value === "string" && Object.hasOwn(HOUSE_COLOURS, value);
}

/** The responsibility that puts a teacher in charge of each (lib/school/presets.ts). */
export const IN_CHARGE_CODE: Record<StudentGroupKind, string> = {
  house: "house_master",
  club: "club_in_charge",
  team: "club_in_charge",
};

/** How long studentGroupCalled() may come out: the longest name, a space and the longest kind. */
export const STUDENT_GROUP_CALLED_MAX = STUDENT_GROUP_NAME_MAX + 6;

/**
 * What to call one of them where its kind is not said beside it: its name,
 * with the kind after it when one of another kind shares the name. A club and
 * a team may both be called Football, and the same responsibility runs both.
 */
export function studentGroupCalled(all: readonly { kind: string; name: string }[], g: { kind: string; name: string }): string {
  const name = g.name.toLowerCase();
  const shared = all.some((x) => x.kind !== g.kind && x.name.toLowerCase() === name);
  return shared && !name.endsWith(` ${g.kind}`) ? `${g.name} ${g.kind}` : g.name;
}

/** What a child may be in a house, a club or a team, beside being in it (set_student_group_post()). */
export const STUDENT_GROUP_POSTS = ["captain", "vice_captain"] as const;
export type StudentGroupPost = (typeof STUDENT_GROUP_POSTS)[number];

export function isStudentGroupPost(value: unknown): value is StudentGroupPost {
  return typeof value === "string" && (STUDENT_GROUP_POSTS as readonly string[]).includes(value);
}

/** One of a child's admissions that was not entered in error: its first day, and its last once saved. */
export type ChildAdmission = { studentId: string; admittedOn: string; leftOn: string | null };

/**
 * The day a child with these admissions is in a house, a club or a team from,
 * when put in it today: today, or the first day of a stay at the school that
 * is still to come. Null for a child whose every stay is over, who may not be
 * put in one. change_student_group_children() decides it again; the
 * tenant-isolation case "Rahat puts on a card exactly the children the
 * database lets into a club" compares the two.
 */
export function firstDayInGroup(own: readonly ChildAdmission[], today: string): string | null {
  const days = own.filter((a) => a.leftOn === null || a.leftOn >= today).map((a) => (a.admittedOn > today ? a.admittedOn : today));
  return days.sort()[0] ?? null;
}

export type StudentGroupDetails = { name: string; colour: HouseColour | null; note: string | null };

/** What the admin typed, tidied and checked as the database will check it. */
export function checkStudentGroup(
  kind: StudentGroupKind,
  input: { name?: unknown; colour?: unknown; note?: unknown } | null | undefined,
): { ok: true; details: StudentGroupDetails } | { ok: false; wrong: "nameMissing" | "nameTooLong" | "noteTooLong" | "colour" } {
  const name = cleanName(input?.name);
  const note = cleanName(input?.note) || null;
  const colour = input?.colour || null;
  if (!name) return { ok: false, wrong: "nameMissing" };
  if (name.length > STUDENT_GROUP_NAME_MAX) return { ok: false, wrong: "nameTooLong" };
  if (note && note.length > STUDENT_GROUP_NOTE_MAX) return { ok: false, wrong: "noteTooLong" };
  if (colour !== null && (kind !== "house" || !isHouseColour(colour))) return { ok: false, wrong: "colour" };
  return { ok: true, details: { name, colour, note } };
}
