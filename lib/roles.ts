/**
 * Rahat's account kinds, and the one rule the app shares with the database
 * about them.
 *
 * THE ADMIN (docs/school-architecture.md, part 10) is a separate kind of staff
 * account: the school's control centre in Rahat. It is never a power added to
 * another account (owner's decision, 22 September 2026). An admin passes every
 * role list a principal, office member or counsellor would pass, so no screen
 * locks the admin out.
 *
 * This mirrors has_role() in the database (migration 20261003180000), which
 * admits an admin to every list. Health is not a role's: the admin sees every
 * child's health through health.see, which the admin holds school-wide
 * (admin_holds(), #1051; migration 20261222040000), as other staff hold
 * theirs, and records none: only the medical room does (audit F-003;
 * migration 20261221200000). A screen that
 * shows health checks that ability, as the child's page does, not this rule.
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
