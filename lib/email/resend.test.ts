// The product's one email sender (resend.ts), with fetch spied on: Resend
// when its key is set; with no key, nothing, unless the local stack's
// Mailpit is named, and then only at a loopback address.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sendEmail } from "./resend";

const MAIL = { to: "ritu@dev-school.test", subject: "Your code to sign GVPS/TC/2026-27/0004", text: "123456" };

let fetchSpy: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchSpy = vi.fn(async () => new Response("{}", { status: 200 }));
  vi.stubGlobal("fetch", fetchSpy);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("sending an email", () => {
  it("goes through Resend when its key is set, even with a local Mailpit named", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("LOCAL_MAILPIT_URL", "http://127.0.0.1:54324");
    expect(await sendEmail(MAIL)).toEqual({ ok: true });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy.mock.calls[0]![0]).toBe("https://api.resend.com/emails");
  });

  it("is skipped with no key and no local Mailpit", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("LOCAL_MAILPIT_URL", "");
    expect(await sendEmail(MAIL)).toEqual({ ok: false, skipped: true });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("reaches the local stack's Mailpit with no key, by its send API", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("LOCAL_MAILPIT_URL", "http://127.0.0.1:54324/");
    vi.stubEnv("PRODUCT_FROM_EMAIL", "");
    expect(await sendEmail(MAIL)).toEqual({ ok: true });
    const [url, init] = fetchSpy.mock.calls[0]! as [string, RequestInit];
    expect(url).toBe("http://127.0.0.1:54324/api/v1/send");
    expect(JSON.parse(String(init.body))).toEqual({
      From: { Name: "Rahat", Email: "no-reply@mail.userahat.com" },
      To: [{ Email: "ritu@dev-school.test" }],
      Subject: MAIL.subject,
      Text: "123456",
    });
  });

  it("never sends to a Mailpit that isn't on this computer", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    for (const url of ["https://mail.example.com", "http://10.0.0.5:54324", "not a url", "http://127.0.0.1.evil.test"]) {
      vi.stubEnv("LOCAL_MAILPIT_URL", url);
      expect(await sendEmail(MAIL)).toEqual({ ok: false, skipped: true });
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("reports a refused send without throwing", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("LOCAL_MAILPIT_URL", "http://localhost:54324");
    fetchSpy.mockResolvedValueOnce(new Response("no", { status: 400 }));
    expect(await sendEmail(MAIL)).toEqual({ ok: false, skipped: false, error: "mailpit_400" });
  });
});
