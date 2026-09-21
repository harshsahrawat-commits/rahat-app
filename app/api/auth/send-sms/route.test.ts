import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signStandardWebhook } from "@/lib/sms/webhook-signature";
import { POST } from "./route";

const KEY = Buffer.from("k".repeat(32));
const SECRET = `v1,whsec_${KEY.toString("base64")}`;
const NOW = 1_800_000_000;
const BODY = JSON.stringify({ user: { id: "u1", phone: "919800000001" }, sms: { otp: "123456" } });

function hookRequest(body = BODY, { sign = body, id = "msg_1", timestamp = String(NOW) } = {}) {
  return new Request("http://localhost/api/auth/send-sms", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "webhook-id": id,
      "webhook-timestamp": timestamp,
      "webhook-signature": signStandardWebhook(KEY, id, timestamp, sign),
    },
    body,
  });
}

let info: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW * 1000);
  vi.stubEnv("SEND_SMS_HOOK_SECRET", SECRET);
  vi.stubEnv("SMS_PROVIDER", "log");
  vi.stubEnv("NODE_ENV", "test");
  info = vi.spyOn(console, "info").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  info.mockRestore();
});

describe("POST /api/auth/send-sms — Supabase Auth's Send SMS hook", () => {
  it("passes a properly signed code to the provider and answers the way Auth expects", async () => {
    const res = await POST(hookRequest());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({});
    expect(info).toHaveBeenCalledWith(expect.stringMatching(/\+919800000001.*123456/));
  });

  it("refuses a request whose body was changed after signing, and sends nothing", async () => {
    const tampered = BODY.replace("919800000001", "919811111111");
    const res = await POST(hookRequest(tampered, { sign: BODY }));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: { http_code: 401, message: "This request is not from Supabase Auth." } });
    expect(info).not.toHaveBeenCalled();
  });

  it("refuses an unsigned request", async () => {
    const res = await POST(new Request("http://localhost/api/auth/send-sms", { method: "POST", body: BODY }));
    expect(res.status).toBe(401);
    expect(info).not.toHaveBeenCalled();
  });

  it("refuses an old request replayed later", async () => {
    const res = await POST(hookRequest(BODY, { timestamp: String(NOW - 3600) }));
    expect(res.status).toBe(401);
    expect(info).not.toHaveBeenCalled();
  });

  it("is switched off entirely when no secret is configured — production today", async () => {
    vi.stubEnv("SEND_SMS_HOOK_SECRET", "");
    const res = await POST(hookRequest());
    expect(res.status).toBe(503);
    expect(info).not.toHaveBeenCalled();
  });

  it("says so, and sends nothing, when no provider is configured", async () => {
    vi.stubEnv("SMS_PROVIDER", "");
    const res = await POST(hookRequest());
    expect(res.status).toBe(503);
    expect((await res.json()).error.message).toMatch(/No text message provider/);
  });

  it("never prints a code in production, even if someone sets the log provider there", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const res = await POST(hookRequest());
    expect(res.status).toBe(503);
    expect(info).not.toHaveBeenCalled();
  });

  it("refuses a signed body that is not a Send SMS payload", async () => {
    const odd = JSON.stringify({ hello: "world" });
    expect((await POST(hookRequest(odd))).status).toBe(400);
    expect((await POST(hookRequest("not json"))).status).toBe(400);
  });

  it("is never cached", async () => {
    expect((await POST(hookRequest())).headers.get("cache-control")).toBe("no-store");
  });
});
