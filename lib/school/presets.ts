/**
 * The post titles and responsibilities every school starts with, for each of
 * Rahat's twelve default kinds of account (the owner, 3 October 2026, #225;
 * docs/staff-kinds.md section 8). A school can rename, add or stop using any
 * of them; these are only where it starts.
 *
 * The database seeds the same lists into every school
 * (seed_default_staff_designations and seed_default_responsibilities in
 * supabase/migrations/20261003120000_staff_presets_and_abilities.sql); a test
 * keeps the two equal. The screens use this file to group titles by kind, to
 * suggest a teacher's usual Classes, and to say what a responsibility applies
 * to.
 *
 * Pure: no Supabase, no React.
 */

/** A preset post title: the kind it belongs to and the Classes it usually teaches. */
export type PresetPostTitle = {
  /** The kind's built-in key (lib/permissions/catalogue.ts, DEFAULT_KINDS). */
  kind: string;
  /** staff_designations.built_in_key: fixed, so a renamed title is still recognised. */
  key: string;
  name: string;
  /**
   * The Class levels this title usually teaches (class_levels.standard_level;
   * pre-primary Classes are 0 and below). Rahat offers these Classes first and
   * never limits to them. Null: any Class, or not a teaching title.
   */
  usualLevels: { from: number; to: number } | null;
};

export const PRESET_POST_TITLES: readonly PresetPostTitle[] = [
  { kind: "admin", key: "school_administrator", name: "School Administrator", usualLevels: null },
  { kind: "principal", key: "principal", name: "Principal", usualLevels: null },
  { kind: "principal", key: "vice_principal", name: "Vice Principal", usualLevels: null },
  { kind: "principal", key: "headmistress", name: "Headmistress", usualLevels: null },
  { kind: "principal", key: "headmaster", name: "Headmaster", usualLevels: null },
  { kind: "principal", key: "in_charge", name: "In-charge", usualLevels: null },
  { kind: "teacher", key: "pgt", name: "PGT", usualLevels: { from: 11, to: 12 } },
  { kind: "teacher", key: "tgt", name: "TGT", usualLevels: { from: 6, to: 10 } },
  { kind: "teacher", key: "prt", name: "PRT", usualLevels: { from: 1, to: 5 } },
  { kind: "teacher", key: "ntt", name: "NTT", usualLevels: { from: -3, to: 0 } },
  { kind: "teacher", key: "pet", name: "PET", usualLevels: null },
  { kind: "counselor", key: "counsellor_wellness_teacher", name: "Counsellor & Wellness Teacher", usualLevels: null },
  { kind: "counselor", key: "career_counsellor", name: "Career Counsellor", usualLevels: null },
  { kind: "counselor", key: "special_educator", name: "Special Educator", usualLevels: null },
  { kind: "office", key: "administrative_officer", name: "Administrative Officer", usualLevels: null },
  { kind: "office", key: "office_superintendent", name: "Office Superintendent", usualLevels: null },
  { kind: "office", key: "head_clerk", name: "Head Clerk", usualLevels: null },
  { kind: "office", key: "upper_division_clerk", name: "Upper Division Clerk", usualLevels: null },
  { kind: "office", key: "lower_division_clerk", name: "Lower Division Clerk", usualLevels: null },
  { kind: "office", key: "admissions_clerk", name: "Admissions Clerk", usualLevels: null },
  { kind: "office", key: "receptionist", name: "Receptionist", usualLevels: null },
  { kind: "accounts", key: "accounts_officer", name: "Accounts Officer", usualLevels: null },
  { kind: "accounts", key: "accountant", name: "Accountant", usualLevels: null },
  { kind: "accounts", key: "cashier", name: "Cashier", usualLevels: null },
  { kind: "medical", key: "medical_officer", name: "Medical Officer", usualLevels: null },
  { kind: "medical", key: "nurse", name: "Nurse", usualLevels: null },
  { kind: "medical", key: "compounder", name: "Compounder", usualLevels: null },
  { kind: "library_lab", key: "librarian", name: "Librarian", usualLevels: null },
  { kind: "library_lab", key: "library_assistant", name: "Library Assistant", usualLevels: null },
  { kind: "library_lab", key: "laboratory_assistant", name: "Laboratory Assistant", usualLevels: null },
  { kind: "library_lab", key: "laboratory_technical_assistant", name: "Laboratory Technical Assistant", usualLevels: null },
  { kind: "library_lab", key: "lab_attendant", name: "Lab Attendant", usualLevels: null },
  { kind: "transport", key: "transport_in_charge", name: "Transport In-charge", usualLevels: null },
  // Two user types of their own, who open only their own bus (the owner, 22
  // December 2026; docs/transport.md).
  { kind: "driver", key: "driver", name: "Driver", usualLevels: null },
  { kind: "marshal", key: "conductor", name: "Conductor", usualLevels: null },
  { kind: "marshal", key: "bus_attendant", name: "Bus Attendant", usualLevels: null },
  { kind: "marshal", key: "marshal", name: "Marshal", usualLevels: null },
  { kind: "support", key: "multi_tasking_staff", name: "Multi-Tasking Staff (Peon)", usualLevels: null },
  { kind: "support", key: "security_guard", name: "Security Guard", usualLevels: null },
  { kind: "support", key: "night_watchman", name: "Night Watchman", usualLevels: null },
  { kind: "support", key: "housekeeping", name: "Housekeeping", usualLevels: null },
  { kind: "support", key: "gardener", name: "Gardener", usualLevels: null },
  { kind: "support", key: "maintenance", name: "Maintenance", usualLevels: null },
];

