/**
 * Which families have agreed that the school keeps their child's record in
 * Rahat, Section by Section on the Students page, and each parent's answer on
 * the child's record, for whoever admits children (the owner, 22 December
 * 2026, option A; docs/parents-consent.md). The database decides who reads
 * them and which answer stands (families_consent(), child_consents(),
 * 20261225030000), and answers nothing while no family is asked.
 *
 * Pure: no Supabase, no React.
 */

import { daysOver } from "@/lib/leaving/leaver-days";
import { answerLine } from "@/lib/parent/consent";
import type { Database } from "@/lib/supabase/database.types";
import { confirmLines } from "./confirmation";
import type { ClassRow } from "./read";

/** Where the list is on the page, for landing back on it. */
export const CONSENT_ANCHOR = "consent";

/** As families_consent() answers; the children in no Section yet are the row with none, which the generated types do not say. */
export type SectionConsentRow = { section_id: string | null; children: string[]; waiting: string[]; not_agreed: string[] };

/** One line of the list. */
export type ConsentSection = { key: string; label: string; count: number; notAgreed: string[]; waiting: string[] };

/** One line for each Section the person admits children for, in the order of the Confirmation list above it. */
export function consentLines(classes: readonly ClassRow[], rows: readonly SectionConsentRow[], unplaced: string): ConsentSection[] {
  const no = new Set(rows.flatMap((r) => r.not_agreed));
  return confirmLines(classes, rows.map((r) => ({ section_id: r.section_id, children: r.children, not_confirmed: [...r.not_agreed, ...r.waiting] })), unplaced).map((l) => ({
    key: l.key,
    label: l.label,
    count: l.count,
    notAgreed: l.open.filter((id) => no.has(id)),
    waiting: l.open.filter((id) => !no.has(id)),
  }));
}

type AnswerRow = Database["public"]["Functions"]["child_consents"]["Returns"][number];

/** What the child's record says: each parent's answer that stands, the ones they replaced, and whether the page in force still waits. */
export type OfficeConsent = { waiting: boolean; standing: string[]; earlier: string[] };

/** `inForce`: the version families are asked about now, or none while nobody is asked. */
export function officeConsent(rows: readonly AnswerRow[], inForce: number | null): OfficeConsent | null {
  if (inForce === null && rows.length === 0) return null;
  const line = (r: AnswerRow) => answerLine({ agreed: r.agreed, at: r.answered_at, byName: r.parent_name, byRelation: r.relation });
  const standing = rows.filter((r) => r.stands);
  return {
    waiting: inForce !== null && !standing.some((r) => r.version === inForce),
    standing: standing.map(line),
    earlier: rows.filter((r) => !r.stands).map(line),
  };
}

/** The days a family still opens Rahat after a child's last day (family_window_open(), 20261202200000). */
export const FAMILY_DAYS = 90;

/**
 * Whether a child's parents are still asked, so the record says "Not answered"
 * for exactly the families Rahat asks: a child who left last week is still
 * asked about, one whose family no longer opens Rahat is not. The database
 * decides the same in family_consent_school(); a test on a real database
 * compares the two. A person who may not read the last day goes by whether the
 * child is in a Section today.
 */
export function familyAsked(r: { archived: boolean; leftOn: string | null; readsLastDay: boolean; placedToday: boolean; familyDays: number; today: string }): boolean {
  if (r.archived) return false;
  return r.readsLastDay ? !daysOver(r.leftOn, r.familyDays, r.today) : r.placedToday;
}
