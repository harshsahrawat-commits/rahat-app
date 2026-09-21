import { REMEMBER_DAYS } from "@/lib/supabase/session-cookies";

/**
 * Why a sign-in link failed, as far as the callback can tell. The value travels
 * to /sign-in as `?error=` and picks the sentence the person reads.
 *
 * Sign-in itself no longer uses a link: the email carries a six-digit code that
 * is typed into the page (components/auth/sign-in-flow.ts). Links still reach
 * the callback from an invitation (issue #3) and from any email sent before the
 * hosted templates were changed, so these sentences stay.
 *
 * Every sentence ends the same way on purpose. Whatever went wrong, the link is
 * spent (the first load uses it up even when that load fails), so trying it
 * again can never work. The way forward is the code, which does not care which
 * window or device the email is read on. "Try again" did not say what to try
 * (issue #41).
 */
export const SIGN_IN_FAILURES = ["link_expired", "wrong_window", "auth_failed"] as const;

export type SignInFailure = (typeof SIGN_IN_FAILURES)[number];

const WHAT_TO_DO = "Enter your email and we'll send you a six-digit code to type here.";

const MESSAGES: Record<SignInFailure, string> = {
  link_expired: `That link has already been used or has expired. ${WHAT_TO_DO}`,
  wrong_window: `That link was opened in a different window or device from the one that asked for it. ${WHAT_TO_DO}`,
  auth_failed: `We couldn't sign you in with that link. ${WHAT_TO_DO}`,
};

/**
 * The reason for a failed callback. `errorCode` is the `error_code` Supabase
 * puts on the callback address when it refuses a link before issuing a code;
 * `exchangeErrorCode` is the code of the error `exchangeCodeForSession`
 * returned, when a code was issued but could not be exchanged.
 */
export function signInFailure({
  errorCode,
  exchangeErrorCode,
}: {
  errorCode?: string | null;
  exchangeErrorCode?: string | null;
}): SignInFailure {
  // No PKCE verifier in this browser context: the link was asked for somewhere
  // else (another device, another browser, a mail app's built-in browser, a
  // separate private tab). Raised locally, before any network call.
  if (exchangeErrorCode === "pkce_code_verifier_not_found") return "wrong_window";
  // Supabase reports a spent link and an expired one with the same code.
  if (errorCode === "otp_expired") return "link_expired";
  return "auth_failed";
}

/**
 * Why Rahat itself signed someone out (lib/supabase/session-cookies.ts). Sent to
 * /sign-in the same way, by the middleware: nobody likes landing on a sign-in
 * page in the middle of their work with no idea why.
 */
export const SESSION_ENDINGS = ["session_ended", "remember_ended"] as const;

export type SessionEnding = (typeof SESSION_ENDINGS)[number];

const ENDINGS: Record<SessionEnding, string> = {
  session_ended: `You were signed out because this device isn't remembered. Sign in again, and tick "Remember this device" if this phone or computer is your own.`,
  remember_ended: `It has been ${REMEMBER_DAYS} days since you signed in on this device, so we signed you out. Sign in again to continue.`,
};

/** The sentence for `?error=`; null for no error or a value we never send. */
export function signInFailureMessage(error: string | undefined): string | null {
  if (SIGN_IN_FAILURES.includes(error as SignInFailure)) return MESSAGES[error as SignInFailure];
  if (SESSION_ENDINGS.includes(error as SessionEnding)) return ENDINGS[error as SessionEnding];
  return null;
}
