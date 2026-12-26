/**
 * A child's details as the family's page shows and changes them (the
 * families-own-details plan, P2): the contract of
 * GET and POST /api/parent/children/[studentId]/details, which the web app's
 * child page and, later, the phone apps use.
 *
 * The family holds the pen on these details (docs/school-architecture.md, "A
 * child's personal details are the family's"; audit F-001, F-004, F-007,
 * F-008, F-010): a change applies when it is saved, nobody approves it, and
 * the page keeps the old value, who changed it and when. The database decides
 * every rule (family_change_detail() and family_set_emergency_contact(),
 * migration 20261222110000; family_change_health(), 20261222130000, for the
 * child's standing health facts, which the medical room keeps too;
 * 20261225070000 for his gender and category, which official forms ask for); this file
 * only shapes what it answers and puts its refusals into words.
 *
 * A parent's contact email has its own endpoint (details/email), because a
 * new address is used only once a code emailed to it is typed back
 * (lib/parent/contact-email.ts, 20261222175000).
 *
 * Built field by field from the functions' rows, so a function that grows a
 * column never widens what a family is sent.
 */

import { categoryShown, genderShown } from "@/lib/admissions/gender-category";
import { formatDate } from "@/lib/dates";
import type { Database } from "@/lib/supabase/database.types";

type Fns = Database["public"]["Functions"];
type RecordRow = Fns["child_record"]["Returns"][number];
type ContactRow = Fns["child_family_contacts"]["Returns"][number];
type ChangeRow = Fns["child_detail_changes"]["Returns"][number];
type HealthRow = Fns["family_child_health"]["Returns"][number];
type EmergencyRow = Pick<Database["public"]["Tables"]["student_emergency_contacts"]["Row"], "position" | "full_name" | "relation" | "phone">;

/** The child's own details the family changes. */
export const CHILD_FIELDS = ["full_name", "date_of_birth", "gender", "social_category", "father_name", "mother_name", "aadhaar", "address"] as const;
/** A parent's details the family changes, each naming the parent. */
export const PARENT_FIELDS = ["parent_name", "parent_phone", "parent_pan", "parent_blood_group"] as const;

/** The child's standing health facts, which the family and the medical room keep (audit F-002 b, F-003). */
export const HEALTH_FIELDS = ["blood_group", "conditions", "allergies", "medicines"] as const;

export type ChildField = (typeof CHILD_FIELDS)[number];
export type HealthField = (typeof HEALTH_FIELDS)[number];
export type ParentField = (typeof PARENT_FIELDS)[number];
export type DetailField = ChildField | ParentField;

export function isChildField(value: unknown): value is ChildField {
  return typeof value === "string" && (CHILD_FIELDS as readonly string[]).includes(value);
}

export function isHealthField(value: unknown): value is HealthField {
  return typeof value === "string" && (HEALTH_FIELDS as readonly string[]).includes(value);
}

export function isParentField(value: unknown): value is ParentField {
  return typeof value === "string" && (PARENT_FIELDS as readonly string[]).includes(value);
}

/** The blood groups the database accepts, in the order the page offers them. */
export const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;

/** One of the child's parents, as the family's page lists them. */
export type FamilyParent = {
  id: string;
  name: string;
  /** "mother", "father", or what the school recorded; null when it recorded none. */
  relation: string | null;
  phone: string | null;
  pan: string | null;
  bloodGroup: string | null;
  /**
   * Whether this sign-in may name this parent as the one making a change and
   * change their details: a parent with no sign-in of their own, or the one
   * signed in now. A parent who signs in separately speaks for themselves
   * (family_speaks_for(), 20261222110000).
   */
  speaksFor: boolean;
  /** Whether this is the parent whose sign-in is in use now: the only one who sets a contact email here. */
  you: boolean;
  /**
   * The email Rahat writes to this parent at when they set one, checked with
   * a one-time code first (the families plan, reading 5; audit F-011 b;
   * 20261222175000). Only a parent holding a sign-in has one.
   */
  contactEmail: string | null;
};

/** One of the child's emergency contacts other than the parents (plan reading 7). */
export type EmergencyContact = { position: 1 | 2; name: string; relation: string; phone: string };

/** One saved change, newest first. */
export type DetailChange = {
  id: string;
  field: string;
  /** The parent a parent's detail belongs to. */
  parentId: string | null;
  /** Which emergency contact, 1 or 2. */
  position: number | null;
  oldValue: string | null;
  newValue: string | null;
  byName: string;
  byRelation: string | null;
  at: string;
};

