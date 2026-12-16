/**
 * Whether her own absence may be sent as it is, at a school that offers a
 * kind of leave: her own day ahead is leave (#1219), and her own absence for
 * today is an emergency, with a reason from Unwell, Family emergency or Other
 * and a line of her own words (#897, #914). ownAbsenceProblem() in
 * app/actions/cover.ts asks it before report_absence(), which decides the same
 * and refuses with the hint `absence_<refusal>`; supabase/rls.integration.test.ts
 * compares the two on a real database.
 *
 * Pure: no Supabase, no React.
 */

import { isEmergencyReason } from "./copy";

export type OwnAbsenceRefusal = "ahead_is_leave" | "emergency_reason" | "emergency_words";

/**
 * Null when the absence may be sent. A first day before today is left to the
 * day check, which refuses it for everyone; `words` are her words with the
 * spaces around them taken off, null when none are left.
 */
export function ownAbsenceRefusal(
  today: string,
  startsOn: string,
  offersLeave: boolean,
  reason: string | null,
  words: string | null,
): OwnAbsenceRefusal | null {
  if (startsOn < today || !offersLeave) return null;
  if (startsOn > today) return "ahead_is_leave";
  if (!isEmergencyReason(reason)) return "emergency_reason";
  if (words === null || words === "") return "emergency_words";
  return null;
}
