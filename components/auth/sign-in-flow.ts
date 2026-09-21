import { EMAIL_REGEX } from "@/lib/contact";
import { REMEMBER_DAYS } from "@/lib/supabase/session-cookies";

/**
 * Signing in with a six-digit code: every decision and every sentence, kept out
 * of AuthForm.tsx so they can be tested (vitest here cannot render a component).
 * AuthForm asks Supabase, holds the state this file hands it, and renders.
 *
 * Why a code and not a link (issue #41): a link works once and only in the
 * browser that asked for it, so a teacher who asks on the staff-room laptop and
 * opens the email on her phone is stuck. A code is read anywhere and typed into
 * the page that asked.
 */

export const CODE_LENGTH = 6;
// How long a code works. supabase/config.toml's otp_expiry and the hosted
// "Email OTP Expiration" must say the same; templates.test.ts holds the local one.
export const CODE_TTL_SECONDS = 600;
// Hosted Supabase sends one email per person per 60 seconds and refuses sooner.
export const RESEND_COOLDOWN_SECONDS = 60;
export const PENDING_STORAGE_KEY = "rahat-sign-in-pending";

const TTL_MINUTES = CODE_TTL_SECONDS / 60;

// Plain strings only, so the test can walk every one of them.
export const SIGN_IN_COPY = {
  intro: "Enter your school email and we'll send you a six-digit code.",
  formLabel: "Sign in",
  emailLabel: "Email",
  emailPlaceholder: "you@school.in",
  send: "Send code",
  sending: "Sending…",
  emailInvalid: "That doesn't look like an email. Try again?",
  unknownAccount: "Couldn't find an account for that email.",
  sendRateLimited: "Too many sign-in requests right now. Try again in a minute.",
  sendFailed: "Couldn't send the code. Try again in a moment.",
  codeHeading: "Enter your code.",
  codeSentTo: "We sent a six-digit code to",
  codeHowLong: `It works for ${TTL_MINUTES} minutes. You can read the email on any phone or computer.`,
  codeFormLabel: "Enter your sign-in code",
  codeLabel: "Six-digit code",
  codeIncomplete: "Enter all six digits of the code.",
  verify: "Sign in",
  verifying: "Signing in…",
  // Supabase answers a wrong code and an expired one identically, so one
  // sentence has to be true of both and say what to do about either.
  codeRejected: `That code didn't work. Check the digits, and make sure it's from the newest email. Codes last ${TTL_MINUTES} minutes.`,
  verifyRateLimited: "Too many tries. Wait a minute, then send a new code.",
  verifyFailed: "Couldn't check the code. Check your connection and try again.",
  notArrived: "Didn't arrive?",
  resend: "Send a new code",
  resending: "Sending…",
  resent: "We sent a new code. Only the newest one works.",
  differentEmail: "Use a different email",
  // Unticked by default (owner's decision, 21 Sept 2026): the safe answer on the
  // shared computer in the staff room is the one nobody has to remember to give.
  remember: `Remember this device for ${REMEMBER_DAYS} days`,
  rememberHint: "Don't tick this on a shared computer.",
  newHere: "New to Rahat?",
  newHereAction: "Create an account",
} as const;

type AuthErrorLike = { status?: number; code?: string; message?: string };

// Devanagari and full-width digits, for a phone keyboard set to Hindi.
function toAsciiDigit(ch: string): string {
  const cp = ch.codePointAt(0) ?? 0;
  if (cp >= 0x0966 && cp <= 0x096f) return String(cp - 0x0966);
  if (cp >= 0xff10 && cp <= 0xff19) return String(cp - 0xff10);
  return ch;
}

/**
 * Whatever was typed or pasted, reduced to at most six digits. It stays a
 * string: a code may start with 0, which a number would drop. The length is
 * capped here and not with `maxLength` on the field, because the browser
 * truncates a paste BEFORE this runs and "123 456" would lose its last digit.
 */
export function normaliseCode(raw: string): string {
  return Array.from(raw, toAsciiDigit).join("").replace(/\D/g, "").slice(0, CODE_LENGTH);
}

export function isCompleteCode(code: string): boolean {
  return new RegExp(`^\\d{${CODE_LENGTH}}$`).test(code);
}

/**
 * The address both Supabase calls are given, or null when it is not an email.
 * Trimmed and lower-cased once, here, so asking and verifying can never
 * disagree about the spelling.
 */
export function normaliseEmail(raw: string): string | null {
  const email = raw.trim().toLowerCase();
  return EMAIL_REGEX.test(email) ? email : null;
}

/** Shown in place of "Send a new code" while the person must wait. */
export function resendWaitSentence(seconds: number): string {
  return `You can ask for a new code in ${seconds} ${seconds === 1 ? "second" : "seconds"}.`;
}

