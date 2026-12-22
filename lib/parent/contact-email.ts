/**
 * A family's contact email (the families plan, reading 5; audit F-011 b;
 * migration 20261222175000): the office keeps the email a parent signs in
 * with, and the parent keeps a contact email of her own, where everything
 * else Rahat emails the family goes. A new address is used only once the
 * code Rahat emails to it has been typed back.
 *
 * Server only. Rahat's server makes the six digits and emails them; the
 * database keeps only their hash (sha256 of "<code id>:<code>", as the
 * signing codes) and decides everything else: that the child is the caller's
 * and still at the school, the address, one code a minute and five an hour,
 * ten minutes and five tries (family_email_code_make(),
 * family_email_code_check()). Those functions are the service role's only,
 * because they name the person rather than read the session, so this file
 * calls them with the secret-key client and always passes the signed-in
 * person's own id.
 */

import { hashSigningCode, makeSigningCode, normalizeSigningCode } from "@/lib/documents/signing/codes";
import { todayInIndia } from "@/lib/attendance/register";
import { dayInWords } from "@/lib/school/dates";
import { contactEmailAskedMail, contactEmailChangedMail, contactEmailEndedMail } from "@/lib/email/contact-email-changed";
import { sendContactEmailCode } from "@/lib/email/contact-email-code";
import { sendEmail } from "@/lib/email/resend";
import { DETAIL_REFUSALS } from "@/lib/parent/details";
import { createAdminClient } from "@/lib/supabase/admin";

/** What each step answers: done, or refused in the family's words. */
export type ContactEmailOutcome =
  | { ok: true; email: string | null }
  | { ok: false; error: string; status: 400 | 404 | 409 | 429 | 502; field: "email" | "code" | "who" | null };

export const CONTACT_EMAIL_REFUSALS = {
  invalid: "That doesn't look like an email address.",
  same: "That is already your contact email.",
  tooSoon: "A new code can be sent once a minute, and five times an hour. Wait a moment, then ask again.",
  notSent: "Rahat couldn't email your code just now. Wait a minute, then ask for a new one.",
  notFamily: "Only a parent signed in on their own sign-in for this child can change the contact email, while the child is at the school.",
  none: "Ask Rahat to email you a code first.",
  used: "That code was used already. Ask for a new one.",
  expired: "That code has expired: a code works for 10 minutes. Ask for a new one.",
  tries: "That code was typed wrong five times, so it no longer works. Ask for a new one.",
  wrong: "That isn't the code Rahat emailed. Check it and type it again.",
  badCode: "A code is six digits.",
  who: DETAIL_REFUSALS.who,
  untold: "Rahat couldn't email the address you sign in with about this, so no code was sent. Wait a minute, then ask again.",
  failed: "Couldn't save right now. Try again in a moment.",
} as const;

const R = CONTACT_EMAIL_REFUSALS;

/** Today in words, as "22 December 2026". */
function todayInWords(): string {
  const today = todayInIndia();
  return dayInWords(today) ?? today;
}

/**
 * Step 1: a fresh code, kept as its hash, then emailed to the new address,
 * but only once the address the parent signs in with has been told that this
 * one was asked for. The codes to sign a form go to the contact email, so
 * someone at her open sign-in must not be able to set one without her hearing
 * of it, and an address whose code never went out can't become one (the
 * review of #1560). `name` and `school` only shape the emails.
 */
