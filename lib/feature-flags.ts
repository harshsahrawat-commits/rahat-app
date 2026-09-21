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
