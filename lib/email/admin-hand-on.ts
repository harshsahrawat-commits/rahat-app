/**
 * The two notes Rahat sends when a school's admin account is handed on to the
 * next person (audit F-039; app/actions/admin-hand-on.ts): one to the address
 * the account signed in with until now, so the person before knows why it no
 * longer opens, and one to the next person's address, saying where to sign in.
 * Like the staff welcome (staff-welcome.ts), they carry no link: a six-digit
 * code is emailed at sign-in. Pure builders plus a sender for each note.
 */

import { appUrl } from "@/lib/app-url";
import { sendEmail, type SendEmailResult } from "./resend";

export type AdminHandOnNote = {
  school: string;
  /** Who handed it on: the principal or another admin. */
  by: string;
  previousName: string;
  nextName: string;
  nextEmail: string;
  /** Where people sign in, without a trailing slash: https://app.userahat.com */
  appUrl: string;
};

function firstNameOf(name: string): string {
  const trimmed = name.trim();
  return trimmed ? trimmed.split(/\s+/)[0]! : "there";
}

/** To the address the account signed in with before. */
export function buildHandedOnFrom(note: AdminHandOnNote & { previousEmail: string }): { subject: string; text: string } {
  const subject = `${note.school}'s admin account has been handed on`;
  const text = `Hi ${firstNameOf(note.previousName)},

${note.by} has handed ${note.school}'s admin account in Rahat on to ${note.nextName}. It now signs in with ${note.nextName}'s address, so this address (${note.previousEmail}) no longer opens it, and every device it was signed in on has been signed out.

Your diary and your chats with Rahat on the account have been erased, as they are when someone leaves, and nobody else read them.

If you were not expecting this, reply to this email.

Harsh
Rahat`;
  return { subject, text };
}

/** To the next person, who now looks after the account. */
export function buildHandedOnTo(note: AdminHandOnNote): { subject: string; text: string } {
  const host = note.appUrl.replace(/^https?:\/\//, "");
  const subject = `${note.school} has handed you its admin account in Rahat`;
  const text = `Hi ${firstNameOf(note.nextName)},

${note.by} has handed ${note.school}'s admin account in Rahat on to you. You now look after it: the school's set-up, its staff and everything else the admin does.

To sign in, open ${host} in a browser, type this email address (${note.nextEmail}), and a six-digit code will be emailed to you. There is no password and no link to click.

If you were not expecting this, reply to this email.

Harsh
Rahat`;
  return { subject, text };
}

/**
 * Sends the note to the next person. `key` names this note of this hand-over,
 * so a send tried again within a day (Rahat's clock after a stop) is the same
 * email, not a second one.
 */
export async function sendHandedOnTo(note: Omit<AdminHandOnNote, "appUrl">, key: string): Promise<SendEmailResult> {
  return sendEmail({ to: note.nextEmail, ...buildHandedOnTo({ ...note, appUrl: appUrl() }), idempotencyKey: key });
}

/** Sends the note to the address the account signed in with before; `key` as for sendHandedOnTo. */
export async function sendHandedOnFrom(
  note: Omit<AdminHandOnNote, "appUrl"> & { previousEmail: string },
  key: string,
): Promise<SendEmailResult> {
  return sendEmail({ to: note.previousEmail, ...buildHandedOnFrom({ ...note, appUrl: appUrl() }), idempotencyKey: key });
}
