import { isLocalSupabase, robotCheckSiteKey, ROBOT_CHECK_HEADER } from "@/lib/feature-flags";

/**
 * The "I'm not a robot" check on Rahat's own public forms, checked on the server
 * (issue #349): the website's waitlist, a school's admission form, and a new
 * private code for an application. Each sends an email to an address a visitor
 * types, from the account that also sends sign-in codes and allows 100 emails a
 * day, so a script must not be able to send them by the hundred. Sign-in needs
 * none of this: Supabase checks its own token (#352).
 *
 * The browser sends the token from components/auth/RobotCheck.tsx in the
 * ROBOT_CHECK_HEADER header; Cloudflare's siteverify says whether it is real,
 * fresh and unused (Turnstile docs, "Server-side validation").
 *
 * A form is checked only while BOTH keys are set: the site key, which puts the
 * check on the page, and the secret, which lets the server ask Cloudflare. The
 * pages show the check on these forms only then too (formsRobotCheckSiteKey),
 * so with one key alone a form neither waits for Cloudflare nor is refused,
 * and deleting the secret puts the forms back as they were. Against the local
 * stack both fall back to Cloudflare's always-pass test keys, as sign-in's do,
 * so a request with no token is refused there too.
 *
 * Read on the server only. The secret comes from the environment at request
 * time and is never in a browser file (only NEXT_PUBLIC_ values are).
 */

// Cloudflare's published test secret that always passes (Turnstile docs,
// "Testing"); the pair of TURNSTILE_TEST_SITE_KEY. Not a secret.
export const TURNSTILE_TEST_SECRET = "1x0000000000000000000000000000000AA";

const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
// Cloudflare's longest token.
const MAX_TOKEN_LENGTH = 2048;
// A form waits at most this long for Cloudflare's answer, then is refused.
const TIMEOUT_MS = 5_000;

type Env = Record<string, string | undefined>;

/** TURNSTILE_SECRET_KEY; against the local stack, Cloudflare's test secret; otherwise none. */
export function robotCheckSecret(env: Env = process.env): string | null {
  const secret = env.TURNSTILE_SECRET_KEY?.trim();
  if (secret) return secret;
  return isLocalSupabase(env.NEXT_PUBLIC_SUPABASE_URL) ? TURNSTILE_TEST_SECRET : null;
}

/** Whether the forms are checked: only with both keys (see above). */
export function robotCheckEnforced(env: Env = process.env): boolean {
  return robotCheckSiteKey(env) !== null && robotCheckSecret(env) !== null;
}

/**
 * The site key a public form's page shows the check with: the site key while
 * the forms are checked, and none otherwise, so a form never waits for
 * Cloudflare when its server would not ask (found in review). Sign-in uses
 * robotCheckSiteKey alone, because Supabase, not Rahat, checks its token.
 */
export function formsRobotCheckSiteKey(env: Env = process.env): string | null {
  return robotCheckEnforced(env) ? robotCheckSiteKey(env) : null;
}

/**
 * Whether this request may go on. True when the check is not enforced; else
 * only when Cloudflare confirms its token. No token, a refused one, or no
 * answer from Cloudflare in time is a no: the form says so and the person
 * tries again, and nothing is saved or sent.
 */
export async function passesRobotCheck(
  req: { headers: Headers },
  ip: string,
  env: Env = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  const secret = robotCheckSecret(env);
  if (robotCheckSiteKey(env) === null || secret === null) return true;
  const token = req.headers.get(ROBOT_CHECK_HEADER)?.trim() ?? "";
  if (!token || token.length > MAX_TOKEN_LENGTH) return false;
  try {
    const res = await fetchImpl(SITEVERIFY, {
      method: "POST",
      headers: { "content-type": "application/json" },
      // remoteip only when it is an address: getClientIp answers "unknown" without one.
      body: JSON.stringify({ secret, response: token, ...(ip && ip !== "unknown" ? { remoteip: ip } : {}) }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const result = (await res.json().catch(() => null)) as { success?: unknown; "error-codes"?: unknown } | null;
    if (result?.success === true) return true;
    console.warn("[robot-check] Token refused:", result?.["error-codes"] ?? res.status);
    return false;
  } catch (err) {
    console.error("[robot-check] Couldn't reach Cloudflare:", err);
    return false;
  }
}
