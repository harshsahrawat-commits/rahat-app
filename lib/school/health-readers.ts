/**
 * Whether a member of staff sees a child's full health notes on his page: the
 * screen's half of the rule the database keeps in student_health_read
 * (migration 20261222040000). Harsh kept the list on 16 December 2026 (draft
 * card D-0029): the teachers who teach the child, his Class teacher, the
 * principal, the counsellor, the medical room and the admin. Everyone else on
 * the staff sees only the "In an emergency" box (child_emergency_card()).
 *
 * "health.see" is the see-only tick the Principal, Teacher and Counsellor
 * kinds hold, and the admin holds for every child; "health.manage" is the
 * medical room's, which reads too. A test on a real Postgres compares this
 * with what the database lets each person read (supabase/rls.integration.test.ts,
 * "full health notes reach only the people Harsh kept").
 *
 * Pure: the codes come from codes_for_child for this one child.
 */
export const HEALTH_READ_CODES = ["health.see", "health.manage"] as const;

export function seesFullHealth(isAdmin: boolean, codesForChild: readonly string[]): boolean {
  return isAdmin || HEALTH_READ_CODES.some((c) => codesForChild.includes(c));
}
