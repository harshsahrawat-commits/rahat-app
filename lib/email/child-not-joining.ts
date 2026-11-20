/**
 * The short correction a Class teacher receives when the office takes back an
 * admission entered by mistake (#575; the owner, 20 November 2026): the child
 * they were told about, or saw under "For your information", is not joining
 * their Section after all. Only the Class teacher is written to; the office
 * tells the family itself. Like every Rahat email it carries no link (#3).
 * Pure builder plus a best-effort sender.
 */

import { sendEmail, type SendEmailResult } from "./resend";

export type ChildNotJoiningEmailInput = {
  to: string;
  teacherName: string;
  childName: string;
  /** The Section, such as 8-A. */
  section: string;
  school: string;
  /** The teacher signs in to Rahat, so their home page showed the child. */
  signsIn: boolean;
};

function firstNameOf(name: string): string {
  const trimmed = name.trim();
  return trimmed ? trimmed.split(/\s+/)[0]! : "there";
}

export function buildChildNotJoiningEmail(input: ChildNotJoiningEmailInput): { subject: string; text: string } {
  const child = firstNameOf(input.childName);
  const home = input.signsIn ? ` and no longer shows on your Rahat home` : "";
  const text = `Hi ${firstNameOf(input.teacherName)},

${input.childName} is not joining ${input.section} at ${input.school} after all. The office entered the admission by mistake and has taken it back.

${child} is off ${input.section}'s register and lists${home}. There is nothing you need to do.

Rahat`;
  return { subject: `Correction: ${input.childName} is not joining ${input.section}`, text };
}

export async function sendChildNotJoiningEmail(input: ChildNotJoiningEmailInput): Promise<SendEmailResult> {
  const { subject, text } = buildChildNotJoiningEmail(input);
  return sendEmail({ to: input.to, subject, text });
}
