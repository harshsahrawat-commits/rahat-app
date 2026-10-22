import { EMAIL_REGEX, formatIndianMobile, toE164India } from "@/lib/contact";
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
 *
 * Two kinds of people sign in, by two channels. School staff (a teacher, the
 * principal, a clerk) use their EMAIL. Parents use their MOBILE NUMBER, because
 * a school always has a parent's number and often has no email for them. The
 * second channel is offered only where phone sign-in is switched on
 * (lib/feature-flags.ts); everything after the first field is the same.
 */

export type Channel = "email" | "sms";

export const CODE_LENGTH = 6;
// How long an emailed code works. supabase/config.toml's otp_expiry and the hosted
// "Email OTP Expiration" must say the same; templates.test.ts holds the local one.
export const CODE_TTL_SECONDS = 600;
// Hosted Supabase sends one message per person per 60 seconds and refuses sooner.
export const RESEND_COOLDOWN_SECONDS = 60;
export const PENDING_STORAGE_KEY = "rahat-sign-in-pending";

const TTL_MINUTES = CODE_TTL_SECONDS / 60;

// Plain strings only (one level of nesting for the two channels), so the test
// can walk every one of them.
export const SIGN_IN_COPY = {
  formLabel: "Sign in",
  whoLabel: "I am signing in as",
  whoStaff: "School staff",
  whoParent: "Parent",
  send: "Send code",
  sending: "Sending…",
  // Only for the limit on one network's requests, which every address meets
  // alike; the limits on emails to one account are answered as a code sent.
  sendRateLimited: "Too many sign-in requests right now. Try again in a minute.",
  // The "I'm not a robot" check (components/auth/RobotCheck.tsx) could not
  // finish, or Supabase refused its token. Usually a moment's wait fixes it; a
  // browser Cloudflare cannot run needs another one.
  robotCheckFailed: "We couldn't check that you're a person. Try again in a moment, or use another browser.",
  sendFailed: "Couldn't send the code. Try again in a moment.",
  codeHeading: "Enter your code.",
  // The same words whether or not the address has an account (issue #352):
  // "We sent a code" would be untrue for one that has none, and "no account"
  // would tell a stranger which addresses belong to a school. The sentence is
  // "If <address> has a Rahat account, a six-digit code is on its way."
  codeSentIf: "If",
  codeSentIfAccount: "has a Rahat account, a six-digit code is on its way.",
  codeFormLabel: "Enter your sign-in code",
  codeLabel: "Six-digit code",
  codeIncomplete: "Enter all six digits of the code.",
  verify: "Sign in",
  verifying: "Signing in…",
  verifyRateLimited: "Too many tries. Wait a minute, then send a new code.",
  verifyFailed: "Couldn't check the code. Check your connection and try again.",
  resend: "Send a new code",
  resending: "Sending…",
  resent: "If there's a Rahat account, a new code is on its way. Only the newest one works.",
  // Unticked by default (owner's decision, 21 Sept 2026): the safe answer on the
  // shared computer in the staff room is the one nobody has to remember to give.
  remember: `Remember this device for ${REMEMBER_DAYS} days`,
  rememberHint: "Don't tick this on a shared computer.",
  email: {
    // While phone sign-in is off, parents sign in by email too (owner's decision,
    // 21 Sept 2026), so the one line on the page has to fit both (issue #93).
    // It promises nothing about mobile numbers.
    intro: "Enter the email your school has for you and we'll send you a six-digit code. School staff and parents both sign in with email.",
    // With phone sign-in on, only staff choose email: parents have their own tab.
    introStaff: "Enter your school email and we'll send you a six-digit code.",
    label: "Email",
    placeholder: "name@example.com",
    invalid: "That doesn't look like an email. Try again?",
    howLong: `It works for ${TTL_MINUTES} minutes. You can read the email on any phone or computer.`,
    // Supabase answers a wrong code and an expired one identically, so one
    // sentence has to be true of both and say what to do about either.
    codeRejected: `That code didn't work. Check the digits, and make sure it's from the newest email. Codes last ${TTL_MINUTES} minutes.`,
    // What a typo, or an address the school does not have, looks like now that
    // the page no longer says "no account". Nobody can make their own account
    // (issue #59), so it says who to ask, never "Create an account" (#132).
    notArrived: "Didn't get it in two minutes? Check the spelling, or ask your school's office.",
    different: "Use a different email",
  },
  sms: {
    intro: "Enter the mobile number your school has for you and we'll send you a six-digit code.",
    label: "Mobile number",
    placeholder: "98765 43210",
    invalid: "That doesn't look like a mobile number. Enter all 10 digits.",
    // How long a texted code lasts is the provider's and the dashboard's setting,
    // not ours, so the screen does not promise a number of minutes.
    howLong: "It works for a few minutes.",
    codeRejected: "That code didn't work. Check the digits, and make sure it's from the newest message.",
    notArrived: "Didn't get it in two minutes? Check the number, or ask your school's office which number they have for you.",
    different: "Use a different number",
  },
} as const;

