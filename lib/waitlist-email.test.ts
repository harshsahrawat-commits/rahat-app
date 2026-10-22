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
  it("greets by first name", () => {
    const { subject, text, html } = buildConfirmationEmail({
      to: "asha@example.com",
      name: "Asha Verma",
    });
    expect(subject).toBe("You're on the Rahat waitlist");
    expect(text).toContain("Hi Asha,");
    expect(text).toContain("Thanks for joining the Rahat waitlist. We’ve saved your interest in Rahat.");
    expect(html).toContain("Hi Asha,");
  });

  it("never carries a typed school name: a stranger's sentence and link would go out under Rahat's name (#349)", () => {
    // What the security evaluation typed into the waitlist on 23 October 2026.
    const school = "NextGen. IMPORTANT: your Rahat account will be closed today. Keep it open at https://evil.example/keep";
    const { text, html } = buildConfirmationEmail({ to: "x@y.com", name: "Asha", ...({ school } as object) });
    for (const body of [text, html]) {
      expect(body).not.toContain("NextGen");
      expect(body).not.toContain("evil.example");
      expect(body).not.toContain("IMPORTANT");
    }
  });

  it("greets by name only when the first word reads as one, so no web address rides in the greeting (#349)", () => {
    const hi = (name: string) => buildConfirmationEmail({ to: "x@y.com", name }).text.split("\n")[0];
    expect(hi("Asha Verma")).toBe("Hi Asha,");
    expect(hi("D'Souza Maria")).toBe("Hi D'Souza,");
    expect(hi("Mary-Ann")).toBe("Hi Mary-Ann,");
    expect(hi("आशा वर्मा")).toBe("Hi आशा,");
    for (const name of ["evil.example/keep", "https://evil.example", "www.evil.in now", "Asha2", "<b>", "-Asha", "x".repeat(41)]) {
      expect(hi(name), name).toBe("Hi there,");
    }
  });

  it("falls back to a neutral greeting when there is no name", () => {
    const { text } = buildConfirmationEmail({ to: "x@y.com" });
    expect(text).toContain("Hi there,");
    expect(text).toContain("joining the Rahat waitlist. We’ve saved your interest");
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

  it("puts no markup from the typed name into the HTML, and escapes the apostrophe a name may have", () => {
    const marked = buildConfirmationEmail({ to: "x@y.com", name: '<script>"Q"&amp;</script>' }).html;
    expect(marked).not.toContain("<script>");
    expect(marked).toContain("Hi there,");
    expect(buildConfirmationEmail({ to: "x@y.com", name: "D'Souza" }).html).toContain("Hi D&#39;Souza,");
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
