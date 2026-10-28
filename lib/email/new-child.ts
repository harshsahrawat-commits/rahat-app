/**
 * The short email a Class teacher receives when a child joins their Section
 * (docs/admissions.md, step 12): who joined, from when, whether it is partway
 * through the session, and where to see them. Like every Rahat email it
 * carries no link (#3); the address is written out as text. Pure builder plus
 * a best-effort sender.
 */

import { appUrl } from "@/lib/app-url";
import { NEW_FOR_DAYS } from "@/lib/school/new-in-my-classes";
import { sendEmail, type SendEmailResult } from "./resend";

export type NewChildEmailInput = {
  to: string;
  teacherName: string;
  childName: string;
  /** The Section, such as 4-A. */
  section: string;
  school: string;
  /** The child's first day in the Section, as a parent reads it: 6 Oct 2026. */
  firstDay: string;
  /** The first day is still to come (a place in a later session). */
  later: boolean;
  midSession: boolean;
  /** The teacher signs in to Rahat, so their home page shows the child. */
  signsIn: boolean;
  /** Where people sign in, without a trailing slash. */
  appUrl: string;
};

function firstNameOf(name: string): string {
  const trimmed = name.trim();
  return trimmed ? trimmed.split(/\s+/)[0]! : "there";
}

export function buildNewChildEmail(input: NewChildEmailInput): { subject: string; text: string } {
  const host = input.appUrl.replace(/^https?:\/\//, "");
  const child = firstNameOf(input.childName);
  const when = input.later ? `joins ${input.section} at ${input.school} on ${input.firstDay}` : `has joined ${input.section} at ${input.school}, from ${input.firstDay}`;
  const partway = input.midSession ? ", partway through the session" : "";
  const home = input.signsIn
    ? `For ${NEW_FOR_DAYS} days you'll see ${child} under "For your information" on your Rahat home, at ${host}.\n\n`
    : "";
  const text = `Hi ${firstNameOf(input.teacherName)},

${input.childName} ${when}${partway}. You are ${input.section}'s Class teacher, so the office has let you know.

${home}Please help ${child} settle in${input.midSession ? " and catch up with what the class has already done" : ""}.

Rahat`;
  return { subject: `New in ${input.section}: ${input.childName}`, text };
}

export async function sendNewChildEmail(input: Omit<NewChildEmailInput, "appUrl">): Promise<SendEmailResult> {
  const { subject, text } = buildNewChildEmail({ ...input, appUrl: appUrl() });
  return sendEmail({ to: input.to, subject, text });
}
