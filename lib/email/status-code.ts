/**
 * A new private code (docs/admissions.md, step 18): sent when a family asks
 * for one on its application's own page, to the email it chose for its Rahat
 * sign-in. The new code replaces the old. It carries no link, like every
 * email Rahat sends. Pure builder plus a best-effort sender.
 */

import { sendEmail, type SendEmailResult } from "./resend";

export type StatusCodeInput = {
  to: string;
  parentName: string;
  childName: string;
  school: string;
  className: string;
  sessionName: string;
  reference: string;
  accessCode: string;
};

function firstNameOf(name: string): string {
  const trimmed = name.trim();
  return trimmed ? trimmed.split(/\s+/)[0]! : "there";
}

export function buildStatusCode(input: StatusCodeInput): { subject: string; text: string } {
  const subject = `Your new private code: ${input.childName}, ${input.className}, ${input.school}`;
  const text = `Hello ${firstNameOf(input.parentName)},

Here is a new private code for ${input.childName}'s application to ${input.school}, for ${input.className} in ${input.sessionName}:

${input.accessCode}

With the reference number ${input.reference}, it opens the application's own page: scan the school's QR code and choose "Check your application". The code you had before no longer works. Keep this one to yourself.

If you didn't ask for a new code, you can ignore this email: nothing about the application has changed.

Rahat, for ${input.school}`;
  return { subject, text };
}

export async function sendStatusCode(input: StatusCodeInput): Promise<SendEmailResult> {
  const { subject, text } = buildStatusCode(input);
  return sendEmail({ to: input.to, subject, text });
}