export async function askContactEmailCode(input: {
  userId: string;
  studentId: string;
  email: string;
  name: string;
  school: string;
  signInEmail: string | null;
}): Promise<ContactEmailOutcome> {
  const typed = input.email.trim().toLowerCase();
  if (!typed) return { ok: false, error: R.invalid, status: 400, field: "email" };
  const { id, code } = makeSigningCode();
  const made = await createAdminClient().rpc("family_email_code_make", {
    p_code_id: id,
    p_user: input.userId,
    p_student: input.studentId,
    p_email: typed,
    p_code_hash: hashSigningCode(id, code),
  });
  if (made.error) {
    if (made.error.code === "42501") return { ok: false, error: R.notFamily, status: 409, field: null };
    if (made.error.hint === "email") return { ok: false, error: R.invalid, status: 400, field: "email" };
    if (made.error.hint === "same") return { ok: false, error: R.same, status: 400, field: "email" };
    if (made.error.hint === "too_soon") return { ok: false, error: R.tooSoon, status: 429, field: null };
    console.error("[parent/contact-email] keeping a code failed:", made.error.code, made.error.message);
    return { ok: false, error: R.failed, status: 502, field: null };
  }
  const kept = typeof made.data === "string" ? made.data : typed;
  const told = input.signInEmail ? await sendEmail({ to: input.signInEmail, ...contactEmailAskedMail({ asked: kept, school: input.school, day: todayInWords() }) }) : null;
  if (!told?.ok) {
    console.error("[parent/contact-email] the sign-in address was not told of a request, so no code was sent");
    return { ok: false, error: R.untold, status: 502, field: null };
  }
  const sent = await sendContactEmailCode({ to: kept, name: input.name, code, school: input.school });
  if (!sent.ok) return { ok: false, error: R.notSent, status: 502, field: null };
  return { ok: true, email: kept };
}

/**
 * Step 2: the code the parent typed. Right, and its address is the contact
 * email from now on, changed by `who`: the parent picked under "Who is this?".
 */
export async function checkContactEmailCode(input: { userId: string; studentId: string; who: string; code: unknown }): Promise<ContactEmailOutcome> {
  const code = normalizeSigningCode(input.code);
  if (!code) return { ok: false, error: R.badCode, status: 400, field: "code" };
  const checked = await createAdminClient().rpc("family_email_code_check", { p_user: input.userId, p_student: input.studentId, p_who: input.who, p_code: code });
  if (checked.error) {
    console.error("[parent/contact-email] checking a code failed:", checked.error.code, checked.error.message);
    return { ok: false, error: R.failed, status: 502, field: null };
  }
  const row = (checked.data ?? [])[0];
  switch (row?.outcome) {
    case "ok":
      return { ok: true, email: row.email ?? null };
    case "not_family":
      return { ok: false, error: R.notFamily, status: 409, field: null };
    case "who":
      return { ok: false, error: R.who, status: 400, field: "who" };
    case "none":
    case "used":
    case "expired":
    case "tries":
    case "wrong":
      return { ok: false, error: R[row.outcome], status: 400, field: "code" };
    default:
      console.error("[parent/contact-email] a check answered nothing it knows:", row?.outcome);
      return { ok: false, error: R.failed, status: 502, field: null };
  }
}

/**
 * Tells the family its contact email was set, changed or removed: the address
 * the parent signs in with, whoever the new address belongs to, and the
 * earlier contact email when there was one. Best effort: the sign-in address
 * already heard of a new one when its code was asked for.
 */
export async function tellContactEmailChanged(input: { signInEmail: string | null; earlier: string | null | undefined; now: string | null; school: string }): Promise<void> {
  const { signInEmail, earlier, now, school } = input;
  const day = todayInWords();
  const [told, ended] = await Promise.all([
    signInEmail ? sendEmail({ to: signInEmail, ...contactEmailChangedMail({ now, school, day }) }) : null,
    earlier && earlier !== now && earlier !== signInEmail?.toLowerCase() ? sendEmail({ to: earlier, ...contactEmailEndedMail({ school, day }) }) : null,
  ]);
  if (!told?.ok) console.error("[parent/contact-email] the sign-in address was not told of a change");
  if (ended && !ended.ok) console.error("[parent/contact-email] the earlier contact email was not told of a change");
}

/**
 * Where Rahat emails a family that signs in as `userId` at a school: their
 * contact email when they set one, else `signInEmail` (reading 5). A failed
 * read falls back to the sign-in email, which always reaches the family.
 */
export async function familyEmailFor(userId: string, schoolId: string, signInEmail: string | null): Promise<string | null> {
  const found = await createAdminClient().rpc("family_contact_email", { p_user: userId, p_school: schoolId });
  if (found.error) {
    console.error("[parent/contact-email] reading the contact email failed:", found.error.code, found.error.message);
    return signInEmail;
  }
  return typeof found.data === "string" && found.data ? found.data : signInEmail;
}
