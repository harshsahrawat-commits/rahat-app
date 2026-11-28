import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The address Resend calls with each received email (A10). What is tested is
// its contract: nothing is read or kept without the three settings, nobody
// but Resend can call it, and a failure Resend may get past is answered 500
// so it tries again. The steps themselves are lib/adapting/reply-mail.test.ts.
const { mockAdmin, mockReceive } = vi.hoisted(() => ({ mockAdmin: vi.fn(), mockReceive: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: mockAdmin }));
vi.mock("@/lib/adapting/reply-mail", async (real) => ({ ...(await real<typeof import("@/lib/adapting/reply-mail")>()), receiveReply: mockReceive }));

import { POST } from "./route";

const SECRET = `whsec_${Buffer.from("the webhook's own secret").toString("base64")}`;
const BODY = JSON.stringify({ type: "email.received", data: { email_id: "em_1" } });

function call(body = BODY, over: { sign?: boolean; at?: number } = {}) {
  const id = "msg_1";
  const ts = String(over.at ?? Math.floor(Date.now() / 1000));
  const sig = createHmac("sha256", Buffer.from(SECRET.slice(6), "base64")).update(`${id}.${ts}.${body}`).digest("base64");
  const headers: Record<string, string> = over.sign === false ? {} : { "svix-id": id, "svix-timestamp": ts, "svix-signature": `v1,${sig}` };
  return POST(new Request("https://app.example/api/mail/received", { method: "POST", headers, body }));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("RESEND_WEBHOOK_SECRET", SECRET);
  vi.stubEnv("RESEND_API_KEY", "re_test");
  vi.stubEnv("RAHAT_REPLY_DOMAIN", "reply.userahat.com");
  vi.spyOn(console, "info").mockImplementation(() => {});
  mockAdmin.mockReturnValue({ rpc: vi.fn(), storage: { from: vi.fn() } });
  mockReceive.mockResolvedValue({ kept: "saved", files: 0, filesLeft: 0 });
});
afterEach(() => vi.unstubAllEnvs());

describe("POST /api/mail/received", () => {
  it.each(["RESEND_WEBHOOK_SECRET", "RESEND_API_KEY", "RAHAT_REPLY_DOMAIN"])("keeps nothing without %s", async (name) => {
    vi.stubEnv(name, "");
    expect((await call()).status).toBe(503);
    expect(mockReceive).not.toHaveBeenCalled();
  });

  it("refuses a call Resend did not sign, or signed long ago", async () => {
    expect((await call(BODY, { sign: false })).status).toBe(401);
    expect((await call(BODY, { at: Math.floor(Date.now() / 1000) - 3600 })).status).toBe(401);
    expect(mockReceive).not.toHaveBeenCalled();
    expect(mockAdmin).not.toHaveBeenCalled();
  });

  it("hands a signed event to the reply reader at the receiving domain, and asks for another try when it must", async () => {
    const res = await call();
    expect(res.status).toBe(200);
    expect(mockReceive).toHaveBeenCalledWith(JSON.parse(BODY), "reply.userahat.com", expect.any(Object));
    mockReceive.mockResolvedValue({ kept: "retry", where: "saving the reply" });
    expect((await call()).status).toBe(500);
  });
});
