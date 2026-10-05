"use server";

/**
 * Give an accepted application's parent their sign-in again, when it could
 * not be given on accepting (docs/admissions.md, step 9): the "Try again" on
 * the Accept page and "Give the sign-in" on the application's page. Only
 * whoever holds "admit children" (pupils.admit); the database holds the same
 * rule on the sign-in itself (migration 20261005240000). The work is
 * lib/admissions/parent-sign-in.ts, the same as on accepting.
 *
 * The school comes from the address (#34).
 */

import { revalidatePath } from "next/cache";
import { applicationCopy } from "@/app/[school]/admissions/[applicationId]/copy";
import { giveParentSignIn } from "@/lib/admissions/parent-sign-in";
import { can } from "@/lib/permissions/check";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction } from "@/lib/school/staff-actor";
import { DEFAULT_TERMS } from "@/lib/terms";

const copy = applicationCopy(DEFAULT_TERMS);
const words = copy.parentSignIn.errors;

export type GiveSignInResult = { ok: true; kind: "created" | "existing"; email: string; emailed: boolean } | { ok: false; error: string };

export async function giveSignInAgain(slug: string, applicationId: string): Promise<GiveSignInResult> {
  if (!isUuid(applicationId)) return { ok: false, error: words.notAccepted };
  const gate = await staffForAction(slug);
  if (!gate.ok) {
    return { ok: false, error: gate.refusal === "try_again" ? words.tryAgain : gate.refusal === "sign_in" ? copy.errors.signIn : words.notAllowed };
  }
  if (!can(gate.actor, "pupils.admit")) return { ok: false, error: words.notAllowed };
  const outcome = await giveParentSignIn(gate.actor, applicationId);
  if (outcome.ok) revalidatePath("/[school]", "layout");
  return outcome;
}
