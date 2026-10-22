/**
 * Waitlist confirmation email — a best-effort note sent after a signup is saved.
 *
 * Uses Resend's REST API directly (no SDK dependency) so it mocks the same way
 * the /api/waitlist route already does — by spying on global `fetch`. Degrades
 * to a no-op when RESEND_API_KEY is unset, mirroring the Sheets-webhook dev
 * path: locally, forms still work end-to-end without sending real mail.
 *
 * A delivery failure must never fail the signup — the row is already persisted —
 * so every function here returns a result object instead of throwing.
 */

import { EMAIL_REGEX } from "@/lib/contact";

const RESEND_ENDPOINT = "https://api.resend.com/emails";

// Resend's "Name <email>" from-field. Must be on a Resend-verified domain to
// deliver. mail.userahat.com is already verified (it's the sender for Supabase
// Auth sign-in emails), so we reuse it here rather than the unverified apex
// userahat.com. Override via WAITLIST_FROM_EMAIL.
const DEFAULT_FROM = "Rahat <no-reply@mail.userahat.com>";

// Replies to the no-reply sender are routed here so a teacher who answers the
// confirmation reaches a real inbox. Override via WAITLIST_REPLY_TO.
const DEFAULT_REPLY_TO = "harsh@userahat.com";

// No school name (#349): the waitlist saves the school a visitor types, but the
// email never repeats it, because up to 200 characters of a stranger's text in
// an email from Rahat is a sentence and a link sent under Rahat's name.
export type WaitlistConfirmationInput = {
  /** The contact the form collected — may be an email or an Indian phone. */
  to: string;
  name?: string;
};

export type WaitlistEmailResult =
  // Sent.
  | { ok: true }
  // Intentional no-op: no API key, or the contact isn't an email (phone signup).
  | { ok: false; skipped: true }
  // Tried and failed (Resend error or network) — logged, not surfaced to the user.
  | { ok: false; skipped: false; error: string };

// The first word of the typed name, only when it reads as a name: letters,
// with an apostrophe or hyphen (D'Souza, Mary-Ann). Anything else, such as a
// web address typed as a name, gets "there" (#349; the owner, 23 October 2026).
const NAME_WORD = /^[\p{L}\p{M}][\p{L}\p{M}'’-]{0,39}$/u;

function firstNameOf(name?: string): string {
  const first = (name ?? "").trim().split(/\s+/)[0] ?? "";
  return NAME_WORD.test(first) ? first : "there";
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Builds the subject + plain-text + HTML bodies. Pure and exported so the copy
 * (which carries brand voice) can be unit-tested without touching the network.
 * Brand voice: sentence case, no exclamation marks, no emojis, address the
 * reader as "you".
 */
export function buildConfirmationEmail(input: WaitlistConfirmationInput): {
  subject: string;
  text: string;
  html: string;
} {
  const first = firstNameOf(input.name);

  const subject = "You're on the Rahat waitlist";

  const text = `Hi ${first},

Thanks for joining the Rahat waitlist. We’ve saved your interest in Rahat.

Rahat is in development. We’ll keep you updated and let you know when your school can try it.

We’ll only contact you about Rahat and your place on the waitlist.

Every teacher's evening back.

Harsh
Rahat — userahat.com`;

  const firstEsc = escapeHtml(first);

  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:0;background:#FBF1F1;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FBF1F1;">
      <tr>
        <td align="center" style="padding:40px 16px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid #EDD5D5;border-radius:14px;overflow:hidden;">
            <tr>
              <td style="padding:32px 32px 4px;">
                <span style="font-family:Georgia,'Times New Roman',serif;font-size:24px;color:#2A1518;">Rahat</span>
              </td>
            </tr>
            <tr>
              <td style="padding:12px 32px 8px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.6;color:#2A1518;">
                <p style="margin:0 0 16px;">Hi ${firstEsc},</p>
                <p style="margin:0 0 16px;">Thanks for joining the Rahat waitlist. We’ve saved your interest in Rahat.</p>
                <p style="margin:0 0 16px;">Rahat is in development. We’ll keep you updated and let you know when your school can try it.</p>
                <p style="margin:0 0 24px;color:#7A5C5F;">We’ll only contact you about Rahat and your place on the waitlist.</p>
                <p style="margin:0;font-family:Georgia,'Times New Roman',serif;font-style:italic;color:#C44569;">Every teacher's evening back.</p>
              </td>
            </tr>
            <tr>
              <td style="padding:20px 32px 32px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6;color:#2A1518;">
                <div style="border-top:1px solid #EDD5D5;padding-top:20px;">
                  <p style="margin:0;">Harsh</p>
                  <p style="margin:0;color:#7A5C5F;"><a href="https://userahat.com" style="color:#C44569;text-decoration:none;">userahat.com</a></p>
                </div>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, text, html };
}

/**
 * Sends the confirmation, best-effort. No-ops (returns `skipped`) when the
 * contact isn't an email or RESEND_API_KEY is unset. Never throws.
 */
export async function sendWaitlistConfirmation(
  input: WaitlistConfirmationInput,
): Promise<WaitlistEmailResult> {
  const to = input.to.trim();

  // The form's `contact` may be an Indian phone number — only email a real
  // email address. (We have no SMS path; a phone signup just skips the email.)
  if (!EMAIL_REGEX.test(to)) {
    return { ok: false, skipped: true };
  }

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.warn(
      "[waitlist-email] RESEND_API_KEY is not set; skipping confirmation email. " +
        "Set it (and verify the from-domain in Resend) before shipping.",
    );
    return { ok: false, skipped: true };
  }

  const from = process.env.WAITLIST_FROM_EMAIL || DEFAULT_FROM;
  const replyTo = process.env.WAITLIST_REPLY_TO || DEFAULT_REPLY_TO;
  const { subject, text, html } = buildConfirmationEmail({ ...input, to });

  try {
    const res = await fetch(RESEND_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [to],
        reply_to: replyTo,
        subject,
        text,
        html,
      }),
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      console.error(
        `[waitlist-email] Resend returned ${res.status}: ${detail.slice(0, 300)}`,
      );
      return { ok: false, skipped: false, error: `resend_${res.status}` };
    }

    return { ok: true };
  } catch (err) {
    console.error("[waitlist-email] Failed to send confirmation:", err);
    return { ok: false, skipped: false, error: "network" };
  }
}
