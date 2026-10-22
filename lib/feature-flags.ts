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

/** Whether the app talks to the local Supabase stack, not a hosted project. */
export function isLocalSupabase(url: string | undefined): boolean {
  try {
    const { hostname } = new URL(url ?? "");
    return hostname === "127.0.0.1" || hostname === "localhost" || hostname === "[::1]";
  } catch {
    return false;
  }
}
