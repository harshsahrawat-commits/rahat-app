/**
 * Find or create the sign-in behind an email address for a member of staff
 * the admin is adding (docs/school-architecture.md, part 13, step 4: the
 * sign-in is created ready to use; the person signs in with a six-digit code).
 *
 * Two questions, in this order, and never a guess:
 *  1. public.auth_account_id (migration 20260929120000), service role only:
 *     does this address already have a sign-in? A teacher who moved schools,
 *     or a parent who also works at the school, keeps the account they have.
 *  2. Otherwise createUser with email_confirm, so a code can be sent at once
 *     (with public sign-ups off, an unconfirmed account is refused a code).
 *
 * A lookup that cannot answer refuses: linking a staff row to the wrong
 * account would hand a stranger the school's records, so the safe failure is
 * "try again", as app/actions/guardians.ts already decided for parents.
 */

import type { createAdminClient } from "@/lib/supabase/admin";

type AdminClient = ReturnType<typeof createAdminClient>;

export type AccountResolution =
  | { kind: "existing"; userId: string }
  | { kind: "created"; userId: string }
  | { kind: "failed"; error: string };

export const LOOKUP_FAILED = "Couldn't check that email address. Try again in a moment.";
export const CREATE_FAILED = "Couldn't create the sign-in. Try again in a moment.";

export async function resolveStaffAccount(admin: AdminClient, email: string): Promise<AccountResolution> {
  const lookup = await admin.rpc("auth_account_id", { addr: email });
  if (lookup.error) {
    console.error("[resolve-account] lookup failed:", lookup.error);
    return { kind: "failed", error: LOOKUP_FAILED };
  }
  if (typeof lookup.data === "string" && lookup.data) {
    return { kind: "existing", userId: lookup.data };
  }
  if (lookup.data !== null) {
    console.error("[resolve-account] lookup returned no answer:", lookup.data);
    return { kind: "failed", error: LOOKUP_FAILED };
  }
  const created = await admin.auth.admin.createUser({ email, email_confirm: true });
  const userId = created.data?.user?.id;
  if (!userId) {
    console.error("[resolve-account] createUser failed:", created.error);
    return { kind: "failed", error: CREATE_FAILED };
  }
  return { kind: "created", userId };
}
