/**
 * Canonical waitlist role options — the SINGLE source of truth. The marketing
 * waitlist form renders these as its dropdown (it imports this array, it does not
 * keep its own list), and the /api/waitlist route allowlists the submitted role
 * against the same set before storing it. Keeping both sides on this one array is
 * what stops the form from offering a label the server then silently drops to ""
 * (the bug this replaced: the form showed these design labels while the route
 * allowlisted a different, granular set, so every role but "Other" was lost).
 */
export const WAITLIST_ROLES = [
  "Teacher",
  "Principal / Head",
  "Admin / Office staff",
  "Trustee / Owner",
  "Parent",
  "Other",
] as const;

export type WaitlistRole = (typeof WAITLIST_ROLES)[number];

export function isWaitlistRole(value: unknown): value is WaitlistRole {
  return (
    typeof value === "string" &&
    (WAITLIST_ROLES as readonly string[]).includes(value)
  );
}
