/**
 * The one-minute pass for "Let Rahat work while I'm gone" (the Rahat bar,
 * step 17b; docs/agent-plan.md, decision 5): a token in the person's name,
 * signed with Rahat's own key, that Supabase's Data API trusts like the
 * person's own sign-in for one minute. Rahat's clock makes one for each
 * scheduled task it runs while the person is away (app/api/clock/tasks), so
 * every read is decided by the database's own rules for that person, exactly
 * as on their screens, and nothing more.
 *
 * The key is one ES256 private key, kept only in the server's environment as
 * a JWK with its kid (RAHAT_AWAY_SIGNING_KEY, .env.example). Its public half
 * is published by the Supabase project (the owner's question 1a: imported
 * as a standby signing key on the live project; on the local stack the CLI's
 * own development key, which the stack already trusts). The token carries
 * only who (sub), the database role (authenticated), the audience and its
 * minute (Supabase's signing-keys guide, read through Context7 on 5
 * November 2026). Node's own crypto signs it, so no JWT library is added.
 *
 * Pure but for reading the key: no Supabase, no network.
 */

import { createPrivateKey, createPublicKey, sign, verify, type KeyObject } from "node:crypto";

/** How long a pass lasts: one minute, enough for one task's reads. */
export const PASS_SECONDS = 60;

export type PassKey = { kid: string; key: KeyObject };

export type PassKeyProblem = "missing" | "unreadable" | "not_es256" | "no_kid" | "public_only" | "mismatched";

/**
 * The signing key from the environment's JWK. Answers why not when it is
 * missing or not one ES256 private key with a kid; never says what it holds.
 */
export function readPassKey(raw: string | undefined): { ok: true; key: PassKey } | { ok: false; problem: PassKeyProblem } {
  const text = raw?.trim() ?? "";
  if (!text) return { ok: false, problem: "missing" };
  let jwk: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return { ok: false, problem: "unreadable" };
    jwk = parsed as Record<string, unknown>;
  } catch {
    return { ok: false, problem: "unreadable" };
  }
  if (jwk.kty !== "EC" || jwk.crv !== "P-256" || (jwk.alg !== undefined && jwk.alg !== "ES256")) return { ok: false, problem: "not_es256" };
  if (typeof jwk.kid !== "string" || jwk.kid.trim() === "") return { ok: false, problem: "no_kid" };
  if (typeof jwk.d !== "string") return { ok: false, problem: "public_only" };
  let key: KeyObject;
  let publicHalf: KeyObject;
  try {
    key = createPrivateKey({ key: jwk as never, format: "jwk" });
    publicHalf = createPublicKey({ key: { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y } as never, format: "jwk" });
  } catch {
    return { ok: false, problem: "unreadable" };
  }
  // The private half must match the public half the project publishes, or
  // every pass would be refused with nothing to say why.
  const probe = Buffer.from("rahat-away-pass-probe");
  if (!verify("sha256", probe, publicHalf, sign("sha256", probe, key))) return { ok: false, problem: "mismatched" };
  return { ok: true, key: { kid: jwk.kid, key } };
}

const base64url = (data: Buffer | string) => Buffer.from(data).toString("base64url");

/** A pass for one person, from a moment, for PASS_SECONDS. */
export function mintPass(key: PassKey, userId: string, now: Date): { token: string; expiresAt: Date } {
  const iat = Math.floor(now.getTime() / 1000);
  const exp = iat + PASS_SECONDS;
  const header = { alg: "ES256", kid: key.kid, typ: "JWT" };
  const claims = { sub: userId, role: "authenticated", aud: "authenticated", iat, exp };
  const signingInput = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(claims))}`;
  // ES256 in a JWT is the raw r||s pair (RFC 7518, 3.4), not DER.
  const signature = sign("sha256", Buffer.from(signingInput), { key: key.key, dsaEncoding: "ieee-p1363" });
  return { token: `${signingInput}.${base64url(signature)}`, expiresAt: new Date(exp * 1000) };
}
