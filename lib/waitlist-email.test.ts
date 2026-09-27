import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  buildConfirmationEmail,
  sendWaitlistConfirmation,
} from "./waitlist-email";

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  delete process.env.RESEND_API_KEY;
  delete process.env.WAITLIST_FROM_EMAIL;
});

afterEach(() => {
  delete process.env.RESEND_API_KEY;
  delete process.env.WAITLIST_FROM_EMAIL;
});

describe("buildConfirmationEmail", () => {
  it("greets by first name and names the school", () => {
    const { subject, text, html } = buildConfirmationEmail({
      to: "asha@example.com",
      name: "Asha Verma",
      school: "Greenfield Public School",
    });
    expect(subject).toBe("You're on the Rahat waitlist");
    expect(text).toContain("Hi Asha,");
    expect(text).toContain("waitlist for Greenfield Public School.");
    expect(html).toContain("Hi Asha,");
    expect(html).toContain("for Greenfield Public School.");
  });

  it("falls back to a neutral greeting and omits school when absent", () => {
    const { text } = buildConfirmationEmail({ to: "x@y.com" });
    expect(text).toContain("Hi there,");
    expect(text).toContain("joining the Rahat waitlist. We’ve saved your interest");
    expect(text).not.toContain(" for .");
  });

  it("stays on-brand: no exclamation marks, no emoji", () => {
    const { subject, text } = buildConfirmationEmail({
      to: "x@y.com",
      name: "Ravi",
    });
    expect(subject).not.toContain("!");
    expect(text).not.toContain("!");
    // No emoji (rough check: no astral-plane characters).
    expect(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(text)).toBe(false);
  });

  it("escapes HTML in user-supplied name and school", () => {
    const { html } = buildConfirmationEmail({
      to: "x@y.com",
      name: "<script>alert(1)</script>",
      school: 'St "Quotes" & Angle <b>',
    });
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("&amp;");
    expect(html).toContain("&quot;");
  });
});

describe("sendWaitlistConfirmation", () => {
  it("skips (no fetch) when the contact is a phone number, not an email", async () => {
    process.env.RESEND_API_KEY = "re_test";
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const result = await sendWaitlistConfirmation({ to: "98765 43210" });
    expect(result).toEqual({ ok: false, skipped: true });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("skips (no fetch) when RESEND_API_KEY is unset", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const result = await sendWaitlistConfirmation({ to: "a@b.com" });
    expect(result).toEqual({ ok: false, skipped: true });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("posts to Resend with auth + recipient when configured", async () => {
    process.env.RESEND_API_KEY = "re_test_key";
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify({ id: "x" }), { status: 200 }));

    const result = await sendWaitlistConfirmation({
      to: "  asha@example.com  ",
      name: "Asha",
      school: "Greenfield",
    });

    expect(result).toEqual({ ok: true });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0]!;
    expect(url).toBe("https://api.resend.com/emails");
    const headers = (init as RequestInit).headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer re_test_key");
    const sent = JSON.parse((init as RequestInit).body as string);
    expect(sent.to).toEqual(["asha@example.com"]); // trimmed
    // Defaults to the Resend-verified domain (mail.userahat.com), with replies
    // routed to Harsh's real inbox.
    expect(sent.from).toBe("Rahat <no-reply@mail.userahat.com>");
    expect(sent.reply_to).toBe("harsh@userahat.com");
    expect(sent.subject).toBe("You're on the Rahat waitlist");
  });

  it("honours WAITLIST_FROM_EMAIL override", async () => {
    process.env.RESEND_API_KEY = "re_test_key";
    process.env.WAITLIST_FROM_EMAIL = "Team <hello@userahat.com>";
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 200 }));

    await sendWaitlistConfirmation({ to: "a@b.com" });

    const sent = JSON.parse(
      (fetchSpy.mock.calls[0]![1] as RequestInit).body as string,
    );
    expect(sent.from).toBe("Team <hello@userahat.com>");
  });

  it("returns an error result (does not throw) when Resend responds non-2xx", async () => {
    process.env.RESEND_API_KEY = "re_test_key";
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("forbidden", { status: 403 }),
    );
    const result = await sendWaitlistConfirmation({ to: "a@b.com" });
    expect(result).toEqual({ ok: false, skipped: false, error: "resend_403" });
  });

  it("returns an error result (does not throw) on a network failure", async () => {
    process.env.RESEND_API_KEY = "re_test_key";
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("ECONNRESET"));
    const result = await sendWaitlistConfirmation({ to: "a@b.com" });
    expect(result).toEqual({ ok: false, skipped: false, error: "network" });
  });
});
