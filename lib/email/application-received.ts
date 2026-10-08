/**
 * The email a parent receives after sending the school's admission form
 * (docs/admissions.md, step 3): the reference number, the Class and session,
 * whether it is an application or a place on the waiting list, and what
 * happens next (for an entry-level application, that the school checks the
 * claims against the proofs uploaded and the day of the first list), and the
 * private code that, with the reference, opens the application's own page
 * (step 18). It goes to the email the parents chose for the family's Rahat
 * sign-in, and carries no link, like every email Rahat sends. Pure builder
 * plus a best-effort sender: the application is saved whether or not the
 * email goes.
 */

import type { WaitReason } from "@/lib/admissions/application";
import { formatDate } from "@/lib/dates";
import { sendEmail, type SendEmailResult } from "./resend";

export type ApplicationReceivedInput = {
  to: string;
  /** The parent the email is addressed to. */
  parentName: string;
  childName: string;
  school: string;
  className: string;
  sessionName: string;
  reference: string;
  kind: "application" | "waiting_list";
  /** Why the waiting list, when it is one. */
  reason: WaitReason | null;
  /** The day of the first list, for an entry-level application (step 14). */
  firstList?: string | null;
  /** The private code for the application's own page (step 18); none when the same form came again. */
  accessCode?: string | null;
};

function firstNameOf(name: string): string {
  const trimmed = name.trim();
  return trimmed ? trimmed.split(/\s+/)[0]! : "there";
}

const WHY: Record<WaitReason, string> = {
  full: "the Class is at capacity right now",
  not_yet: "the school has not opened this Class's seats yet",
  closed: "the school is not taking applications right now",
};

export function buildApplicationReceived(input: ApplicationReceivedInput): { subject: string; text: string } {
  const first = firstNameOf(input.parentName);
  const forWhat = `${input.className} in ${input.sessionName}`;
  const waiting = input.kind === "waiting_list";
  const subject = waiting
    ? `Waiting list: ${input.childName}, ${input.className}, ${input.school}`
    : `Application received: ${input.childName}, ${input.className}, ${input.school}`;
  const opening = waiting
    ? `${input.school} has put ${input.childName} on the waiting list for ${forWhat}, because ${WHY[input.reason ?? "full"]}.`
    : `${input.school} has received the admission application for ${input.childName}, for ${forWhat}.`;
  const next = waiting
    ? "If a seat opens, the school's office will contact you on the phone number or email you gave."
    : input.firstList
      ? `The school checks each claim for points against the proof you uploaded; if your child is offered a seat, bring the original papers when you come to complete the admission. Its first list, with every applicant's points, is on ${formatDate(input.firstList)}.`
      : "The school's office will look at the application and contact you on the phone number or email you gave.";
  const text = `Hello ${first},

${opening}

Your reference number is ${input.reference}. Keep it: the school may ask for it.${
    input.accessCode
      ? `

Your private code is ${input.accessCode}. With the reference number it opens your application's own page, where you can see how it stands: scan the school's QR code and choose "Check your application". Keep the code to yourself.`
      : ""
  }

${next} If your child is admitted, the school will give your family a Rahat sign-in for this email address, ${input.to}.

If something in the form was wrong, tell the school's office.

Rahat, for ${input.school}`;
  return { subject, text };
}

export async function sendApplicationReceived(input: ApplicationReceivedInput): Promise<SendEmailResult> {
  const { subject, text } = buildApplicationReceived(input);
  return sendEmail({ to: input.to, subject, text });
}