type AuthErrorLike = { status?: number; code?: string; message?: string };

// Devanagari and full-width digits, for a phone keyboard set to Hindi.
function toAsciiDigits(raw: string): string {
  return Array.from(raw, (ch) => {
    const cp = ch.codePointAt(0) ?? 0;
    if (cp >= 0x0966 && cp <= 0x096f) return String(cp - 0x0966);
    if (cp >= 0xff10 && cp <= 0xff19) return String(cp - 0xff10);
    return ch;
  }).join("");
}

/**
 * Whatever was typed or pasted, reduced to at most six digits. It stays a
 * string: a code may start with 0, which a number would drop. The length is
 * capped here and not with `maxLength` on the field, because the browser
 * truncates a paste BEFORE this runs and "123 456" would lose its last digit.
 */
export function normaliseCode(raw: string): string {
  return toAsciiDigits(raw).replace(/\D/g, "").slice(0, CODE_LENGTH);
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

/** What Supabase is given for this channel, or null when it is not one: an email, or "+91" and ten digits. */
export function normaliseIdentifier(channel: Channel, raw: string): string | null {
  return channel === "email" ? normaliseEmail(raw) : toE164India(toAsciiDigits(raw));
}

/** How the screen shows where the code went. */
export function displayIdentifier(channel: Channel, identifier: string): string {
  return channel === "sms" ? formatIndianMobile(identifier) : identifier;
}

/**
 * Which channel the page opens on. Staff, unless phone sign-in is on AND the
 * person was heading for the parent pages: someone sent to sign in from /parent
 * is a parent, and should not have to say so.
 */
export function initialChannel(next: string | undefined, phoneSignIn: boolean): Channel {
  if (!phoneSignIn || !next) return "email";
  return /^\/parent([/?]|$)/.test(next) ? "sms" : "email";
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

/**
 * The refusals the page answers exactly as a code sent, because each one tells
 * a stranger something about an address (issue #352):
 *
 * - otp_disabled: no account has this email or number. Rahat asks with
 *   shouldCreateUser false, so a typo never quietly makes a junk account.
 * - signup_disabled: an account exists but was never confirmed, which Supabase
 *   refuses while public sign-ups are off (#59). Rahat's own screens make every
 *   account confirmed, so only an account added by hand in the dashboard
 *   without "Auto Confirm User" gets here; telling the person "not ready" would
 *   tell a stranger the address is in Rahat (the owner's decision, 23 October
 *   2026). docs/operations.md, "Adding a person by hand", gives the fix.
 * - over_email_send_rate_limit and over_sms_send_rate_limit: a code went to
 *   this account a moment ago (one a minute), or the hour's emails are spent.
 *   Supabase checks these only once it has found an account, so "Too many
 *   requests" for one address and the code step for another would tell, to
 *   anyone who asks twice (found in review). The earlier code still works.
 *
 * Nothing else: any other refusal is a real failure, and a person with an
 * account must not be left waiting for a code that is not coming. The limit on
 * one network's requests (over_request_rate_limit) is met by every address
 * alike, so it keeps its own sentence.
 */
export function answeredAsSent(err: AuthErrorLike): boolean {
  return (
    err.code === "otp_disabled" ||
    err.code === "signup_disabled" ||
    err.code === "over_email_send_rate_limit" ||
    err.code === "over_sms_send_rate_limit" ||
    /signups not allowed for (otp|this instance)|for security purposes, you can only request this after|email rate limit exceeded/i.test(
      err.message ?? "",
    )
  );
}

/** Asking for a code failed, for any reason but the two answeredAsSent hides. */
export function sendErrorMessage(err: AuthErrorLike): string {
  if (isRateLimit(err)) return SIGN_IN_COPY.sendRateLimited;
  if (err.code === "captcha_failed") return SIGN_IN_COPY.robotCheckFailed;
  return SIGN_IN_COPY.sendFailed;
}

/** Checking a typed code failed. */
export function verifyErrorMessage(err: AuthErrorLike, channel: Channel = "email"): string {
  if (isRateLimit(err)) return SIGN_IN_COPY.verifyRateLimited;
  if (err.code === "otp_expired" || err.status === 403) return SIGN_IN_COPY[channel].codeRejected;
  return SIGN_IN_COPY.verifyFailed;
}

/**
 * A code that has been asked for and not yet used, remembered for this tab. A
 * phone browser often reloads the page while the person is in their mail or
 * messages app; without this she would come back to an empty form, ask again,
 * and the code she just read would stop working.
 */
export type Pending = { channel: Channel; identifier: string; sentAt: number; remember: boolean };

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
  const { channel, identifier, sentAt, remember } = value as Record<string, unknown>;
  if (channel !== "email" && channel !== "sms") return null;
  if (typeof identifier !== "string" || normaliseIdentifier(channel, identifier) !== identifier) return null;
  if (typeof sentAt !== "number" || !Number.isFinite(sentAt)) return null;
  if (sentAt > now || now - sentAt >= CODE_TTL_SECONDS * 1000) return null;
  // Anything but a plain `true` is "not remembered": the short, safe default.
  return { channel, identifier, sentAt, remember: remember === true };
}

export type FlowState = {
  step: "identify" | "code";
  channel: Channel;
  // The first field while on the first step; where the code went after.
  identifier: string;
  code: string;
  busy: "sending" | "resending" | "verifying" | null;
  error: string | null;
  notice: string | null;
  sentAt: number | null;
  // The "Remember this device" box. It belongs to the person, not to a step, so
  // it survives a new code, a different address and a reload.
  remember: boolean;
};

export type FlowEvent =
  | { type: "channel_changed"; value: Channel }
  | { type: "identifier_changed"; value: string }
  | { type: "code_changed"; value: string }
  | { type: "remember_changed"; value: boolean }
  | { type: "send_started" }
  | { type: "resend_started" }
  | { type: "verify_started" }
  | { type: "code_sent"; identifier: string; at: number }
  | { type: "code_resent"; at: number }
  | { type: "failed"; message: string }
  | { type: "restored"; pending: Pending }
  | { type: "different_identifier" };

export function initialState(initialError: string | null, channel: Channel = "email"): FlowState {
  return {
    step: "identify",
    channel,
    identifier: "",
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
    case "channel_changed":
      // An email is not a phone number: start the first field again.
      if (event.value === state.channel) return state;
      return { ...state, channel: event.value, identifier: "", error: null, notice: null };
    case "identifier_changed":
      return { ...state, identifier: event.value };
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
        identifier: event.identifier,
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
      if (state.step !== "identify" || state.identifier || state.error || state.busy) return state;
      return {
        ...state,
        step: "code",
        channel: event.pending.channel,
        identifier: event.pending.identifier,
        sentAt: event.pending.sentAt,
        remember: event.pending.remember,
      };
    case "different_identifier":
      return {
        ...initialState(null, state.channel),
        // A number goes back the way a person types it, not as "+91…".
        identifier:
          state.channel === "sms"
            ? displayIdentifier("sms", state.identifier).replace(/^\+91 /, "")
            : state.identifier,
        remember: state.remember,
      };
  }
}
