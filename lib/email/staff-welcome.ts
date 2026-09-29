/**
 * The note a new member of staff receives when the admin adds them
 * (docs/school-architecture.md, part 13, step 4: "a plain welcome email, with
 * no link in it"). It says where to sign in and that a six-digit code will be
 * emailed; it carries no link, because a link that comes back through
 * /auth/callback is exactly what Rahat's sign-in avoids. Pure builder plus a
 * best-effort sender.
 */

import { sendEmail, type SendEmailResult } from "./resend";

export type StaffWelcomeInput = {
  to: string;
  name: string;
  school: string;
  /** Where the person signs in, without a trailing slash: https://app.userahat.com */
  appUrl: string;
  /** The person already had a Rahat sign-in (another school, or a parent). */
  existingAccount: boolean;
};

function firstNameOf(name: string): string {
  const trimmed = name.trim();
  return trimmed ? trimmed.split(/\s+/)[0]! : "there";
}

export function buildStaffWelcome(input: StaffWelcomeInput): { subject: string; text: string } {
  const first = firstNameOf(input.name);
  const host = input.appUrl.replace(/^https?:\/\//, "");
  const subject = `${input.school} has added you to Rahat`;
  const account = input.existingAccount
    ? `Your existing Rahat sign-in (${input.to}) now works for ${input.school} too.`
    : `Your sign-in is ready: it is this email address, ${input.to}.`;
  const text = `Hi ${first},

${input.school} has added you to Rahat. ${account}

To sign in, open ${host} in a browser, type your email address, and a six-digit code will be emailed to you. There is no password and no link to click.

If you were not expecting this, reply to this email.

Harsh
Rahat`;
  return { subject, text };
}

/** Where people sign in: NEXT_PUBLIC_SITE_URL, as the parent invite already uses; the live app when unset. */
export function appUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://app.userahat.com").replace(/\/$/, "");
}

export async function sendStaffWelcome(input: Omit<StaffWelcomeInput, "appUrl">): Promise<SendEmailResult> {
  const { subject, text } = buildStaffWelcome({ ...input, appUrl: appUrl() });
  return sendEmail({ to: input.to, subject, text });
}
