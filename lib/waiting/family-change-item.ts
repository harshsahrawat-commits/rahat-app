/**
 * A change a child's family made to his details, as an item of "For your
 * information" (app/[school]/information.ts), for the people Harsh named on
 * 21 December 2026 (the families-own-details plan, Q1 a): a new allergy,
 * condition, medicine or blood group for the child's Class teacher and the
 * medical room; a change of name or date of birth for the office, who keep
 * board registration and certificates. A phone, address or email change tells
 * nobody, and the child's page shows who made it.
 *
 * Who is told is the database's answer (family_changes_to_tell_me(),
 * migration 20261222130000), so this file only puts each row into words:
 * "Sunita Mehta (mother) changed Kabir Mehta's allergies", "Now: Allergic to
 * peanuts · Your class". It stays 30 days from the change, or until the
 * person clears it.
 *
 * Pure: no Supabase, no React.
 */

import { formatDate } from "@/lib/dates";
import type { Database } from "@/lib/supabase/database.types";
import type { InfoItem } from "./information";

export type FamilyChangeToTell = Database["public"]["Functions"]["family_changes_to_tell_me"]["Returns"][number];

/** Each detail inside a sentence. */
const DETAIL_WORDS: Record<string, string> = {
  blood_group: "blood group",
  conditions: "health conditions",
  allergies: "allergies",
  medicines: "regular medicines",
  full_name: "name",
  date_of_birth: "date of birth",
};

/** Why the person is told, as the second line says it. */
const TOLD_AS: Record<string, string> = {
  class_teacher: "Your class",
  medical_room: "Medical room",
  office: "For the school's records",
};

export const FAMILY_CHANGE_COPY = {
  what: (by: string, child: string, detail: string) => `${by} changed ${child}'s ${detail}`,
  now: (value: string) => `Now: ${value}`,
  removed: "Removed",
  action: "Open record",
} as const;

/** The key a change keeps in cleared_items: one change is one piece of news. */
export const familyChangeKey = (id: string) => `family-change:${id}`;

/** The longest value the line shows; the child's page has the rest. */
const LONGEST_SHOWN = 80;

export function familyChangeItem(slug: string, change: FamilyChangeToTell): InfoItem {
  const by = change.changed_by_relation?.trim() ? `${change.changed_by_name} (${change.changed_by_relation.trim()})` : change.changed_by_name;
  const shown = (v: string) => (v.length > LONGEST_SHOWN ? `${v.slice(0, LONGEST_SHOWN - 1).trimEnd()}…` : v);
  const value = change.new_value
    ? FAMILY_CHANGE_COPY.now(change.field === "date_of_birth" ? formatDate(change.new_value) : shown(change.new_value.replace(/\s+/g, " ")))
    : FAMILY_CHANGE_COPY.removed;
  return {
    key: familyChangeKey(change.id),
    what: FAMILY_CHANGE_COPY.what(by, change.student_name, DETAIL_WORDS[change.field] ?? change.field),
    detail: [value, TOLD_AS[change.told_as] ?? null].filter(Boolean).join(" · "),
    arrivedAt: change.changed_at,
    href: `/${slug}/students/${change.student_id}`,
    action: FAMILY_CHANGE_COPY.action,
  };
}

/**
 * The items of this school's "For your information": family_changes_to_tell_me()
 * answers for every school the person works at, so a teacher at two schools
 * reads each change only on the school it belongs to.
 */
export function familyChangeItems(slug: string, schoolId: string, changes: readonly FamilyChangeToTell[]): InfoItem[] {
  return changes.filter((c) => c.school_id === schoolId).map((c) => familyChangeItem(slug, c));
}
