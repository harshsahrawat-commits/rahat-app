import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import { parseHookSecrets, signStandardWebhook, verifyStandardWebhook } from "./webhook-signature";

const KEY_A = Buffer.from("a".repeat(32));
const KEY_B = Buffer.from("b".repeat(32));
const SECRET_A = `v1,whsec_${KEY_A.toString("base64")}`;
const SECRET_B = `v1,whsec_${KEY_B.toString("base64")}`;

const NOW = 1_800_000_000;
const ID = "msg_2b9d";
const BODY = JSON.stringify({ user: { phone: "919800000001" }, sms: { otp: "123456" } });

const check = (over: Partial<Parameters<typeof verifyStandardWebhook>[0]> = {}) =>
  verifyStandardWebhook({
    secrets: [KEY_A],
    id: ID,
    timestamp: String(NOW),
    signatureHeader: signStandardWebhook(KEY_A, ID, String(NOW), BODY),
    body: BODY,
    nowSeconds: NOW,
    ...over,
  });

describe("parseHookSecrets", () => {
  it("reads one secret, or several while one is being rotated", () => {
    expect(parseHookSecrets(SECRET_A)).toEqual([KEY_A]);
    expect(parseHookSecrets(`${SECRET_A}|${SECRET_B}`)).toEqual([KEY_A, KEY_B]);
    expect(parseHookSecrets(` ${SECRET_A} | ${SECRET_B} `)).toEqual([KEY_A, KEY_B]);
  });

  it("drops anything that could become an empty or guessable key", () => {
    for (const raw of [undefined, null, "", "whsec_abc", "v1,whsec_", "v1,whsec_QQ==", "not a secret", "|"]) {
      expect(parseHookSecrets(raw), String(raw)).toEqual([]);
    }
  });
});

describe("verifyStandardWebhook", () => {
  it("accepts what Supabase Auth would send", () => {
    expect(check()).toBe("ok");
  });

  it("signs the way the Standard Webhooks spec says: HMAC-SHA256 over id.timestamp.body, base64, prefixed v1", () => {
    const byHand = createHmac("sha256", KEY_A).update(`${ID}.${NOW}.${BODY}`).digest("base64");
    expect(signStandardWebhook(KEY_A, ID, String(NOW), BODY)).toBe(`v1,${byHand}`);
  });

  it("refuses a body that was changed after signing — a different number, a different code", () => {
    expect(check({ body: BODY.replace("919800000001", "919811111111") })).toBe("bad_signature");
    expect(check({ body: BODY.replace("123456", "654321") })).toBe("bad_signature");
  });

  it("refuses a signature made with another secret", () => {
    expect(check({ signatureHeader: signStandardWebhook(KEY_B, ID, String(NOW), BODY) })).toBe("bad_signature");
  });

  it("refuses a different id or timestamp than the ones that were signed", () => {
    expect(check({ id: "msg_other" })).toBe("bad_signature");
    expect(check({ timestamp: String(NOW + 1) })).toBe("bad_signature");
  });

  it("accepts either secret during a rotation, and any one of several signatures", () => {
    const signedWithB = signStandardWebhook(KEY_B, ID, String(NOW), BODY);
    expect(check({ secrets: [KEY_A, KEY_B], signatureHeader: signedWithB })).toBe("ok");
    expect(check({ signatureHeader: `v1,AAAA ${signStandardWebhook(KEY_A, ID, String(NOW), BODY)}` })).toBe("ok");
  });

  it("refuses an old request replayed later, and one dated in the future", () => {
    const at = (seconds: number) => {
      const timestamp = String(NOW + seconds);
      return check({ timestamp, signatureHeader: signStandardWebhook(KEY_A, ID, timestamp, BODY) });
    };
    expect(at(-300)).toBe("ok");
    expect(at(-301)).toBe("stale");
    expect(at(300)).toBe("ok");
    expect(at(301)).toBe("stale");
  });

  it("calls anything incomplete malformed, and never ok", () => {
    expect(check({ secrets: [] })).toBe("malformed");
    expect(check({ id: null })).toBe("malformed");
    expect(check({ timestamp: null })).toBe("malformed");
    expect(check({ timestamp: "yesterday" })).toBe("malformed");
    expect(check({ signatureHeader: null })).toBe("malformed");
    expect(check({ signatureHeader: "" })).toBe("malformed");
    expect(check({ signatureHeader: "v2,abc" })).toBe("malformed");
  });
});
