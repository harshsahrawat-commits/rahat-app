"use server";

/**
 * Taking a parent's sign-in off a guardian record: "Take the sign-in away" on
 * the child's record (docs/admissions.md, step 9a), the undo for a sign-in
 * given to the wrong person, or one a family no longer wants.
 *
 * Parents get their sign-in when the office accepts their child's application
 * (step 9) or gives it from the child's record (step 9a,
 * app/actions/parent-sign-in.ts), made ready to use with a plain welcome email
 * (#3). The invitation-link code this file once held was retired with step 9.
 *
 * Only whoever holds "admit children" (pupils.admit, the office by default)
 * may, the same rule as giving a sign-in (#239). The database holds it too, on
 * the column itself (guardians_user_id_privileged, migration 20261005240000),
 * so it stands when this action is bypassed.
 *
 * WHAT IT CLEARS, AND WHAT IT LEAVES ALONE. It sets user_id to null on one
 * guardian row of the school in the address, as a compare-and-set against the
 * sign-in it read, and clears the answers that sign-in gave on the row's links
 * (lib/admissions/parent-sign-in.ts). It does not delete the guardian record:
 * the family stays on the register, and guardians have no delete path. It
 * does not delete the sign-in either, which may be a parent's at another Rahat
 * school. The ledger gets ids and a count, never the sign-in.
 *
 * The school comes from the address (#34).
 */

import { revalidatePath } from "next/cache";
import { takeParentSignInAway } from "@/lib/admissions/parent-sign-in";
import { can } from "@/lib/permissions/check";
import { staffForAction } from "@/lib/school/staff-actor";

const NOT_ALLOWED = "Only staff who admit children can do this.";
const TRY_AGAIN = "Couldn't reach Rahat just now. Try again in a moment.";

const REASONS = {
  gone: "That parent is no longer on the register.",
  none: "That parent doesn't have a sign-in to remove.",
  unreachable: TRY_AGAIN,
  failed: "Couldn't save. Try again in a moment.",
} as const;

export type UnlinkParentAccountResult = { ok: true; guardianId: string } | { ok: false; error: string };

export async function unlinkParentAccount(slug: string, input: { guardianId: string }): Promise<UnlinkParentAccountResult> {
  const guardianId = (input?.guardianId ?? "").trim();
  if (!guardianId) return { ok: false, error: "Pick a parent first." };

  const gate = await staffForAction(slug);
  if (!gate.ok) {
    return { ok: false, error: gate.refusal === "sign_in" ? "Sign in again." : gate.refusal === "try_again" ? TRY_AGAIN : NOT_ALLOWED };
  }
  const { actor } = gate;
  if (!can(actor, "pupils.admit")) return { ok: false, error: NOT_ALLOWED };

  // Read through the caller's own session first: another school's guardian
  // reads back as nothing and gets the same calm answer as a missing one, so
  // the refusal never confirms that the id exists somewhere else.
  const outcome = await takeParentSignInAway(actor, guardianId);
  if (!outcome.ok) return { ok: false, error: REASONS[outcome.reason] };
  revalidatePath("/[school]", "layout");
  return { ok: true, guardianId };
}
