/**
 * Rahat's account kinds, and the one rule the app shares with the database
 * about them.
 *
 * THE ADMIN (docs/school-architecture.md, part 10) is a separate kind of staff
 * account: the school's control centre in Rahat. It is never a power added to
 * another account (owner's decision, 22 September 2026). Until the access rule
 * is rebuilt (#64), an admin passes every role list a principal, office member
 * or counsellor would pass, so no existing screen locks the admin out.
 *
 * This mirrors has_role() in the database (migration 20260922120000), which
 * admits an admin to every list. Health information is the one exception, and
 * it is enforced in the database (student_health_rw), not here: no screen reads
 * health yet. A future health screen must NOT gate on roleSatisfies(); it needs
 * an exact role check.
 */

/** The admin account kind, as stored in staff.role. */
export const ADMIN_ROLE = "admin";

/**
 * The role words staff.role can hold. Since step 4a (docs/staff-kinds.md) the
 * role is DERIVED from the person's kind of account: the five built-in kinds
 * keep their old words, and every other kind, Rahat's other defaults and the
 * school's own, derives "custom". The database keeps these as the global
 * 'role' vocabulary.
 */
export const ACCOUNT_KINDS = ["admin", "principal", "teacher", "office", "counselor", "custom"] as const;

/** The role every kind that is not one of the five built-in ones derives. */
export const CUSTOM_ROLE = "custom";

/** Whether a staff role satisfies a role list: it is on the list, or it is an
 * admin. Pure, so the app and its tests share it. */
export function roleSatisfies(role: string, roles: readonly string[]): boolean {
  return role === ADMIN_ROLE || roles.includes(role);
}

/** Whether a staff role is the admin account kind. */
export function isAdminRole(role: string | null | undefined): boolean {
  return role === ADMIN_ROLE;
}
