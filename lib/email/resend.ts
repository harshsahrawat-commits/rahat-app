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
 *
 * An email can carry files (L4 of docs/leaving-plan.md): the school transfer
 * package the office sends to a child's new school, and a payslip or
 * relieving letter that reaches a member of staff after their access has
 * closed (checks 6 and 8). Each goes as Base64 in Resend's `attachments`
 * (filename, content, content_type) or Mailpit's `Attachments` (Filename,
 * Content, ContentType), both read through Context7 on 29 November 2026.
 * A file Rahat could not stand behind is refused before anything is sent:
 * an empty one, a name that is blank, a path or breaks a line, a type that
 * is not `type/subtype`, or files larger together than the 40 MB after
 * Base64 that Resend takes in one email.
 */

const RESEND_ENDPOINT = "https://api.resend.com/emails";

// mail.userahat.com is the Resend-verified sender (it also sends the sign-in
// codes). Override with PRODUCT_FROM_EMAIL.
const DEFAULT_FROM = "Rahat <no-reply@mail.userahat.com>";
const DEFAULT_REPLY_TO = "harsh@userahat.com";

/** A file an email carries: the name its reader sees, its bytes and its type (`application/pdf`). */
export type EmailAttachment = { filename: string; content: Uint8Array; contentType: string };

export type SendEmailInput = {
  to: string;
  subject: string;
  text: string;
  html?: string;
  attachments?: readonly EmailAttachment[];
  /** Resend sends one email for a key in 24 hours (its Idempotency-Key header, read through Context7 on 23 December 2026). */
  idempotencyKey?: string;
};
/** An email whose replies come back to an address of its own (an email of questions, A9). */
export type SendTrackedEmailInput = SendEmailInput & { replyTo: string };

/**
 * Whether an email refused with a 409 had gone before: Resend gives it when a
 * day's idempotency key was used already, with other words or a moment ago
 * (its errors page, read 26 December 2026). For an email whose words may
 * change between tries, that is a success.
 */
export function alreadySent(result: SendEmailResult): boolean {
  return !result.ok && !result.skipped && result.error === "resend_409";
}

export type SendEmailResult =
  | { ok: true }
  | { ok: false; skipped: true }
  | { ok: false; skipped: false; error: string };

/** As SendEmailResult, with the provider's id for the email once it was taken (null from Mailpit, or when none came back). */
export type SendTrackedEmailResult =
  | { ok: true; id: string | null }
  | { ok: false; skipped: true }
  | { ok: false; skipped: false; error: string };

// Resend takes at most 40 MB in one email after Base64 (its API reference);
// counted in decimal megabytes, the smaller reading.
const MAX_ATTACHMENTS_BASE64 = 40 * 1000 * 1000;

type Encoded = { filename: string; content: string; contentType: string };

/** The files as Base64, or why they cannot be sent. Nothing is sent when this refuses. */
function encodeAttachments(files: readonly EmailAttachment[]): Encoded[] | "attachment_invalid" | "attachments_too_large" {
  let total = 0;
  for (const f of files) {
    const name = f.filename.trim();
    if (!name || name.length > 200 || /[\u0000-\u001f\u007f/\\]/.test(name) || name === "." || name === "..") return "attachment_invalid";
    if (!/^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/i.test(f.contentType)) return "attachment_invalid";
    if (f.content.byteLength === 0) return "attachment_invalid";
    total += 4 * Math.ceil(f.content.byteLength / 3);
  }
  if (total > MAX_ATTACHMENTS_BASE64) return "attachments_too_large";
  return files.map((f) => ({ filename: f.filename.trim(), content: Buffer.from(f.content).toString("base64"), contentType: f.contentType }));
}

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

async function sendToMailpit(origin: string, input: SendEmailInput & { replyTo?: string }, files: Encoded[]): Promise<SendTrackedEmailResult> {
  const from = process.env.PRODUCT_FROM_EMAIL || DEFAULT_FROM;
  const match = /^(.*)<([^>]+)>\s*$/.exec(from);
  try {
    const res = await fetch(`${origin}/api/v1/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        From: match ? { Name: match[1]!.trim(), Email: match[2]!.trim() } : { Email: from.trim() },
        To: [{ Email: input.to }],
        ...(input.replyTo ? { ReplyTo: [{ Email: input.replyTo }] } : {}),
        Subject: input.subject,
        Text: input.text,
        ...(input.html ? { HTML: input.html } : {}),
        ...(files.length > 0
          ? { Attachments: files.map((f) => ({ Filename: f.filename, Content: f.content, ContentType: f.contentType })) }
          : {}),
      }),
    });
    if (!res.ok) {
      console.error(`[email] the local Mailpit returned ${res.status}`);
      return { ok: false, skipped: false, error: `mailpit_${res.status}` };
    }
    return { ok: true, id: null };
  } catch (err) {
    console.error("[email] Failed to reach the local Mailpit:", err);
    return { ok: false, skipped: false, error: "network" };
  }
}

export async function sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const sent = await deliver(input);
  return sent.ok ? { ok: true } : sent;
}

/**
 * Sends an email whose replies go to `replyTo` in place of Rahat's usual
 * reply address, and hands back the provider's id for it, so the email can
 * be recorded as sent with that id (an email of questions, A9).
 */
export async function sendTrackedEmail(input: SendTrackedEmailInput): Promise<SendTrackedEmailResult> {
  return deliver(input);
}

async function deliver(input: SendEmailInput & { replyTo?: string }): Promise<SendTrackedEmailResult> {
  const files = encodeAttachments(input.attachments ?? []);
  if (typeof files === "string") {
    console.error(`[email] Not sent: ${files === "attachment_invalid" ? "an attached file is empty, misnamed or of no real type" : "the attached files are too large for one email"}.`);
    return { ok: false, skipped: false, error: files };
  }
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    const mailpit = localMailpit();
    if (mailpit) return sendToMailpit(mailpit, input, files);
    console.warn("[email] RESEND_API_KEY is not set; skipping the email.");
    return { ok: false, skipped: true };
  }
  const from = process.env.PRODUCT_FROM_EMAIL || DEFAULT_FROM;
  const replyTo = input.replyTo || process.env.PRODUCT_REPLY_TO || DEFAULT_REPLY_TO;
  try {
    const res = await fetch(RESEND_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        ...(input.idempotencyKey ? { "Idempotency-Key": input.idempotencyKey } : {}),
      },
      body: JSON.stringify({
        from,
        to: [input.to],
        reply_to: replyTo,
        subject: input.subject,
        text: input.text,
        ...(input.html ? { html: input.html } : {}),
        ...(files.length > 0
          ? { attachments: files.map((f) => ({ filename: f.filename, content: f.content, content_type: f.contentType })) }
          : {}),
      }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      console.error(`[email] Resend returned ${res.status}: ${detail.slice(0, 300)}`);
      return { ok: false, skipped: false, error: `resend_${res.status}` };
    }
    // Resend answers { id } for an email it took (its API reference, read through Context7).
    const body = (await res.json().catch(() => null)) as { id?: unknown } | null;
    return { ok: true, id: typeof body?.id === "string" && body.id !== "" ? body.id : null };
  } catch (err) {
    console.error("[email] Failed to send:", err);
    return { ok: false, skipped: false, error: "network" };
  }
}
