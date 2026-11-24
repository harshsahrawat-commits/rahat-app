"use server";

/**
 * Checking entry-level claims (docs/admissions.md, step 15): run Rahat's own
 * checks on a scheme's unchecked claims, and the office's decision on one
 * claim (accept it, with a typed locality's band; refuse it with a reason; or
 * put it back to unchecked). Whoever holds "admit children" (pupils.admit)
 * decides, as for applications (the owner, 5 October 2026), the admin among
 * them since #1025. The database holds the same rules (check_entry_claims and
 * decide_entry_claim, migration 20261006240000); the checks here come first
 * so a refusal arrives in plain words. The school comes from the address (#34).
 */

import { revalidatePath } from "next/cache";
import { claimsCopy } from "@/app/[school]/admissions/entry-level/claims/copy";
import { isClaimStatus, isReason, MAX_NOTE } from "@/lib/admissions/entry-claim-checks";
import { can } from "@/lib/permissions/check";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction, type StaffActor } from "@/lib/school/staff-actor";
import { DEFAULT_TERMS } from "@/lib/terms";

const words = claimsCopy(DEFAULT_TERMS).errors;

export type ClaimResult = { ok: true } | { ok: false; error: string };
export type CheckResult = { ok: true; accepted: number; refused: number; left: number } | { ok: false; error: string };

type Gate = { ok: true; actor: StaffActor } | { ok: false; error: string };

/** Whoever holds "admit children" in the school from the address; not the admin, who only sees. */
async function gate(slug: string): Promise<Gate> {
  const g = await staffForAction(slug);
  if (!g.ok) return { ok: false, error: g.refusal === "try_again" ? words.tryAgain : g.refusal === "sign_in" ? words.signIn : words.notAllowed };
  if (!can(g.actor, "pupils.admit")) return { ok: false, error: words.notAllowed };
  return g;
}

function refusal(error: { code?: string; hint?: string | null; message?: string }, where: string): { ok: false; error: string } {
  if (error.hint === "entry_claim_moved") return { ok: false, error: words.moved };
  if (error.hint === "entry_claim_invalid") return { ok: false, error: words.invalid };
  if (error.hint === "entry_claim_unknown") return { ok: false, error: words.gone };
  if (error.hint === "entry_claims_not_allowed" || error.code === "42501") return { ok: false, error: words.notAllowed };
  console.error(`[entry-claims] ${where} failed:`, error);
  return { ok: false, error: words.couldntSave };
}

/** Settles the scheme's unchecked claims that Rahat's own records can, and says how many. */
export async function checkClaims(slug: string, schemeId: string): Promise<CheckResult> {
  if (!isUuid(schemeId)) return { ok: false, error: words.gone };
  const g = await gate(slug);
  if (!g.ok) return g;
  const { data, error } = await g.actor.supabase.rpc("check_entry_claims", { p_scheme_id: schemeId });
  if (error) return refusal(error, "check");
  revalidatePath("/[school]", "layout");
  const counts = (data ?? {}) as { accepted?: number; refused?: number; left?: number };
  return { ok: true, accepted: counts.accepted ?? 0, refused: counts.refused ?? 0, left: counts.left ?? 0 };
}

/**
 * Accepts or refuses one claim, or puts it back to unchecked, from the status
 * the page showed. A refusal needs a reason; a typed locality is accepted with
 * the band it is placed in.
 */
export async function decideClaim(
  slug: string,
  claimId: string,
  seen: string,
  status: string,
  reason: string | null,
  note: string,
  band: string | null,
): Promise<ClaimResult> {
  if (!isUuid(claimId) || !isClaimStatus(seen) || !isClaimStatus(status)) return { ok: false, error: words.gone };
  if (status === "refused" && !isReason(reason)) return { ok: false, error: words.reason };
  if (band !== null && (!isUuid(band) || status !== "accepted")) return { ok: false, error: words.invalid };
  const tidied = note.trim().replace(/\s+/g, " ");
  if (tidied.length > MAX_NOTE) return { ok: false, error: words.noteTooLong };
  const g = await gate(slug);
  if (!g.ok) return g;
  const { error } = await g.actor.supabase.rpc("decide_entry_claim", {
    p_claim_id: claimId,
    p_seen: seen,
    p_status: status,
    p_reason: status === "refused" ? (reason ?? undefined) : undefined,
    p_note: status === "unchecked" ? undefined : tidied || undefined,
    p_band: band ?? undefined,
  });
  if (error) return refusal(error, "decide");
  revalidatePath("/[school]", "layout");
  return { ok: true };
}
