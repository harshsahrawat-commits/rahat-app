/**
 * The code to sign a document (the signing tail's S2; docs/documents.md,
 * section 4, "Signing"): emailed to the address the signer signs in with, when they ask
 * for it on the signing page. It carries no link, like every email Rahat
 * sends, and names what it signs, so a code someone didn't ask for is
 * recognised. Pure builder plus a best-effort sender.
 */

import { SIGNING_WORDS } from "@/lib/documents/words";
import { sendEmail, type SendEmailResult } from "./resend";

export type SigningCodeInput = { to: string; name: string; code: string; number: string; title: string; school: string };

function firstNameOf(name: string): string {
  const trimmed = name.trim();
  return trimmed ? trimmed.split(/\s+/)[0]! : "there";
}

export function buildSigningCode(input: SigningCodeInput): { subject: string; text: string } {
  return {
    subject: SIGNING_WORDS.email.subject(input.number),
    text: SIGNING_WORDS.email.text({
      firstName: firstNameOf(input.name),
      code: input.code,
      number: input.number,
      title: input.title,
      school: input.school,
    }),
  };
}

export async function sendSigningCode(input: SigningCodeInput): Promise<SendEmailResult> {
  const { subject, text } = buildSigningCode(input);
  return sendEmail({ to: input.to, subject, text });
}
