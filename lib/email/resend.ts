/**
 * One plain way to send an email through Resend's REST API, for the product's
 * own messages (a staff member's welcome note first). No SDK, so a test spies
 * on global fetch, as lib/waitlist-email.ts does; the waitlist keeps its own
 * sender because its copy and its environment variables are the marketing
 * site's.
 *
 * Best effort: a missing key or a failed send is reported, never thrown. The
 * caller has already saved what mattered, and the person can be told to sign
 * in by other means.
 *
 * On a local stack, with no Resend key, LOCAL_MAILPIT_URL (the stack's
 * Mailpit, http://127.0.0.1:54324) receives the email instead through its
 * send API (POST /api/v1/send, Mailpit's API reference, read through Context7
 * on 11 November 2026), so a code Rahat emails, such as a signing code,
 * arrives where the sign-in codes do. Only a loopback address is used, so the
 * setting can never send mail anywhere else.
 */

const RESEND_ENDPOINT = "https://api.resend.com/emails";

// mail.userahat.com is the Resend-verified sender (it also sends the sign-in
// codes). Override with PRODUCT_FROM_EMAIL.
const DEFAULT_FROM = "Rahat <no-reply@mail.userahat.com>";
const DEFAULT_REPLY_TO = "harsh@userahat.com";

export type SendEmailInput = { to: string; subject: string; text: string; html?: string };

export type SendEmailResult =
  | { ok: true }
  | { ok: false; skipped: true }
  | { ok: false; skipped: false; error: string };

/** The local stack's Mailpit, when LOCAL_MAILPIT_URL names one on this computer. */
function localMailpit(): string | null {
  const raw = process.env.LOCAL_MAILPIT_URL;
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) return null;
    return url.origin;
  } catch {
    return null;
  }
}

async function sendToMailpit(origin: string, input: SendEmailInput): Promise<SendEmailResult> {
  const from = process.env.PRODUCT_FROM_EMAIL || DEFAULT_FROM;
  const match = /^(.*)<([^>]+)>\s*$/.exec(from);
  try {
    const res = await fetch(`${origin}/api/v1/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        From: match ? { Name: match[1]!.trim(), Email: match[2]!.trim() } : { Email: from.trim() },
        To: [{ Email: input.to }],
        Subject: input.subject,
        Text: input.text,
        ...(input.html ? { HTML: input.html } : {}),
      }),
    });
    if (!res.ok) {
      console.error(`[email] the local Mailpit returned ${res.status}`);
      return { ok: false, skipped: false, error: `mailpit_${res.status}` };
    }
    return { ok: true };
  } catch (err) {
    console.error("[email] Failed to reach the local Mailpit:", err);
    return { ok: false, skipped: false, error: "network" };
  }
}

export async function sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    const mailpit = localMailpit();
    if (mailpit) return sendToMailpit(mailpit, input);
    console.warn("[email] RESEND_API_KEY is not set; skipping the email.");
    return { ok: false, skipped: true };
  }
  const from = process.env.PRODUCT_FROM_EMAIL || DEFAULT_FROM;
  const replyTo = process.env.PRODUCT_REPLY_TO || DEFAULT_REPLY_TO;
  try {
    const res = await fetch(RESEND_ENDPOINT, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to: [input.to],
        reply_to: replyTo,
        subject: input.subject,
        text: input.text,
        ...(input.html ? { html: input.html } : {}),
      }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      console.error(`[email] Resend returned ${res.status}: ${detail.slice(0, 300)}`);
      return { ok: false, skipped: false, error: `resend_${res.status}` };
    }
    return { ok: true };
  } catch (err) {
    console.error("[email] Failed to send:", err);
    return { ok: false, skipped: false, error: "network" };
  }
}