export type ChildDetails = {
  fullName: string;
  dateOfBirth: string | null;
  /** One of GENDERS and one of CATEGORIES (lib/admissions/gender-category.ts), or null until the family picks it. */
  gender: string | null;
  socialCategory: string | null;
  fatherName: string | null;
  motherName: string | null;
  aadhaar: string | null;
  /** The family's one address, the same on every child's page (F-007). */
  address: string | null;
  parents: FamilyParent[];
  emergencyContacts: EmergencyContact[];
  /** His standing health facts; the school's dated notes are never on the family's page. */
  health: Record<HealthField, string | null>;
  changes: DetailChange[];
};

/**
 * Whether the signed-in family may speak for a parent: the same rule as
 * family_speaks_for() in the database, which refuses any other. Kept here so
 * the page offers only the parents it may name; `supabase/rls.integration.test.ts`
 * compares the two on a real database.
 */
export function speaksFor(parent: { id: string; holdsSignIn: boolean }, myGuardianId: string | null): boolean {
  return !parent.holdsSignIn || parent.id === myGuardianId;
}

/**
 * Where the tab keeps "Who is this?": per school and per sign-in, so the next
 * person to sign in on the same tab (a shared phone) is asked again rather than
 * speaking as whoever the last one picked.
 */
export function whoKey(schoolId: string, signedIn: string): string {
  return `rahat:family-who:${schoolId}:${signedIn}`;
}

export function toChildDetails(
  fullName: string,
  record: RecordRow | null,
  contacts: readonly ContactRow[],
  emergency: readonly EmergencyRow[],
  changes: readonly ChangeRow[],
  myGuardianId: string | null,
  health: HealthRow | null = null,
): ChildDetails {
  return {
    fullName,
    dateOfBirth: record?.date_of_birth ?? null,
    gender: record?.gender ?? null,
    socialCategory: record?.social_category ?? null,
    fatherName: record?.father_name ?? null,
    motherName: record?.mother_name ?? null,
    aadhaar: record?.aadhaar ?? null,
    address: record?.address ?? null,
    parents: contacts.map((c) => ({
      id: c.guardian_id,
      name: c.full_name,
      relation: c.relation,
      phone: c.phone,
      pan: c.pan,
      bloodGroup: c.blood_group,
      speaksFor: speaksFor({ id: c.guardian_id, holdsSignIn: c.holds_sign_in }, myGuardianId),
      you: c.holds_sign_in && c.guardian_id === myGuardianId,
      contactEmail: c.contact_email ?? null,
    })),
    emergencyContacts: [...emergency]
      .filter((e) => e.position === 1 || e.position === 2)
      .sort((a, b) => a.position - b.position)
      .map((e) => ({ position: e.position as 1 | 2, name: e.full_name, relation: e.relation, phone: e.phone })),
    health: {
      blood_group: health?.blood_group ?? null,
      conditions: health?.conditions ?? null,
      allergies: health?.allergies ?? null,
      medicines: health?.medicines ?? null,
    },
    changes: changes.map((c) => ({
      id: c.id,
      field: c.field,
      parentId: c.guardian_id,
      position: c.position,
      oldValue: c.old_value,
      newValue: c.new_value,
      byName: c.changed_by_name,
      byRelation: c.changed_by_relation,
      at: c.changed_at,
    })),
  };
}

// ── Words ────────────────────────────────────────────────────────────────────

/** The label of each detail, on the page and in its history. */
export const FIELD_LABELS: Record<ChildField, string> = {
  full_name: "Full name",
  date_of_birth: "Birth date",
  gender: "Gender",
  social_category: "Category",
  father_name: "Father's name",
  mother_name: "Mother's name",
  aadhaar: "Aadhaar",
  address: "Address",
};

export const HEALTH_LABELS: Record<HealthField, string> = {
  blood_group: "Blood group",
  conditions: "Conditions",
  allergies: "Allergies",
  medicines: "Medicines",
};

export const PARENT_FIELD_LABELS: Record<ParentField, string> = {
  parent_name: "Name",
  parent_phone: "Phone",
  parent_pan: "PAN",
  parent_blood_group: "Blood group",
};

/** The same, inside a sentence: "Rajesh Mehta's phone". */
const PARENT_FIELD_WORDS: Record<ParentField, string> = {
  parent_name: "name",
  parent_phone: "phone",
  parent_pan: "PAN",
  parent_blood_group: "blood group",
};

/** "Sunita Mehta (mother)", the way the page names a parent. */
export function parentLabel(name: string, relation: string | null): string {
  return relation && relation.trim() !== "" ? `${name} (${relation.trim()})` : name;
}

