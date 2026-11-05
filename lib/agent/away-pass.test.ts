import { createPublicKey, generateKeyPairSync, verify } from "node:crypto";
import { describe, expect, it } from "vitest";
import { mintPass, PASS_SECONDS, readPassKey } from "./away-pass";

const KID = "b81269f1-21d8-4f2e-b719-c2240a840d90";
const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const JWK = { ...privateKey.export({ format: "jwk" }), kid: KID, alg: "ES256" };
const decode = (part: string) => JSON.parse(Buffer.from(part, "base64url").toString("utf8")) as Record<string, unknown>;

describe("the signing key for the one-minute pass", () => {
  it("is one ES256 private key with its kid", () => {
    const read = readPassKey(JSON.stringify(JWK));
    expect(read.ok && read.key.kid).toBe(KID);
  });

  it("says why not, and never what it holds", () => {
    expect(readPassKey(undefined)).toEqual({ ok: false, problem: "missing" });
    expect(readPassKey("  ")).toEqual({ ok: false, problem: "missing" });
    expect(readPassKey("not json")).toEqual({ ok: false, problem: "unreadable" });
    expect(readPassKey("[1]")).toEqual({ ok: false, problem: "unreadable" });
    expect(readPassKey(JSON.stringify({ ...JWK, crv: "P-384" }))).toEqual({ ok: false, problem: "not_es256" });
    expect(readPassKey(JSON.stringify({ ...JWK, alg: "RS256" }))).toEqual({ ok: false, problem: "not_es256" });
    expect(readPassKey(JSON.stringify({ ...JWK, kid: "" }))).toEqual({ ok: false, problem: "no_kid" });
    expect(readPassKey(JSON.stringify({ ...JWK, d: undefined }))).toEqual({ ok: false, problem: "public_only" });
    expect(readPassKey(JSON.stringify({ ...JWK, x: "AAAA" }))).toEqual({ ok: false, problem: "unreadable" });
    // Another key's private half under this key's public half.
    const other = generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ format: "jwk" });
    expect(readPassKey(JSON.stringify({ ...JWK, d: other.d }))).toEqual({ ok: false, problem: "mismatched" });
  });
});

describe("the one-minute pass", () => {
  const read = readPassKey(JSON.stringify(JWK));
  if (!read.ok) throw new Error("test key unreadable");
  const now = new Date("2026-11-06T02:00:00.400Z");

  it("names the person as an ordinary signed-in user, for one minute, under Rahat's key", () => {
    const { token, expiresAt } = mintPass(read.key, "user-gupta", now);
    const [header, claims] = token.split(".");
    expect(decode(header)).toEqual({ alg: "ES256", kid: KID, typ: "JWT" });
    const iat = Math.floor(now.getTime() / 1000);
    expect(decode(claims)).toEqual({ sub: "user-gupta", role: "authenticated", aud: "authenticated", iat, exp: iat + PASS_SECONDS });
    expect(expiresAt.getTime()).toBe((iat + PASS_SECONDS) * 1000);
  });

  it("carries a signature the published public half checks, as a JWT's raw ES256 pair", () => {
    const { token } = mintPass(read.key, "user-gupta", now);
    const [header, claims, signature] = token.split(".");
    const sig = Buffer.from(signature, "base64url");
    expect(sig).toHaveLength(64);
    const publicKey = createPublicKey(privateKey);
    expect(verify("sha256", Buffer.from(`${header}.${claims}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, sig)).toBe(true);
    // Another person's name under the same signature does not check.
    const forged = Buffer.from(JSON.stringify({ ...decode(claims), sub: "user-sharma" })).toString("base64url");
    expect(verify("sha256", Buffer.from(`${header}.${forged}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, sig)).toBe(false);
  });
});
