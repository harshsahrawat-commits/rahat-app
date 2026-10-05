/**
 * The emails a family receives when the office decides on their application
 * (docs/admissions.md, step 7): a plain decline, with the school's reason when
 * the office gives one, and a seat offered from the waiting list. They go to
 * the email the parents chose for the family's Rahat sign-in and carry no
 * link, like every email Rahat sends. Pure builders plus a best-effort sender:
 * the decision is saved whether or not the email goes.
 */

import { sendEmail, type SendEmailResult } from "./resend";

export type DecisionEmailInput = {
  to: string;
  parentName: string;
  childName: string;
  school: string;
  className: string;
  sessionName: string;
  reference: string;
  /** The office's reason, for a decline. */
  reason?: string | null;
};

function firstNameOf(name: string): string {
  const trimmed = name.trim();
  return trimmed ? trimmed.split(/\s+/)[0]! : "there";
}

export function buildDeclineEmail(input: DecisionEmailInput): { subject: string; text: string } {
  const reason = input.reason?.trim();
  const text = `Hello ${firstNameOf(input.parentName)},

${input.school} is not able to offer ${input.childName} a place in ${input.className} for ${input.sessionName}.${reason ? `

The school's note: ${reason}` : ""}

Your reference number was ${input.reference}. If you have a question, contact the school's office.

Rahat, for ${input.school}`;
  return { subject: `Your application to ${input.school}: ${input.childName}`, text };
}

export function buildOfferEmail(input: DecisionEmailInput): { subject: string; text: string } {
  const text = `Hello ${firstNameOf(input.parentName)},

A seat has opened: ${input.school} can now offer ${input.childName} a place in ${input.className} for ${input.sessionName}, from the waiting list.

To take it, contact the school's office soon and give your reference number, ${input.reference}. The school will then admit your child.

Rahat, for ${input.school}`;
  return { subject: `A seat for ${input.childName} at ${input.school}`, text };
}

export async function sendDecisionEmail(kind: "declined" | "offered", input: DecisionEmailInput): Promise<SendEmailResult> {
  const { subject, text } = kind === "declined" ? buildDeclineEmail(input) : buildOfferEmail(input);
  return sendEmail({ to: input.to, subject, text });
}
