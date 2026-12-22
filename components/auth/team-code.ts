// The Rahat team's second step after its password (#1003, Harsh, 21 December
// 2026): the six-digit code from an authenticator app on the member's phone.
// Every sentence and decision of components/auth/TeamCodeForm.tsx, kept here
// so they can be tested (vitest here cannot render a component).
//
// Supabase does the work: its "TOTP" factor is the authenticator app. The
// first time, the member scans a QR code once (mfa.enroll); every sign-in
// after that, the code is checked (mfa.challengeAndVerify) and the sign-in
// moves to the second level, aal2. check_sign_in() lets that step through only
// after the team's password (migration 20261221233000). Supabase refuses to
// add or remove an app from a sign-in that has not passed the step yet, so
// someone with only the password cannot swap the app for their own; a member
// who loses the phone asks Rahat, and `npm run team:reset-app` clears it.
// Plain strings only, so the test can walk every one of them.
export const TEAM_CODE_COPY = {
  formLabel: "Authenticator code",
  codeIntro: "Enter the 6-digit code your authenticator app shows for Rahat.",
  setUpIntro:
    "One more step keeps every school's answers safe. Scan this QR code with an authenticator app on your phone, such as Google Authenticator, then enter the 6-digit code it shows.",
  setUpKeyLead: "Can't scan it? Type this key into the app instead:",
  qrAlt: "QR code to add Rahat to your authenticator app",
  codeLabel: "Code",
  signIn: "Sign in",
  signingIn: "Checking…",
  preparing: "Getting your QR code ready…",
  codeInvalid: "Enter the 6-digit code from the app.",
  wrong: "That code didn't work. Check the app and try again.",
  rateLimited: "Too many tries. Wait a few minutes, then try again.",
  failed: "Couldn't check the code. Check your connection and try again.",
  setUpFailed: "Couldn't get a QR code ready. Reload the page to try again.",
  lostPhone: "Lost your phone? Ask Rahat to reset your authenticator app.",
  // A member of the team whose sign-in began with an emailed code: Supabase
  // takes the authenticator code only after the team's password
  // (check_sign_in(), migration 20261221233000), so the form would never work.
  passwordFirst: "You signed in with an emailed code. Sign out, then sign in to the Rahat team with your password.",
  signOut: "Sign out",
} as const;

type AuthErrorLike = { status?: number; code?: string; message?: string };
type FactorLike = { id: string; status: string; factor_type?: string };

/** The code to send, or the sentence that says what to fix. Spaces are dropped: apps show "123 456". */
export function codeProblem(raw: string): { code: string } | { problem: string } {
  const code = raw.replace(/\s+/g, "");
  return /^\d{6}$/.test(code) ? { code } : { problem: TEAM_CODE_COPY.codeInvalid };
}

/**
 * What the page asks for: the code when the member has an app set up, the QR
 * code when they have none yet. A half-finished set-up (an app added but no
 * code ever typed) counts as none; its leftovers are listed to be removed.
 */
export function stepFor(factors: FactorLike[]): { step: "code"; factorId: string } | { step: "set_up"; unfinished: string[] } {
  const totp = factors.filter((f) => (f.factor_type ?? "totp") === "totp");
  const ready = totp.find((f) => f.status === "verified");
  if (ready) return { step: "code", factorId: ready.id };
  return { step: "set_up", unfinished: totp.filter((f) => f.status !== "verified").map((f) => f.id) };
}

/** Checking the code failed. */
export function codeErrorMessage(err: AuthErrorLike): string {
  if (err.status === 429 || /rate limit|too many/i.test(err.message ?? "")) return TEAM_CODE_COPY.rateLimited;
  // A wrong code, or one typed after its 30 seconds were up.
  if (err.code === "mfa_verification_failed" || err.code === "mfa_challenge_expired") return TEAM_CODE_COPY.wrong;
  return TEAM_CODE_COPY.failed;
}
