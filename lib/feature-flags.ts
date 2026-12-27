/**
 * Capabilities that are built but not switched on everywhere. There is no flags
 * service: a capability is on when its environment variable says so, and the
 * page that would offer it reads this on the server and passes the answer down,
 * so nothing is baked into the browser bundle and switching it needs no rebuild
 * of anything but the deployment's environment.
 */

type Env = Record<string, string | undefined>;

/**
 * Parents signing in with a mobile number and a code. Built and testable on the
 * local stack for free (supabase/config.toml fixes a test number and its code);
 * OFF on production until an SMS or WhatsApp provider is chosen and paid for
 * (issue #60). Off means the sign-in page does not mention it at all: Rahat never
 * offers what it cannot do.
 */
export function phoneSignInEnabled(env: Env = process.env): boolean {
  return env.PHONE_SIGN_IN?.trim().toLowerCase() === "on";
}

/**
 * The board's circulars on Rahat's clock (docs/board-circulars.md): the daily
 * read of CBSE's page and each new circular's two lines. BOARD_CIRCULARS=on in
 * the deployment's environment switches both on; anything else keeps them off.
 * On in production since 22 December 2026, at the owner's word.
 */
export function boardCircularsEnabled(env: Env = process.env): boolean {
  return env.BOARD_CIRCULARS?.trim().toLowerCase() === "on";
}

/**
 * Rahat's lines repeating notes for the record on a child's memory page
 * (lib/memory/note-lines.ts), read on Rahat's clock. OFF until the reader has
 * been measured on the bank of notes and wrong guesses
 * (lib/memory/note-lines-bank.ts; the AI model rule: a model's use is tested
 * before it is decided); then MEMORY_NOTE_LINES=on switches it on.
 */
export function noteLinesEnabled(env: Env = process.env): boolean {
  return env.MEMORY_NOTE_LINES?.trim().toLowerCase() === "on";
}

/**
 * Rahat's own plan for a long leave, written by a model
 * (lib/leave/rahat-plan-writer.ts; the owner's answer F-279). ON: the owner
 * picked the model from its results on the made-up schools and asked for it to
 * be switched on (22 December 2026). LONG_LEAVE_PLAN=off in the deployment's
 * environment switches it off: the page then shows the plan by the school's
 * rules and nothing is sent anywhere.
 */
export function longLeavePlanEnabled(env: Env = process.env): boolean {
  return env.LONG_LEAVE_PLAN?.trim().toLowerCase() !== "off";
}

/**
 * Asking a model who a teacher meant by a name Rahat's own rules could not
 * place (lib/speech/meant.ts), on the marks sheet and in the remark and note
 * boxes. OFF everywhere until the owner says to turn it on, though the model
 * is chosen (HEARD_NAME_MODEL in lib/ai-models.ts); HEARD_NAMES=on switches it
 * on. Without Anthropic's key it stays off.
 */
export function heardNamesEnabled(env: Env = process.env): boolean {
  return env.HEARD_NAMES?.trim().toLowerCase() === "on" && !!env.ANTHROPIC_API_KEY?.trim();
}

/**
 * "Speak marks" on a test's marks sheet (docs/voice.md, section 3): each mark it
 * hears is saved at once, though nothing reaches parents until Publish. OFF
 * until the fresh voice test has passed and the owner says to turn it on;
 * SPEAK_MARKS=on switches it on, and only on a server that can hear (Sarvam's
 * key). It has a switch of its own, apart from Speak on the class attendance
 * page, so either can be on without the other (the coordinator, 26 December
 * 2026, for the fresh voice test).
 */
export function speakMarksEnabled(env: Env = process.env): boolean {
  return env.SPEAK_MARKS?.trim().toLowerCase() === "on" && !!env.SARVAM_API_KEY?.trim();
}

/**
 * "Speak" on the class attendance page (docs/voice.md, "Speak the register"):
 * each status it hears is saved at once and the family sees it, so a wrong one
 * is worse than a question back. OFF until its own lines in the fresh voice test
 * have passed and the owner says to turn it on; SPEAK_ATTENDANCE=on switches it
 * on, and only on a server that can hear (Sarvam's key).
 */
