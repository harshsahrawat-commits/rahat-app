/**
 * A child's details confirmation and the school's open checks, as the family's
 * page and the staff child page show them (the families plan, P5; audit F-009 a
 * and F-005 a). The database decides who reads them and when a confirmation is
 * due (child_details_confirmation(), child_detail_checks(), migration
 * 20261222185000); this module only turns its rows into words.
 */
import { todayInIndia } from "@/lib/attendance/register";
import { FIELD_LABELS, isChildField, isParentField, parentLabel } from "@/lib/parent/details";

export type ConfirmationRow = {
  needed_since: string | null;
  reason: string | null;
  confirmed_at: string | null;
  confirmed_by_name: string | null;
  confirmed_by_relation: string | null;
};

export type CheckRow = { id: string; field: string; note: string | null; asked_by_name: string; asked_at: string };

export type Confirmation = {
  /** Since when a confirmation is due: the session's start or the school's latest ask; null when neither has come. */
  neededSince: string | null;
  /** When the family confirmed since it was last due; null while Unconfirmed. */
  confirmedAt: string | null;
  byName: string | null;
  byRelation: string | null;
  /** The reason the school gave when it asked again ("Trip to Jaipur on 10 Jan"), if an ask made it due. */
  reason: string | null;
};

export type DetailCheck = { id: string; field: CheckField; note: string | null; askedBy: string; askedAt: string };

/** The details the office may ask a family to check, as ask_family_to_check() lists them. */
export const CHECK_FIELDS = [
  "full_name",
  "date_of_birth",
  "gender",
  "social_category",
  "father_name",
  "mother_name",
  "aadhaar",
  "address",
  "parent_name",
  "parent_phone",
  "parent_pan",
  "parent_blood_group",
  "emergency_contact",
] as const;
export type CheckField = (typeof CHECK_FIELDS)[number];

export function isCheckField(value: unknown): value is CheckField {
  return typeof value === "string" && (CHECK_FIELDS as readonly string[]).includes(value);
}

const PARENT_CHECK_LABELS: Record<"parent_name" | "parent_phone" | "parent_pan" | "parent_blood_group", string> = {
  parent_name: "A parent's name",
  parent_phone: "A parent's phone",
  parent_pan: "A parent's PAN",
  parent_blood_group: "A parent's blood group",
};

/** A detail's name in a check: "Address", "A parent's phone", "Emergency contact". */
export function checkLabel(field: CheckField): string {
  if (isChildField(field)) return FIELD_LABELS[field];
  if (isParentField(field)) return PARENT_CHECK_LABELS[field];
  return "Emergency contact";
}

/** A note is at most 200 letters, a reason 120, as the database keeps them. */
export const NOTE_LONGEST = 200;
export const REASON_LONGEST = 120;

export function toConfirmation(row: ConfirmationRow | null): Confirmation | null {
  if (!row) return null;
  // The database says "-infinity" when no session has started and nobody asked.
  const since = row.needed_since && !Number.isNaN(new Date(row.needed_since).getTime()) ? row.needed_since : null;
  return { neededSince: since, confirmedAt: row.confirmed_at, byName: row.confirmed_by_name, byRelation: row.confirmed_by_relation, reason: row.reason };
}

export function toChecks(rows: readonly CheckRow[]): DetailCheck[] {
  return rows
    .filter((row) => isCheckField(row.field))
    .map((row) => ({ id: row.id, field: row.field as CheckField, note: row.note, askedBy: row.asked_by_name, askedAt: row.asked_at }));
}

/**
 * The latest ask or check the family's page shows: a confirmation from that
 * page answers what the school asked up to then and nothing later, so a tap on
 * an old page never answers a request nobody read (family_confirm_details()).
 * Compared as the database wrote them, to the microsecond.
 */
export function asksSeen(confirmation: Pick<Confirmation, "neededSince">, checks: readonly Pick<DetailCheck, "askedAt">[]): string | null {
  return [confirmation.neededSince, ...checks.map((c) => c.askedAt)].reduce<string | null>((a, b) => (a === null || (b !== null && b > a) ? b : a), null);
}

/** Whether the family is to confirm now: never before a school's first session begins, unless the school asked. */
export function isDue(confirmation: Pick<Confirmation, "neededSince" | "confirmedAt">): boolean {
  return confirmation.confirmedAt === null && confirmation.neededSince !== null;
}

/**
 * Whether the school's own ask made the confirmation due, not the start of a
 * session. The ask may carry no reason, so the time tells: a session falls due
 * at the first moment of its first day in India (family_session_since()), an
 * ask at the moment the office sent it. supabase/rls.integration.test.ts
 * compares the two on a real database.
 */
export function dueByAsk(confirmation: Pick<Confirmation, "neededSince" | "confirmedAt">): boolean {
  if (!isDue(confirmation)) return false;
  const since = new Date(confirmation.neededSince!);
  return since.getTime() !== new Date(`${todayInIndia(since)}T00:00:00+05:30`).getTime();
}

/**
 * "Confirmed by Sunita Mehta (mother), 2 April 2027", "Unconfirmed", or "Not
 * due yet" before a school's first session begins: the state line both pages
 * show (check 6 of the plan). The year is always shown,
 * because a confirmation belongs to a session.
 */
export function confirmationLine(confirmation: Confirmation): string {
  if (!confirmation.confirmedAt && !isDue(confirmation)) return "Not due yet";
  if (!confirmation.confirmedAt || !confirmation.byName) return "Unconfirmed";
  return `Confirmed by ${parentLabel(confirmation.byName, confirmation.byRelation)}, ${longDay(confirmation.confirmedAt)}`;
}

/** "Mrs Gupta asked you to check the address": the family's line for one open check. */
export function checkLine(check: Pick<DetailCheck, "field" | "askedBy">): string {
  const label = checkLabel(check.field);
  return `${check.askedBy} asked you to check: ${label}`;
}

function longDay(at: string): string {
  const instant = new Date(at);
  if (Number.isNaN(instant.getTime())) return at;
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", day: "numeric", month: "long", year: "numeric" }).format(instant);
}

/** Why the office's ask was refused, from the database's hint. */
export const ASK_REFUSALS: Record<string, string> = {
  field: "Pick the detail to check.",
  note: `A note is at most ${NOTE_LONGEST} letters.`,
  reason: `A reason is at most ${REASON_LONGEST} letters.`,
  students: "Too many children at once.",
};
