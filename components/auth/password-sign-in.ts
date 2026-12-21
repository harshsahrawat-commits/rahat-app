// The Rahat team's sign-in with a password (the owner, 24 November 2026):
// every sentence and decision of components/auth/PasswordForm.tsx, kept here
// so they can be tested (vitest here cannot render a component).
//
// Rahat gives a password only to an account on the Rahat team: `npm run
// team:password` refuses everyone else (scripts/team/team-member.mjs). School
// staff and parents keep the six-digit emailed code. For a team account the
// password is the only way in (audit F-106, Harsh, 5 December 2026): the
// database refuses it a sign-in made any other way (check_sign_in(),
// migration 20261209100000), so a member who forgets the password is locked
// out until Rahat sets a new one with the team command. Supabase itself still
// lets a signed-in person set their own password, but the same check refuses
// a sign-in with it to anyone not on the team, answered as a wrong password
// (#1022, migration 20261221233000). A stronger sign-in for the team is #1003.

import { TEAM_CODE_SIGN_IN, TEAM_PASSWORD_SIGN_IN, TEAM_SIGN_IN } from "@/lib/feature-flags";
import { safeNext } from "@/lib/redirects";
import { normaliseEmail, SIGN_IN_COPY } from "./sign-in-flow";

// Plain strings only, so the test can walk every one of them.
export const PASSWORD_SIGN_IN_COPY = {
  formLabel: "Sign in with a password",
  intro: "For the Rahat team. Enter your email and your password.",
  emailLabel: "Email",
  emailPlaceholder: "name@example.com",
  passwordLabel: "Password",
  signIn: "Sign in",
  signingIn: "Signing in…",
  emailInvalid: SIGN_IN_COPY.email.invalid,
  passwordMissing: "Enter your password.",
  // Supabase answers an address with no account and a wrong password the same
  // way, and so does the page: it never says which addresses have an account.
  wrong: "That email and password don't match. Check both and try again.",
  rateLimited: "Too many tries. Wait a few minutes, then try again.",
  robotCheckFailed: SIGN_IN_COPY.robotCheckFailed,
  failed: "Couldn't sign in. Check your connection and try again.",
  remember: SIGN_IN_COPY.remember,
  rememberHint: SIGN_IN_COPY.rememberHint,
  // No emailed code opens a team account (audit F-106), so the page offers
  // none: only `npm run team:password` sets a new password.
  forgotten: "Forgotten your password? Ask Rahat to set a new one for you.",
  // The line under the code sign-in at TEAM_SIGN_IN that leads here.
  linkLead: "On the Rahat team?",
  link: "Use password",
} as const;

type AuthErrorLike = { status?: number; code?: string; message?: string };

/** What the form sends, or the sentence that says what to fix first. */
export function passwordFormProblem(
  rawEmail: string,
  password: string,
): { email: string; password: string } | { problem: string } {
  const email = normaliseEmail(rawEmail);
  if (!email) return { problem: PASSWORD_SIGN_IN_COPY.emailInvalid };
  // A password is sent exactly as typed: a space in it may be part of it.
  if (password === "") return { problem: PASSWORD_SIGN_IN_COPY.passwordMissing };
  return { email, password };
}

/** Signing in with a password failed. */
export function passwordSignInErrorMessage(err: AuthErrorLike): string {
  if (err.status === 429 || /rate limit/i.test(err.message ?? "")) return PASSWORD_SIGN_IN_COPY.rateLimited;
  if (err.code === "captcha_failed") return PASSWORD_SIGN_IN_COPY.robotCheckFailed;
  // An unconfirmed address is answered as a wrong password too, so the page
  // never tells a stranger that an account exists.
  if (
    err.code === "invalid_credentials" ||
    err.code === "email_not_confirmed" ||
    /invalid login credentials/i.test(err.message ?? "")
  ) {
    return PASSWORD_SIGN_IN_COPY.wrong;
  }
  return PASSWORD_SIGN_IN_COPY.failed;
}

/**
 * The address of one of the team's sign-in pages, carrying where the person
 * was heading. A `next` that is not an in-app path is dropped here, and the
 * page it reaches reads it again through viaEntry() in any case.
 */
export function teamSignInHref(
  to: typeof TEAM_SIGN_IN | typeof TEAM_PASSWORD_SIGN_IN | typeof TEAM_CODE_SIGN_IN,
  next: string | undefined,
): string {
  const kept = next ? safeNext(next, "") : "";
  return kept ? `${to}?next=${encodeURIComponent(kept)}` : to;
}
