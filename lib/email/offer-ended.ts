/**
 * An offered seat that ends without an admission (docs/admissions.md, step
 * 21a), told to the family: an original paper that didn't match its upload
 * (the claim counts no points and the child stays on the waiting list for
 * the next list, the owner, 8 October 2026), or the time to complete the
 * admission passing (the seat passes down the waiting list). A family that
 * turns a seat down told the school itself, so gets no email. It goes to the
 * email the family chose for its Rahat sign-in, names twins together, and
 * carries no link, like every email Rahat sends. Pure builder plus a
 * best-effort sender.
 */

import { formatDate } from "@/lib/dates";
import { sendEmail, type SendEmailResult } from "./resend";

export type OfferEndedInput = {
  to: string;
  parentName: string;
  /** The family's children whose offer ended: one, or twins. */
  children: { name: string; reference: string }[];
  school: string;
  className: string;
  /** The seats offered, such as "the general seats". */
  seats: string;
} & ({ reason: "original_mismatch"; claim: string } | { reason: "lapsed"; deadline: string });

function firstNameOf(name: string): string {
  const trimmed = name.trim();
  return trimmed ? trimmed.split(/\s+/)[0]! : "there";
}

const together = (names: string[]) => (names.length <= 2 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

export function buildOfferEnded(input: OfferEndedInput): { subject: string; text: string } {
  const who = together(input.children.map((c) => c.name));
  const many = input.children.length > 1;
  const references = input.children.map((c) => c.reference).join(" and ");
  const subject =
    input.reason === "original_mismatch"
      ? `The offer of a seat is withdrawn: ${who}, ${input.className}, ${input.school}`
      : `The offered seat has passed on: ${who}, ${input.className}, ${input.school}`;
  const what =
    input.reason === "original_mismatch"
      ? `When you came to complete the admission, the original paper for "${input.claim}" didn't match the copy uploaded with the form. So that claim counts no points, and the offer of a seat in ${input.seats} is withdrawn.

${who} ${many ? "stay" : "stays"} on the waiting list: the school's next list places ${many ? "them" : "the child"} by the corrected points.`
      : `The time to complete ${who}'s admission ended on ${formatDate(input.deadline)}, so the offered seat in ${input.seats} has passed to the next child on the waiting list.`;
  const text = `Hello ${firstNameOf(input.parentName)},

${what}

If you have a question, ask ${input.school}'s office.

Your reference ${many ? "numbers are" : "number is"} ${references}.

Rahat, for ${input.school}`;
  return { subject, text };
}

export async function sendOfferEnded(input: OfferEndedInput): Promise<SendEmailResult> {
  const { subject, text } = buildOfferEnded(input);
  return sendEmail({ to: input.to, subject, text });
}
