/**
 * Handing the admin account on (audit F-039): the checks that come before the
 * database is asked, and the database's refusals in words. Pure, so the action
 * (app/actions/admin-hand-on.ts) and the form (HandOn.tsx) say the same.
 *
 * Who may hand which account on is the database's rule alone: the page asks
 * admin_hand_on_offered() whether to show the form, and hand_on_admin_account()
 * refuses anyone else (the RLS suite's check 10 compares the two).
 */

import { cleanName } from "@/lib/school/validate";
import { FIELD_LIMITS, tooLong } from "@/lib/text-input";
import { HAND_ON_WORDS as W } from "./hand-on-words";

/**
 * Whether schools see "Hand on this account" yet. Off in the pull request that brings the database's half (migration
 * 20261223150000), so the button reaches schools only with the next one, which switches it on and walks it as user
 * journey 34 (the coordinator, 22 December 2026). The next holder's pay and leave already start at the hand-over:
 * an admin account takes no leave in Rahat.
 */
export const HAND_ON_OPEN = false;

export type HandOnField = "name" | "email";
export type HandOnRefusal = { ok: false; error: string; field?: HandOnField };

/** The longest address the database takes (hand_on_admin_account()). */
const EMAIL_LIMIT = 254;

/**
 * An address Supabase's sign-in takes, lowercased: the form the HTML standard calls a valid email address, which
 * GoTrue checks before it sends a code, with a dot after the @ as Rahat has always asked. Stricter than the shared
 * EMAIL_REGEX (lib/contact.ts), which takes "kavita@example.com," with its comma: moved to such an address, the
 * account would open for nobody (part 45's third review of #1571). hand_on_admin_account() checks the same, and both
 * are tried on lib/test-utils/sign-in-address-cases.ts.
 */
const SIGN_IN_ADDRESS = /^[a-z0-9.!#$%&'*+\/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

/** The next person's name and address as the database will store them, or what is wrong with them. */
export function checkHandOn(input: { name?: string | null; email?: string | null } | null | undefined):
  | { ok: true; name: string; email: string }
  | HandOnRefusal {
  const name = cleanName(input?.name ?? "");
  if (!name) return { ok: false, error: W.refusals.nameRequired, field: "name" };
  if (tooLong(name, FIELD_LIMITS.fullName)) return { ok: false, error: W.refusals.nameTooLong, field: "name" };
  const email = (input?.email ?? "").trim().toLowerCase();
  if (!SIGN_IN_ADDRESS.test(email) || email.length > EMAIL_LIMIT) return { ok: false, error: W.refusals.emailInvalid, field: "email" };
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

/** What hand_on_admin_account() answers, checked. */
export type HandedOn = {
  /** The hand-over's ledger line, which its finishing lines name (admin_hand_on_finished()). */
  handOver: number;
  /** The account's sign-in, already moved; its diary's Supermemory space is named by it. */
  userId: string;
  previousName: string;
  previousEmail: string | null;
  /** The next person as the records carry them. */
  nextName: string;
  /** The person before's diary copies to remove from Supermemory. */
  copies: string[];
};

export function handedOn(data: unknown): HandedOn | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  if (typeof d.user_id !== "string" || !d.user_id) return null;
  if (typeof d.hand_over !== "number" || !Number.isSafeInteger(d.hand_over) || d.hand_over <= 0) return null;
  if (typeof d.next_name !== "string" || !d.next_name) return null;
  return {
    handOver: d.hand_over,
    userId: d.user_id,
    previousName: typeof d.previous_name === "string" ? d.previous_name : "",
    previousEmail: typeof d.previous_email === "string" && d.previous_email ? d.previous_email : null,
    nextName: d.next_name,
    copies: Array.isArray(d.copies) ? d.copies.filter((c): c is string => typeof c === "string" && c.length > 0) : [],
  };
}
