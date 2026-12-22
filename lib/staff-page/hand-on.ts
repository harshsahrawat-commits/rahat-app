/**
 * Handing the admin account on (audit F-039): the checks that come before the
 * database is asked, and the database's refusals in words. Pure, so the action
 * (app/actions/admin-hand-on.ts) and the form (HandOn.tsx) say the same.
 *
 * Who may hand which account on is the database's rule alone: the page asks
 * admin_hand_on_offered() whether to show the form, and hand_on_admin_account()
 * refuses anyone else (the RLS suite's check 10 compares the two).
 */

import { EMAIL_REGEX } from "@/lib/contact";
import { cleanName } from "@/lib/school/validate";
import { FIELD_LIMITS, tooLong } from "@/lib/text-input";
import { HAND_ON_WORDS as W } from "./hand-on-words";

/**
 * Whether schools see "Hand on this account" yet. Off until the next holder's own leave also starts at the hand-over,
 * as their own pay already does (the coordinator, 22 December 2026: the button must not reach schools before that);
 * the pull request that brings the leave (migration 20261224100000) switches it on and walks it as a user journey.
 */
export const HAND_ON_OPEN = false;

export type HandOnField = "name" | "email";
export type HandOnRefusal = { ok: false; error: string; field?: HandOnField };

/** The longest address the database takes (hand_on_admin_account()). */
const EMAIL_LIMIT = 254;

/** The next person's name and address as the database will store them, or what is wrong with them. */
export function checkHandOn(input: { name?: string | null; email?: string | null } | null | undefined):
  | { ok: true; name: string; email: string }
  | HandOnRefusal {
  const name = cleanName(input?.name ?? "");
  if (!name) return { ok: false, error: W.refusals.nameRequired, field: "name" };
  if (tooLong(name, FIELD_LIMITS.fullName)) return { ok: false, error: W.refusals.nameTooLong, field: "name" };
  const email = (input?.email ?? "").trim().toLowerCase();
  if (!EMAIL_REGEX.test(email) || email.length > EMAIL_LIMIT) return { ok: false, error: W.refusals.emailInvalid, field: "email" };
  return { ok: true, name, email };
}

/**
 * A refusal of hand_on_admin_account() in words, by its hint; null for an
 * error that is not one of its refusals (a failed connection), which the
 * action reports as "try again".
 */
export function handOnRefusal(error: { code?: string | null; hint?: string | null } | null | undefined): HandOnRefusal | null {
  switch (error?.hint) {
    case "admin_hand_on_who":
      return { ok: false, error: W.refusals.who };
    case "admin_hand_on_account":
      return { ok: false, error: W.refusals.account };
    case "admin_hand_on_own":
      return { ok: false, error: W.refusals.own };
    case "admin_hand_on_shared":
      return { ok: false, error: W.refusals.shared };
    case "admin_hand_on_name":
      return { ok: false, error: W.refusals.nameRequired, field: "name" };
    case "admin_hand_on_email":
      return { ok: false, error: W.refusals.emailInvalid, field: "email" };
    case "admin_hand_on_same":
      return { ok: false, error: W.refusals.same, field: "email" };
    case "admin_hand_on_taken":
      return { ok: false, error: W.refusals.taken, field: "email" };
    default:
      // Signed out, or a function a signed-in person cannot run: not theirs to do.
      return error?.code === "42501" ? { ok: false, error: W.refusals.who } : null;
  }
}

/** What hand_on_admin_account() answers, checked: the sign-in to move and who held the account before. */
export function handedOn(data: unknown): { userId: string; previousName: string; previousEmail: string | null } | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  if (typeof d.user_id !== "string" || !d.user_id) return null;
  return {
    userId: d.user_id,
    previousName: typeof d.previous_name === "string" ? d.previous_name : "",
    previousEmail: typeof d.previous_email === "string" && d.previous_email ? d.previous_email : null,
  };
}
