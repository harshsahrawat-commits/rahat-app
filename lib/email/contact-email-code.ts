/**
 * The code that checks a family's new contact email (the families plan,
 * reading 5; audit F-011 b; migration 20261222175000): emailed to the NEW
 * address when a parent sets it on their child's page, so an address only
 * becomes the family's contact email once someone who reads it has typed the
 * code. Until then it may be a stranger's, reached by a typing slip, so the
 * email never names the child. Like every Rahat email it carries no link. Pure
 * builder plus a best-effort sender.
 */

import { sendEmail, type SendEmailResult } from "./resend";

export type ContactEmailCodeInput = { to: string; name: string; code: string; school: string };

function firstNameOf(name: string): string {
  const trimmed = name.trim();
  return trimmed ? trimmed.split(/\s+/)[0]! : "there";
}

export const CONTACT_EMAIL_CODE_WORDS = {
  subject: (school: string) => `Your code to use this email with ${school}`,
  text: (d: { firstName: string; code: string; school: string }) => `Hello ${d.firstName},

You asked for this address to be your contact email at ${d.school}. Your code is:

${d.code}

Type it on your child's page in Rahat within 10 minutes. Until then nothing changes.

If you didn't ask for this, you can ignore this email: no school email comes here without the code.

Rahat, for ${d.school}`,
} as const;

export function buildContactEmailCode(input: ContactEmailCodeInput): { subject: string; text: string } {
  return {
    subject: CONTACT_EMAIL_CODE_WORDS.subject(input.school),
    text: CONTACT_EMAIL_CODE_WORDS.text({ firstName: firstNameOf(input.name), code: input.code, school: input.school }),
  };
}

export async function sendContactEmailCode(input: ContactEmailCodeInput): Promise<SendEmailResult> {
  const { subject, text } = buildContactEmailCode(input);
  return sendEmail({ to: input.to, subject, text });
}
