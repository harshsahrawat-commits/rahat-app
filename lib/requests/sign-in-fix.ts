/**
 * The sign-in fix, prepared for the office (requests, capability 3, R9;
 * docs/communication.md, section 3, "The office and the admin": a teacher
 * tells the office "Aarav's mother never got her sign-in", and Rahat
 * "prepares 'send it again?'").
 *
 * When a clerk of the office opens a conversation about a child, Rahat has
 * already looked at the child's parent's sign-in (the child's record's
 * "Parent's sign-in", docs/admissions.md, step 9a) and says what is wrong
 * with it, with the step that puts it right:
 *
 *   - a sign-in made and never used: "Send the welcome email again?", one
 *     tap, nothing sent before it (Harsh's answer 2b);
 *   - nobody signs in for the child, or the sign-in said the child isn't
 *     theirs: the child's record, where the office gives or corrects it;
 *   - a sign-in used but the child not yet confirmed: said, since Rahat asks
 *     the parent again when they next sign in.
 *
 * A sign-in that is used and has confirmed the child needs nothing, and
 * nothing is shown. No model is asked: it is read from the record and the
 * sign-in itself. Pure: no Supabase, no React.
 */

import type { ParentOnRecord } from "@/lib/admissions/parent-sign-in-state";
import { istDayOf } from "@/lib/admissions/status-view";
import { formatDate } from "@/lib/dates";

export type SignInFix =
  | { kind: "resend"; guardianId: string; parent: string; email: string; madeOn: string | null }
  | { kind: "none" }
  | { kind: "denied"; parent: string }
  | { kind: "unconfirmed"; parent: string };

/** What, if anything, is wrong with the child's parent's sign-in: the one who signs in, the main contact first. */
export function signInFix(parents: readonly ParentOnRecord[]): SignInFix | null {
  const holder = parents.find((p) => p.signsIn);
  if (!holder) return { kind: "none" };
  if (holder.state === "denied") return { kind: "denied", parent: holder.name };
  if (holder.state === "confirmed") return null;
  if (!holder.signInUsedAt && holder.signInEmail) {
    return {
      kind: "resend",
      guardianId: holder.guardianId,
      parent: holder.name,
      email: holder.signInEmail,
      madeOn: holder.signInMadeAt ? istDayOf(holder.signInMadeAt) : null,
    };
  }
  return { kind: "unconfirmed", parent: holder.name };
}

export const SIGN_IN_FIX_WORDS = {
  heading: (first: string) => `Rahat looked at ${first}'s parent's sign-in`,
  resend: (parent: string, email: string, madeOn: string | null) =>
    `The sign-in for ${parent} (${email})${madeOn ? ` was made on ${formatDate(madeOn)} and` : ""} has never been used. Send the welcome email again?`,
  resendButton: "Send it again",
  sending: "Sending…",
  sent: (email: string) => `Sent again to ${email}. It says how to sign in with a six-digit code.`,
  notSent: "Couldn't send it. Tell the family how to sign in yourself: at app.userahat.com, with the email the school has, and a six-digit code.",
  none: (first: string) => `No parent of ${first} signs in to Rahat yet. Give one the sign-in on ${first}'s record.`,
  denied: (parent: string, first: string) => `Whoever signs in as ${parent} said ${first} isn't their child. Check the email on ${first}'s record.`,
  unconfirmed: (parent: string, first: string) => `${parent} has signed in but hasn't said ${first} is their child yet. Rahat asks them again when they next sign in.`,
  record: (first: string) => `Open ${first}'s record`,
} as const;
