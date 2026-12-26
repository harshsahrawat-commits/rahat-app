// The product's one email sender (resend.ts), with fetch spied on: Resend
// when its key is set; with no key, nothing, unless the local stack's
// Mailpit is named, and then only at a loopback address. An email can carry
// files (L4 of docs/leaving-plan.md), for the school transfer package sent to
// a new school and the payslip that reaches a leaver after their access has
// closed (checks 6 and 8).

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sendEmail, sendTrackedEmail, type EmailAttachment } from "./resend";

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

  it("carries its key to Resend, so a send tried again within a day is one email, and an email with no key carries none", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    await sendEmail({ ...MAIL, idempotencyKey: "rahat-admin-hand-on-school-1-41-next" });
    await sendEmail(MAIL);
    const headers = fetchSpy.mock.calls.map((c) => (c as [string, RequestInit])[1].headers as Record<string, string>);
    expect(headers[0]!["Idempotency-Key"]).toBe("rahat-admin-hand-on-school-1-41-next");
    expect(headers[1]!).not.toHaveProperty("Idempotency-Key");
    // The key is a header, never part of the email.
    expect(JSON.parse(String((fetchSpy.mock.calls[0]! as [string, RequestInit])[1].body))).not.toHaveProperty("idempotencyKey");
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

  it("gives Resend the email's own key when it has one, so the same email is not sent twice, and none otherwise", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    await sendEmail({ ...MAIL, idempotencyKey: "claude-credit/2026-12-23" });
    await sendEmail(MAIL);
    expect(fetchSpy.mock.calls[0][1].headers).toMatchObject({ "Idempotency-Key": "claude-credit/2026-12-23" });
    expect(fetchSpy.mock.calls[1][1].headers).not.toHaveProperty("Idempotency-Key");
  });

  it("reports a refused send without throwing", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("LOCAL_MAILPIT_URL", "http://localhost:54324");
    fetchSpy.mockResolvedValueOnce(new Response("no", { status: 400 }));
    expect(await sendEmail(MAIL)).toEqual({ ok: false, skipped: false, error: "mailpit_400" });
  });
});

// A real PDF's first bytes, so the test sends what a payslip would start with.
const PAYSLIP: EmailAttachment = {
  filename: "Payslip November 2026.pdf",
  content: new TextEncoder().encode("%PDF-1.7\nMr Khan, November 2026"),
  contentType: "application/pdf",
};
const base64 = (a: EmailAttachment) => Buffer.from(a.content).toString("base64");

describe("an email with files attached", () => {
  it("the email part of check 8: Mr Khan's November payslip reaches him by email, with the payslip attached", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    const mail = { to: "khan@dev-school.test", subject: "Your payslip for November 2026", text: "Your payslip is attached.", attachments: [PAYSLIP] };
    expect(await sendEmail(mail)).toEqual({ ok: true });
    const body = JSON.parse(String((fetchSpy.mock.calls[0]! as [string, RequestInit])[1].body));
    expect(body.attachments).toEqual([
      { filename: "Payslip November 2026.pdf", content: base64(PAYSLIP), content_type: "application/pdf" },
    ]);
    expect(Buffer.from(body.attachments[0].content, "base64").toString()).toBe("%PDF-1.7\nMr Khan, November 2026");
  });

  it("the email part of check 6: every document of Aarav's transfer package goes to the new school in one email, each as its own file", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify({ id: "em_1" }), { status: 200 }));
    const tc = { ...PAYSLIP, filename: "Transfer certificate GVPS-TC-2026-27-0004.pdf" };
    const card = { ...PAYSLIP, filename: "Report card Term 1.pdf" };
    const sent = await sendTrackedEmail({ to: "admissions@new-school.test", subject: "Aarav's school transfer package", text: "Attached.", replyTo: "office@dev-school.test", attachments: [tc, card] });
    expect(sent).toEqual({ ok: true, id: "em_1" });
    const body = JSON.parse(String((fetchSpy.mock.calls[0]! as [string, RequestInit])[1].body));
    expect(body.attachments.map((a: { filename: string }) => a.filename)).toEqual([tc.filename, card.filename]);
  });

  it("on a test computer, the email with its files reaches the test mailbox (Mailpit)", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("LOCAL_MAILPIT_URL", "http://127.0.0.1:54324");
    expect(await sendEmail({ ...MAIL, attachments: [PAYSLIP] })).toEqual({ ok: true });
    const body = JSON.parse(String((fetchSpy.mock.calls[0]! as [string, RequestInit])[1].body));
    expect(body.Attachments).toEqual([{ Filename: "Payslip November 2026.pdf", Content: base64(PAYSLIP), ContentType: "application/pdf" }]);
  });

  it("sends an email with no files exactly as before", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    expect(await sendEmail({ ...MAIL, attachments: [] })).toEqual({ ok: true });
    expect(JSON.parse(String((fetchSpy.mock.calls[0]! as [string, RequestInit])[1].body))).not.toHaveProperty("attachments");
  });

  it("sends nothing when a file is empty, has no proper name, or does not say what kind of file it is", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    for (const bad of [
      { ...PAYSLIP, filename: "  " },
      { ...PAYSLIP, filename: "../payslip.pdf" },
      { ...PAYSLIP, filename: "payslip.pdf\r\nBcc: someone@else.test" },
      { ...PAYSLIP, content: new Uint8Array() },
      { ...PAYSLIP, contentType: "pdf" },
      { ...PAYSLIP, contentType: "application/pdf\r\nX-Other: 1" },
    ]) {
      expect(await sendEmail({ ...MAIL, attachments: [bad] })).toEqual({ ok: false, skipped: false, error: "attachment_invalid" });
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("sends nothing when the files together are too large for one email", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    const big = { ...PAYSLIP, content: new Uint8Array(15_100_000) };
    expect(await sendEmail({ ...MAIL, attachments: [big, big] })).toEqual({ ok: false, skipped: false, error: "attachments_too_large" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
