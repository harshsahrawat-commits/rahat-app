import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appUrl, buildStaffWelcome, sendStaffWelcome } from "./staff-welcome";

describe("buildStaffWelcome", () => {
  it("names the school, says the sign-in is the email address, and carries no link", () => {
    const { subject, text } = buildStaffWelcome({
      to: "ritu@example.test",
      name: "Ritu Sharma",
      school: "Sunrise School",
      appUrl: "https://app.userahat.com",
      existingAccount: false,
    });
    expect(subject).toBe("Sunrise School has added you to Rahat");
    expect(text).toContain("Hi Ritu,");
    expect(text).toContain("Your sign-in is ready: it is this email address, ritu@example.test.");
    expect(text).toContain("open app.userahat.com in a browser");
    expect(text).toContain("six-digit code");
    expect(text).not.toMatch(/https?:\/\//);
    expect(text).not.toMatch(/!/);
  });

  it("tells a person who already had a sign-in that it now works here too", () => {
    const { text } = buildStaffWelcome({
      to: "arjun@example.test",
      name: "Arjun",
      school: "Sunrise School",
      appUrl: "http://127.0.0.1:3000/",
      existingAccount: true,
    });
    expect(text).toContain("Your existing Rahat sign-in (arjun@example.test) now works for Sunrise School too.");
    expect(text).toContain("open 127.0.0.1:3000/ in a browser");
  });

  it("copes with a missing name", () => {
    expect(
      buildStaffWelcome({ to: "x@example.test", name: "  ", school: "S", appUrl: "https://a", existingAccount: false }).text,
    ).toContain("Hi there,");
  });
});

describe("appUrl", () => {
  const before = process.env.NEXT_PUBLIC_SITE_URL;
  afterEach(() => {
    if (before === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
    else process.env.NEXT_PUBLIC_SITE_URL = before;
  });
  it("defaults to the live app and strips a trailing slash", () => {
    delete process.env.NEXT_PUBLIC_SITE_URL;
    expect(appUrl()).toBe("https://app.userahat.com");
    process.env.NEXT_PUBLIC_SITE_URL = "http://127.0.0.1:3000/";
    expect(appUrl()).toBe("http://127.0.0.1:3000");
  });
});

describe("sendStaffWelcome", () => {
  const key = process.env.RESEND_API_KEY;
  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
    if (key === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = key;
  });

  it("skips quietly without a key", async () => {
    delete process.env.RESEND_API_KEY;
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    expect(await sendStaffWelcome({ to: "a@example.test", name: "A", school: "S", existingAccount: false })).toEqual({
      ok: false,
      skipped: true,
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("posts the plain-text note to Resend and reports a refusal without throwing", async () => {
    process.env.RESEND_API_KEY = "re_test";
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("ok", { status: 200 }))
      .mockResolvedValueOnce(new Response("nope", { status: 422 }));
    expect(await sendStaffWelcome({ to: "a@example.test", name: "A", school: "S", existingAccount: false })).toEqual({ ok: true });
    const body = JSON.parse((fetchSpy.mock.calls[0]![1] as RequestInit).body as string);
    expect(body.to).toEqual(["a@example.test"]);
    expect(body.subject).toBe("S has added you to Rahat");
    expect(body.html).toBeUndefined();
    expect(await sendStaffWelcome({ to: "a@example.test", name: "A", school: "S", existingAccount: false })).toEqual({
      ok: false,
      skipped: false,
      error: "resend_422",
    });
  });
});