/** Whole seconds until another code may be asked for; 0 when it may. Times in ms. */
export function resendWaitSeconds(sentAt: number, now: number): number {
  const waitMs = sentAt + RESEND_COOLDOWN_SECONDS * 1000 - now;
  return waitMs > 0 ? Math.ceil(waitMs / 1000) : 0;
}

function isRateLimit(err: AuthErrorLike): boolean {
  return err.status === 429 || /rate limit/i.test(err.message ?? "");
}

/** Asking for a code failed. */
export function sendErrorMessage(err: AuthErrorLike): string {
  if (isRateLimit(err)) return SIGN_IN_COPY.sendRateLimited;
  // With shouldCreateUser false, an address with no account is refused rather
  // than quietly signed up, so a typo never makes a junk account.
  const unknownAccount =
    err.status === 422 ||
    err.code === "otp_disabled" ||
    /signups? not allowed|not found/i.test(err.message ?? "");
  return unknownAccount ? SIGN_IN_COPY.unknownAccount : SIGN_IN_COPY.sendFailed;
}

/** Checking a typed code failed. */
export function verifyErrorMessage(err: AuthErrorLike): string {
  if (isRateLimit(err)) return SIGN_IN_COPY.verifyRateLimited;
  if (err.code === "otp_expired" || err.status === 403) return SIGN_IN_COPY.codeRejected;
  return SIGN_IN_COPY.verifyFailed;
}

/**
 * A code that has been asked for and not yet used, remembered for this tab. A
 * phone browser often reloads the page while the person is in their mail app;
 * without this she would come back to an empty form, ask again, and the code
 * she just read would stop working.
 */
export type Pending = { email: string; sentAt: number; remember: boolean };

export function serialisePending(pending: Pending): string {
  return JSON.stringify(pending);
}

/** Null for anything unreadable, tampered with, or older than a code lives. */
export function parsePending(raw: string | null, now: number): Pending | null {
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null) return null;
  const { email, sentAt, remember } = value as Record<string, unknown>;
  if (typeof email !== "string" || normaliseEmail(email) !== email) return null;
  if (typeof sentAt !== "number" || !Number.isFinite(sentAt)) return null;
  if (sentAt > now || now - sentAt >= CODE_TTL_SECONDS * 1000) return null;
  // Anything but a plain `true` is "not remembered": the short, safe default.
  return { email, sentAt, remember: remember === true };
}

export type FlowState = {
  step: "email" | "code";
  // The email field while on the first step; the address the code went to after.
  email: string;
  code: string;
  busy: "sending" | "resending" | "verifying" | null;
  error: string | null;
  notice: string | null;
  sentAt: number | null;
  // The "Remember this device" box. It belongs to the person, not to a step, so
  // it survives a new code, a different email and a reload.
  remember: boolean;
};

export type FlowEvent =
  | { type: "email_changed"; value: string }
  | { type: "code_changed"; value: string }
  | { type: "remember_changed"; value: boolean }
  | { type: "send_started" }
  | { type: "resend_started" }
  | { type: "verify_started" }
  | { type: "code_sent"; email: string; at: number }
  | { type: "code_resent"; at: number }
  | { type: "failed"; message: string }
  | { type: "restored"; pending: Pending }
  | { type: "different_email" };

export function initialState(initialError: string | null): FlowState {
  return {
    step: "email",
    email: "",
    code: "",
    busy: null,
    error: initialError,
    notice: null,
    sentAt: null,
    remember: false,
  };
}

export function reduce(state: FlowState, event: FlowEvent): FlowState {
  switch (event.type) {
    case "email_changed":
      return { ...state, email: event.value };
    case "code_changed":
      // Typing again is the person's answer to an error; do not keep scolding.
      return { ...state, code: normaliseCode(event.value), error: null };
    case "remember_changed":
      return { ...state, remember: event.value };
    case "send_started":
      return { ...state, busy: "sending", error: null, notice: null };
    case "resend_started":
      return { ...state, busy: "resending", error: null, notice: null };
    case "verify_started":
      return { ...state, busy: "verifying", error: null, notice: null };
    case "code_sent":
      return {
        ...state,
        step: "code",
        email: event.email,
        code: "",
        busy: null,
        error: null,
        notice: null,
        sentAt: event.at,
      };
    case "code_resent":
      // The older code is dead now, so whatever was typed belongs to it.
      return {
        ...state,
        code: "",
        busy: null,
        error: null,
        notice: SIGN_IN_COPY.resent,
        sentAt: event.at,
      };
    case "failed":
      return { ...state, busy: null, error: event.message, notice: null };
    case "restored":
      // Only ever from a fresh first step: never over an error the page was
      // opened with, and never over something the person has started typing.
      if (state.step !== "email" || state.email || state.error || state.busy) return state;
      return {
        ...state,
        step: "code",
        email: event.pending.email,
        sentAt: event.pending.sentAt,
        remember: event.pending.remember,
      };
    case "different_email":
      return { ...initialState(null), email: state.email, remember: state.remember };
  }
}