/**
 * What a responsibility applies to: one Section (Class teacher), a set of
 * Classes or the whole school (In charge of a part of the school), one
 * subject (Head of department), or nothing beyond the person.
 */
export type ResponsibilityScope = "section" | "classes" | "subject" | "none";

/** A preset responsibility: the kind it is offered to and what it applies to. */
export type PresetResponsibility = {
  /** The kind's built-in key. The admin can still give it to anyone, and Add person offers some with every kind (offeredWithKind). */
  kind: string;
  /** The vocab code, fixed: the access rules recognise some by code. */
  code: string;
  label: string;
  scope: ResponsibilityScope;
};

export const PRESET_RESPONSIBILITIES: readonly PresetResponsibility[] = [
  { kind: "principal", code: "in_charge", label: "In charge of a part of the school", scope: "classes" },
  { kind: "principal", code: "examination_in_charge", label: "Examination in-charge", scope: "none" },
  { kind: "principal", code: "admissions_in_charge", label: "Admissions in-charge", scope: "none" },
  { kind: "principal", code: "discipline_in_charge", label: "Discipline in-charge", scope: "none" },
  // Who arranges cover for absent teachers, for some Classes or the whole
  // school; the principal arranges for any Class nobody holds it for
  // (migration 20261115060000; docs/timetable.md).
  { kind: "principal", code: "arrangement_in_charge", label: "Substitution in Charge", scope: "classes" },
  // Approves the leave of the staff who work in its Classes or are in its
  // departments, or of the whole school; the principal approves for anyone
  // nobody holds it for (migrations 20261117060000 and, for departments,
  // 20261222180000, audit F-059; docs/leave.md).
  { kind: "principal", code: "leave_approver", label: "Leave approver", scope: "classes" },
  // Enters the week of its Classes, on the grid or by upload, beside the
  // admin; bell times and rooms stay the admin's (audit F-250, named by
  // Harsh on 8 December 2026; migration 20261213100000; docs/timetable.md).
  { kind: "principal", code: "timetable_in_charge", label: "Timetable in Charge", scope: "classes" },
  { kind: "teacher", code: "head_of_department", label: "Head of department", scope: "subject" },
  { kind: "teacher", code: "subject_coordinator", label: "Subject coordinator", scope: "subject" },
  { kind: "teacher", code: "house_master", label: "House master or mistress", scope: "none" },
  { kind: "teacher", code: "club_in_charge", label: "Club or activity in-charge", scope: "none" },
  { kind: "teacher", code: "examination_duty", label: "Examination duty", scope: "none" },
  // The start-of-year reshuffle of children into Sections (#64, migration 20261003180000).
  { kind: "teacher", code: "section_allotment", label: "Section allotment", scope: "classes" },
];

/**
 * Responsibilities Add person offers whatever kind of account is chosen, not
 * only the kind the preset names: Section allotment is held by a person the
 * admin chooses, a teacher, an accountant or anyone else on staff (the owner,
 * 22 December 2026).
 */
const FOR_ANY_KIND: ReadonlySet<string> = new Set(["section_allotment"]);

/**
 * Whether Add person offers a responsibility with this kind of account: the
 * preset's own kind (`dutyKind`, as the school's list keeps it), or any kind
 * for the ones above, the school's own kinds among them. Not the Admin kind,
 * which places every child already, nor a kind that never signs in, which
 * could not open the work.
 */
export function offeredWithKind(
  duty: { code: string; kind: string | null },
  kind: { builtInKey: string | null; noSignIn: boolean },
): boolean {
  if (FOR_ANY_KIND.has(duty.code)) return kind.builtInKey !== "admin" && !kind.noSignIn;
  return duty.kind !== null && duty.kind === kind.builtInKey;
}

/** The preset a responsibility code is, if any. */
export function presetResponsibility(code: string): PresetResponsibility | null {
  return PRESET_RESPONSIBILITIES.find((r) => r.code === code) ?? null;
}

/**
 * The Class in a row's one-Class column that it may be named with: none for a
 * job given for Classes, which the database reads from its list alone, so that
 * column by itself reaches the whole school (#1578).
 */
export const oneClassNamed = (r: { code: string; class_level_id: string | null }) =>
  presetResponsibility(r.code)?.scope === "classes" ? null : r.class_level_id;

/**
 * Whether a Class of this level is one a title usually teaches. A title with
 * no usual levels (PET, a non-teaching title) suggests every Class, and a
 * Class with no level (one the admin answered "None of these" for) is never
 * held back: Rahat suggests and never limits.
 */
export function isUsualLevel(title: Pick<PresetPostTitle, "usualLevels"> | null, level: number | null): boolean {
  if (!title?.usualLevels || level === null) return true;
  return level >= title.usualLevels.from && level <= title.usualLevels.to;
}
