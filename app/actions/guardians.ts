"use server";

/**
 * Taking a parent's sign-in off a guardian record: the undo for a sign-in
 * given to the wrong person.
 *
 * Parents get their sign-in when the office accepts their child's
 * application (docs/admissions.md, step 9; lib/admissions/parent-sign-in.ts),
 * made ready to use with a plain welcome email (#3). So this file no longer
 * gives one: the invitation-link code it held, which sent Supabase's invite
 * email with a link, was retired with that step.
 *
 * Only whoever holds "admit children" (pupils.admit, the office by default)
 * may, the same rule as giving a sign-in (#239). The database holds it too, on
 * the column itself (guardians_user_id_privileged, migration 20261005240000),
 * so it stands when this action is bypassed.
 *
 * WHAT IT CLEARS, AND WHAT IT LEAVES ALONE. It sets user_id to null on one
 * guardian row of the school in the address, and that is the whole write. It
 * does not delete the guardian record: the family stays on the register, and
 * guardians have no delete path. It does not delete the sign-in either, which
 * may be a parent's at another Rahat school; nothing here holds the secret
 * key. The clear is a compare-and-set scoped to the row's id and school, so a
 * second removal matches nothing and another school's row is never touched.
 * The ledger gets ids and a count, never the sign-in.
 *
 * No screen calls it yet. The school comes from the address (#34).
 */

import { revalidatePath } from "next/cache";
import { recordEvent } from "@/lib/events";
import { can } from "@/lib/permissions/check";
import { staffForAction } from "@/lib/school/staff-actor";

const NOT_ALLOWED = "Only staff who admit children can do this.";

export type UnlinkParentAccountResult = { ok: true; guardianId: string } | { ok: false; error: string };

export async function unlinkParentAccount(slug: string, input: { guardianId: string }): Promise<UnlinkParentAccountResult> {
  const guardianId = (input?.guardianId ?? "").trim();
  if (!guardianId) return { ok: false, error: "Pick a parent first." };

  const gate = await staffForAction(slug);
  if (!gate.ok) {
    return {
      ok: false,
      error: gate.refusal === "sign_in" ? "Sign in again." : gate.refusal === "try_again" ? "Couldn't reach Rahat just now. Try again in a moment." : NOT_ALLOWED,
    };
  }
  const { actor } = gate;
  if (!can(actor, "pupils.admit")) return { ok: false, error: NOT_ALLOWED };
  const { supabase, schoolId } = actor;

  // Ownership pre-check through the caller's own session: the guardian must be
  // on this school's register. Another school's guardian reads back as nothing
  // and gets the same calm answer as a missing one, so the refusal never
  // confirms that the id exists somewhere else.
  const { data: guardian } = await supabase.from("guardians").select("id").eq("id", guardianId).eq("school_id", schoolId).maybeSingle();
  if (!guardian) return { ok: false, error: "That parent is no longer on the register." };

  const { data: cleared, error: clearError } = await supabase
    .from("guardians")
    .update({ user_id: null })
    .eq("id", guardianId)
    .eq("school_id", schoolId)
    .not("user_id", "is", null)
    .select("id");
  if (clearError) {
    console.error("[guardians] sign-in removal failed:", clearError);
    return { ok: false, error: "Couldn't save. Try again in a moment." };
  }
  // Zero rows is not an error: this guardian never held a sign-in, or someone
  // removed it first. Never report a removal that did not happen.
  if (!cleared || cleared.length === 0) return { ok: false, error: "That parent doesn't have a sign-in to remove." };

  await recordEvent(supabase, {
    schoolId,
    actorId: actor.staffId,
    entityType: "guardian",
    entityId: guardianId,
    action: "guardian.account_unlinked",
    payload: { guardian_id: guardianId, unlinked_count: cleared.length },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, guardianId };
}
