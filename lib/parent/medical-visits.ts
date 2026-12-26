/**
 * A child's visits to the medical room as the parent endpoints hand them on
 * (Harsh, 22 December 2026: "Let's build medical room and library"): the
 * contract of GET /api/parent/children/[studentId]/medical-visits, which the
 * web app's child page and, later, the phone apps read.
 *
 * What a family reads is the database's answer (family_medical_visits(),
 * migration 20261223200000): every visit of its own child, but one the nurse
 * kept from the family only when the child was sent home, without the reason,
 * and a wrong entry only as a mistake.
 *
 * Built field by field, so a function that grows a column never widens what a
 * family is sent.
 */

import { dayInIndia, endingLine } from "@/lib/medical-room/visits";
import type { Database } from "@/lib/supabase/database.types";

type VisitRpcRow = Database["public"]["Functions"]["family_medical_visits"]["Returns"][number];

export type FamilyVisit = {
  id: string;
  cameAt: string;
  /** Empty for a visit whose reason was kept back, and for a wrong entry; so are details and given. */
  reason: string | null;
  details: string | null;
  given: string | null;
  /** Empty until the nurse writes how the visit ended. */
  outcome: string | null;
  leftAt: string | null;
  writtenBy: string;
  reasonKeptBack: boolean;
  inErrorAt: string | null;
};

/** The function's rows, already newest first. */
export function toFamilyVisits(rows: readonly VisitRpcRow[]): FamilyVisit[] {
  return rows.map((r) => ({
    id: r.id,
    cameAt: r.came_at,
    reason: r.reason,
    details: r.details,
    given: r.given,
    outcome: r.outcome,
    leftAt: r.left_at,
    writtenBy: r.written_by_name,
    reasonKeptBack: r.reason_kept_back,
    inErrorAt: r.in_error_at,
  }));
}

/**
 * What a family reads while nobody has written how today's visit ended. Never
 * "Still in the medical room", which the nurse's own page says: when she
 * forgets to finish a visit, a mother would read that in the evening with the
 * child at home beside her, or while she waits for him.
 */
export const NOT_ENDED = "Not yet marked as back in class or sent home";

/**
 * How the visit ended, for the family: "Sent home, 11:40 am", or today that it
 * is not written yet. Of an earlier visit nobody finished, nothing: that the
 * nurse did not write its end is the school's own matter.
 */
export function familyEnding(v: FamilyVisit, today: string): string | null {
  if (!v.outcome) return dayInIndia(v.cameAt) === today ? NOT_ENDED : null;
  return endingLine({ outcome: v.outcome, left_at: v.leftAt, came_at: v.cameAt }, today);
}
