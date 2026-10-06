/**
 * The note a parent receives when the office accepts their application and
 * Rahat gives them their sign-in (docs/admissions.md, step 9; #3: "a plain
 * welcome email, with no link in it", as staff get, lib/email/staff-welcome.ts).
 * It says where to sign in, that a six-digit code will be emailed, and that
 * Rahat first asks them to confirm the child is theirs. It carries no link.
 *
 * Two kinds: a sign-in made now, or one the parent already had (a child at
 * another Rahat school, a brother or sister here, or a job at a school), which
 * the new child joins. And two reasons: the child was just admitted, or the
 * office gave the sign-in later from the child's record, after correcting an
 * email or at the family's request (step 9a). Pure builder plus a best-effort
 * sender.
 */

import { appUrl } from "@/lib/app-url";
import { sendEmail, type SendEmailResult } from "./resend";

export type ParentWelcomeInput = {
  kind: "new" | "existing";
  /** Just admitted (the default), or given later from the child's record. */
  reason?: "admitted" | "given";
  to: string;
  parentName: string;
  childName: string;
  school: string;
  className: string;
  sessionName: string;
  /** Where the parent signs in, without a trailing slash: https://app.userahat.com */
  appUrl: string;
};

const firstNameOf = (name: string, fallback: string) => name.trim().split(/\s+/)[0] || fallback;

export function buildParentWelcome(input: ParentWelcomeInput): { subject: string; text: string } {
  const parent = firstNameOf(input.parentName, "there");
  const child = firstNameOf(input.childName, "your child");
  const host = input.appUrl.replace(/^https?:\/\//, "");
  const given = input.reason === "given";
  const howToSignIn = `To sign in, open ${host} in a browser, type your email address, and a six-digit code will be emailed to you. There is no password and no link to click. The first time, Rahat asks you to confirm that ${child} is your child.`;
  const nextTime = `Next time you sign in at ${host}, Rahat asks you to confirm that ${child} is your child.`;
  // A child admitted into a Class with no session named (not placed yet, or a
  // name that couldn't be read) is said without it.
  const into = input.className ? ` to ${input.className}${input.sessionName ? ` for ${input.sessionName}` : ""}` : "";
  const admitted = `${input.school} has admitted ${input.childName}${into}.`;
  const body =
    input.kind === "new"
      ? `${given ? `${input.school} has given you a Rahat sign-in for ${input.childName}. It is this email address, ${input.to}.` : `${admitted} Your Rahat sign-in is ready: it is this email address, ${input.to}.`}

${howToSignIn}`
      : `${given ? `${input.school} has added ${input.childName} to your Rahat sign-in.` : `${admitted} You already have a Rahat sign-in, and ${child} has been added to it.`}

${nextTime}`;
  const text = `Hello ${parent},

${body}

If you were not expecting this, tell the school's office.

Rahat, for ${input.school}`;
  return { subject: `${input.school}: your Rahat sign-in for ${child}`, text };
}

export async function sendParentWelcome(input: Omit<ParentWelcomeInput, "appUrl">): Promise<SendEmailResult> {
  const { subject, text } = buildParentWelcome({ ...input, appUrl: appUrl() });
  return sendEmail({ to: input.to, subject, text });
}