export function speakAttendanceEnabled(env: Env = process.env): boolean {
  return env.SPEAK_ATTENDANCE?.trim().toLowerCase() === "on" && !!env.SARVAM_API_KEY?.trim();
}

// Cloudflare's published test site key that always passes (Turnstile docs,
// "Testing"). supabase/config.toml pairs it with the matching test secret.
export const TURNSTILE_TEST_SITE_KEY = "1x00000000000000000000AA";

// The request header that carries the check's token to Rahat's own public forms
// (the waitlist, the admission form, a new private code), which check it on the
// server (lib/robot-check.ts). Sign-in sends its token to Supabase instead.
export const ROBOT_CHECK_HEADER = "x-turnstile-token";

/**
 * The site key of the "I'm not a robot" check on the sign-in page, a Cloudflare
 * Turnstile widget (issue #352), or null for no check.
 *
 * TURNSTILE_SITE_KEY when it is set. Otherwise, against the local Supabase
 * stack, Cloudflare's test key, because supabase/config.toml switches the check
 * on locally and every existing .env.local predates it. Otherwise none: the page
 * shows no check and sends no token, as before. That is only safe while
 * Supabase's own CAPTCHA switch is off too, which is why production gets the
 * key first and the switch second (docs/operations.md, "The robot check on
 * sign-in").
 */
export function robotCheckSiteKey(env: Env = process.env): string | null {
  const key = env.TURNSTILE_SITE_KEY?.trim();
  if (key) return key;
  return isLocalSupabase(env.NEXT_PUBLIC_SUPABASE_URL) ? TURNSTILE_TEST_SITE_KEY : null;
}

/**
 * The team's own sign-in address. Until launch the public is shown "Launching
 * soon" at /sign-in, and the Rahat team signs in here (the owner, 24 October
 * 2026). Linked from nowhere and kept out of search engines. Knowing it lets no
 * one in: sign-ups are off, so only an account the Rahat team made is sent a
 * code (docs/operations.md, "Launching soon and the team's sign-in").
 */
export const TEAM_SIGN_IN = "/sign-in/team";

/**
 * Where a member of the Rahat team signs in, with a password only: no
 * emailed code opens a team account (the owner, 24 November 2026; audit F-106). Rahat gives a password only to a
 * team account: `npm run team:password` refuses any account that is not on the
 * team (docs/operations.md, "The Rahat team's accounts"). Linked from
 * TEAM_SIGN_IN, and kept out of search engines like it.
 */
export const TEAM_PASSWORD_SIGN_IN = "/sign-in/team/password";

/**
 * The Rahat team's second step, after its password: the six-digit code from an
 * authenticator app on the member's phone (#1003, Harsh, 21 December 2026).
 * The first time, the page shows a QR code to scan once. Only a signed-in team
 * member reaches it; TEAM_PASSWORD_SIGN_IN sends them here.
 */
export const TEAM_CODE_SIGN_IN = "/sign-in/team/code";

/**
 * Whether /sign-in and /sign-up are open to everyone. When they are not, both
 * say "Launching soon" and the team signs in at TEAM_SIGN_IN.
 *
 * SIGN_IN_OPEN=on or off when it is set; on launch day the owner sets it to on
 * in Vercel. Otherwise open against the local Supabase stack, so local work and
 * the product map's screenshots sign in at /sign-in as before, and closed
 * everywhere else: production and every Preview.
 */
export function signInOpen(env: Env = process.env): boolean {
  const value = env.SIGN_IN_OPEN?.trim().toLowerCase();
  if (value === "on") return true;
  if (value === "off") return false;
  return isLocalSupabase(env.NEXT_PUBLIC_SUPABASE_URL);
}

/** Whether the app talks to the local Supabase stack, not a hosted project. */
export function isLocalSupabase(url: string | undefined): boolean {
  try {
    const { hostname } = new URL(url ?? "");
    return hostname === "127.0.0.1" || hostname === "localhost" || hostname === "[::1]";
  } catch {
    return false;
  }
}
