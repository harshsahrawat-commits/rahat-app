import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Checking that a request really comes from Supabase Auth.
 *
 * Auth signs its hook requests the Standard Webhooks way
 * (standardwebhooks.com): three headers, `webhook-id`, `webhook-timestamp` and
 * `webhook-signature`, where the signature is HMAC-SHA256 over
 * `<id>.<timestamp>.<body>` with a shared secret, base64-encoded and prefixed
 * "v1,". The endpoint that receives a parent's sign-in code is public by nature
 * (Auth calls it from outside), so this check is the whole of its security:
 * without it anyone could make Rahat send, and pay for, text messages.
 *
 * Written out here rather than taken from a package: it is thirty lines of
 * node:crypto, and a dependency for thirty lines is a dependency to keep safe.
 */

const SECRET_PREFIX = "v1,whsec_";
const DEFAULT_TOLERANCE_SECONDS = 5 * 60;

export type WebhookCheck = "ok" | "malformed" | "stale" | "bad_signature";

/**
 * The secrets from configuration: one, or several separated by "|" while a
 * secret is being rotated. Anything not in the `v1,whsec_<base64>` form is
 * dropped, so a mistyped value can never become an empty, guessable key.
 */
export function parseHookSecrets(raw: string | undefined | null): Buffer[] {
  return (raw ?? "")
    .split("|")
    .map((part) => part.trim())
    .filter((part) => part.startsWith(SECRET_PREFIX))
    .map((part) => Buffer.from(part.slice(SECRET_PREFIX.length), "base64"))
    .filter((key) => key.length >= 16);
}

export function verifyStandardWebhook({
  secrets,
  id,
  timestamp,
  signatureHeader,
  body,
  nowSeconds,
  toleranceSeconds = DEFAULT_TOLERANCE_SECONDS,
}: {
  secrets: Buffer[];
  id: string | null;
  timestamp: string | null;
  signatureHeader: string | null;
  body: string;
  nowSeconds: number;
  toleranceSeconds?: number;
}): WebhookCheck {
  if (secrets.length === 0 || !id || !timestamp || !signatureHeader) return "malformed";
  if (!/^\d{1,12}$/.test(timestamp)) return "malformed";
  // An old request replayed later carries a valid signature; the timestamp is
  // inside what was signed, so it cannot be refreshed by whoever replays it.
  if (Math.abs(nowSeconds - Number(timestamp)) > toleranceSeconds) return "stale";

  const offered = signatureHeader
    .split(" ")
    .filter((part) => part.startsWith("v1,"))
    .map((part) => Buffer.from(part.slice(3), "base64"));
  if (offered.length === 0) return "malformed";

  const signed = `${id}.${timestamp}.${body}`;
  for (const secret of secrets) {
    const expected = createHmac("sha256", secret).update(signed).digest();
    for (const candidate of offered) {
      if (candidate.length === expected.length && timingSafeEqual(candidate, expected)) return "ok";
    }
  }
  return "bad_signature";
}

/** For tests and for trying the endpoint by hand: the header a given secret produces. */
export function signStandardWebhook(secret: Buffer, id: string, timestamp: string, body: string): string {
  return `v1,${createHmac("sha256", secret).update(`${id}.${timestamp}.${body}`).digest("base64")}`;
}