/** An Aadhaar number in the groups of four it is printed in: "2345 6789 0123". */
export function aadhaarShown(digits: string): string {
  return /^[0-9]{12}$/.test(digits) ? digits.replace(/(\d{4})(?=\d)/g, "$1 ") : digits;
}

/** A value as the page shows it: a date of birth as a date, a gender or a category in words, an Aadhaar number in groups. */
export function valueShown(field: string, value: string): string {
  if (field === "date_of_birth") return formatDate(value);
  if (field === "gender") return genderShown(value);
  if (field === "social_category") return categoryShown(value);
  if (field === "aadhaar") return aadhaarShown(value);
  return value;
}

/**
 * What the official forms ask of every child and the family has not given
 * yet, named before it confirms the details. Not a parent's name or an
 * Aadhaar number: not every family has one to give.
 */
export function stillEmpty(details: Pick<ChildDetails, "dateOfBirth" | "gender" | "socialCategory">): string[] {
  const asked = { date_of_birth: details.dateOfBirth, gender: details.gender, social_category: details.socialCategory };
  return (Object.keys(asked) as (keyof typeof asked)[]).filter((field) => !asked[field]).map((field) => FIELD_LABELS[field]);
}

/**
 * What a saved change is about, for its line in the history: "Date of
 * birth", "Rajesh Mehta's phone", "Emergency contact 2". A parent's detail
 * names the parent by the name the page lists now, or "A parent's" when the
 * parent is no longer on the child's record.
 */
export function changeLabel(change: Pick<DetailChange, "field" | "parentId" | "position">, parents: readonly Pick<FamilyParent, "id" | "name">[]): string {
  if (isChildField(change.field)) return FIELD_LABELS[change.field];
  if (isHealthField(change.field)) return HEALTH_LABELS[change.field];
  if (change.field === "emergency_contact") return `Emergency contact ${change.position ?? ""}`.trim();
  if (change.field === "parent_contact_email") {
    const parent = parents.find((p) => p.id === change.parentId);
    return parent ? `${parent.name}'s contact email` : "A parent's contact email";
  }
  if (isParentField(change.field)) {
    const parent = parents.find((p) => p.id === change.parentId);
    const word = PARENT_FIELD_WORDS[change.field];
    return parent ? `${parent.name}'s ${word}` : `A parent's ${word}`;
  }
  return change.field;
}

/**
 * "Updated by Sunita Mehta (mother), 3 January": who made the change and the
 * day, in India; the year only when it is not this year (the approved check
 * of 2 December 2026).
 */
export function updatedBy(change: Pick<DetailChange, "byName" | "byRelation" | "at">, today: string): string {
  return `Updated by ${parentLabel(change.byName, change.byRelation)}, ${dayOf(change.at, today)}`;
}

function dayOf(at: string, today: string): string {
  const instant = new Date(at);
  if (Number.isNaN(instant.getTime())) return at;
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", day: "numeric", month: "long", year: "numeric" }).formatToParts(instant);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const year = get("year");
  return year === today.slice(0, 4) ? `${get("day")} ${get("month")}` : `${get("day")} ${get("month")} ${year}`;
}

/** Why a change was refused, in the family's words, from the database's hint. */
export const DETAIL_REFUSALS: Record<string, string> = {
  full_name: "Write the full name, up to 80 letters.",
  father_name: "A name is at most 80 letters.",
  mother_name: "A name is at most 80 letters.",
  date_of_birth: "Pick a real day, not after today.",
  gender: "Pick a gender from the list.",
  social_category: "Pick a category from the list.",
  aadhaar: "An Aadhaar number has 12 digits.",
  address: "An address is at most 300 letters.",
  parent_name: "Write the name, up to 80 letters.",
  parent_phone: "Write a 10-digit mobile number.",
  parent_pan: "A PAN is five letters, four digits and a letter, like ABCDE1234F.",
  parent_blood_group: "Pick a blood group from the list.",
  blood_group: "Pick a blood group from the list.",
  conditions: "Write at most 500 letters.",
  allergies: "Write at most 500 letters.",
  medicines: "Write at most 500 letters.",
  emergency_name: "A name is at most 80 letters.",
  emergency_relation: "Say who they are to the child, up to 40 letters.",
  emergency_phone: "Write a 10-digit mobile number.",
  position: "A child has at most two emergency contacts.",
  who: "Pick who is making this change.",
  guardian: "Only that parent can change their own details, from their own sign-in.",
  field: "That detail can't be changed here.",
};

export function isDetailHint(hint: unknown): hint is string {
  return typeof hint === "string" && Object.prototype.hasOwnProperty.call(DETAIL_REFUSALS, hint);
}
