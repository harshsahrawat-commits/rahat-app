"use server";

/**
 * A parent's sign-in, from the office's pages (docs/admissions.md, steps 9 and
 * 9a). Only whoever holds "admit children" (pupils.admit); the database holds
 * the same rule on the sign-in itself (migration 20261005240000). The work is
 * lib/admissions/parent-sign-in.ts.
 *
 *  - giveSignInAgain: an accepted application's parent, when it could not be
 *    given on accepting ("Give the sign-in" on the application's page).
 *  - changeParentSignIn: from the child's record, give one of the child's
 *    parents the sign-in for an email: correcting the email they sign in with,
 *    or moving it to them from the child's other parent.
 *  - sendWelcomeAgain: from a conversation about the child, the welcome
 *    email again to a sign-in never used ("Send it again?", requests, R9).
 *
 * Taking a sign-in away is app/actions/guardians.ts. The school comes from the
 * address (#34).
 */

import { revalidatePath } from "next/cache";
import { applicationCopy } from "@/app/[school]/admissions/[applicationId]/copy";
import { giveParentSignIn, resendParentWelcome, setParentSignIn, type ResendOutcome } from "@/lib/admissions/parent-sign-in";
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

export type ChangeSignInResult =
  | { ok: true; kind: "created" | "existing"; email: string; emailed: boolean; movedFrom: string[] }
  | { ok: false; error: string; field?: "email" };

/** The refusals that are about the email typed, shown beside it. */
const ABOUT_THE_EMAIL = new Set<string>([words.invalidEmail, words.unchanged, words.admin, words.otherParent]);

export async function changeParentSignIn(
  slug: string,
  input: { studentId: string; guardianId: string; email: string },
): Promise<ChangeSignInResult> {
  if (!isUuid(input?.studentId) || !isUuid(input?.guardianId)) return { ok: false, error: words.notOnRecord };
  const gate = await staffForAction(slug);
  if (!gate.ok) {
    return { ok: false, error: gate.refusal === "try_again" ? words.tryAgain : gate.refusal === "sign_in" ? copy.errors.signIn : words.notAllowed };
  }
  if (!can(gate.actor, "pupils.admit")) return { ok: false, error: words.notAllowed };
  const outcome = await setParentSignIn(gate.actor, { studentId: input.studentId, guardianId: input.guardianId, email: String(input.email ?? "") });
  // Also after a refusal: when a sign-in was given but the other parent's could
  // not be taken away, the page must show both.
  revalidatePath("/[school]", "layout");
  if (!outcome.ok) return ABOUT_THE_EMAIL.has(outcome.error) ? { ...outcome, field: "email" } : outcome;
  return outcome;
}

/**
 * The welcome email again, to the address a parent of the child signs in
 * with, from the office's side of a conversation about the child (requests,
 * R9). Only whoever admits children; the parent must be on the child's
 * record and sign in.
 */
export async function sendWelcomeAgain(slug: string, input: { studentId: string; guardianId: string }): Promise<ResendOutcome> {
  if (!isUuid(input?.studentId) || !isUuid(input?.guardianId)) return { ok: false, error: words.notOnRecord };
  const gate = await staffForAction(slug);
  if (!gate.ok) {
    return { ok: false, error: gate.refusal === "try_again" ? words.tryAgain : gate.refusal === "sign_in" ? copy.errors.signIn : words.notAllowed };
  }
  if (!can(gate.actor, "pupils.admit")) return { ok: false, error: words.notAllowed };
  return resendParentWelcome(gate.actor, { studentId: input.studentId, guardianId: input.guardianId });
}
