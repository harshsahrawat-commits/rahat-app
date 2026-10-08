/**
 * A list's email (docs/admissions.md, steps 17 and 21b): when a Nursery, KG or
 * Class I list goes up (the first, the second or the later one), each family
 * on it hears its child's place and the points behind it, criterion by
 * criterion (the owner, 8 October 2026). Twins are in one email. It says
 * where the full list is, when the school takes questions about the points,
 * whether another list follows, and the reference, and carries no link, like
 * every email Rahat sends. Pure builder plus a best-effort sender.
 */

import type { Round } from "@/lib/admissions/entry-lists";
import { formatDate } from "@/lib/dates";
import { sendEmail, type SendEmailResult } from "./resend";

const LIST_NAME: Record<Round, string> = { first: "first list", second: "second list", later: "later list" };

export type ListPlace = { kind: "offered" } | { kind: "waiting"; place: number };

export type ListNoticeInput = {
  to: string;
  /** Which list went up; the first when left out. */
  round?: Round;
  /** The parent the email is addressed to. */
  parentName: string;
  /** The family's children on the list: one, or twins, who go together. */
  children: {
    name: string;
    reference: string;
    place: ListPlace;
    /** The seats they are placed in, such as "the general seats". */
    seats: string;
    points: number;
    /** Each criterion with points, as the list shows it: "Distance 70". */
    breakdown: { label: string; points: number }[];
  }[];
  school: string;
  className: string;
  sessionName: string;
  /** The days the school takes questions about this list, when it set them. */
  queries: { from: string; until: string | null } | null;
  /** The last day a family offered a seat has to complete the admission (step 21a): the day before the next list. */
  admitBy?: string | null;
  /** The next list's day; null when this is the school's last list (step 21b). Left out: not said. */
  nextListOn?: string | null;
};

function firstNameOf(name: string): string {
  const trimmed = name.trim();
  return trimmed ? trimmed.split(/\s+/)[0]! : "there";
}

const together = (names: string[]) => (names.length <= 2 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

function placeLine(c: ListNoticeInput["children"][number]): string {
  const where = c.place.kind === "offered" ? `is offered a seat in ${c.seats}` : `is on the waiting list for ${c.seats}, at place ${c.place.place}`;
  const parts = c.breakdown.filter((b) => b.points > 0).map((b) => `${b.label} ${b.points}`);
  return `${c.name} ${where}, with ${c.points} ${c.points === 1 ? "point" : "points"}${parts.length > 0 ? ` (${parts.join(", ")})` : ""}.`;
}

export function buildListNotice(input: ListNoticeInput): { subject: string; text: string } {
  const first = firstNameOf(input.parentName);
  const names = input.children.map((c) => c.name);
  const who = together(names);
  const twins = names.length > 1;
  const offered = input.children.some((c) => c.place.kind === "offered");
  const listName = LIST_NAME[input.round ?? "first"];
  const subject = `${listName[0]!.toUpperCase()}${listName.slice(1)}: ${who}, ${input.className}, ${input.school}`;
  const lines = input.children.map(placeLine).join("\n");
  const twinsLine = twins ? "\n\nAs twins, they go through the list together." : "";
  const next = offered
    ? input.admitBy
      ? `To complete the admission, come to the school's office by ${formatDate(input.admitBy)} with the original papers for the claims; a seat not taken by then passes to the waiting list.`
      : "The school will tell you how to complete the admission."
    : input.nextListOn === null
      ? `This is the school's last list for ${input.sessionName}.`
      : input.nextListOn
        ? `If a seat comes free, the school offers it to the waiting list in order, in its next list on ${formatDate(input.nextListOn)}.`
        : "If a seat comes free, the school offers it to the waiting list in order, in its later lists.";
  const queries = input.queries
    ? `\n\nIf you have a question about the points, ask the school's office ${
        input.queries.until && input.queries.until !== input.queries.from
          ? `between ${formatDate(input.queries.from)} and ${formatDate(input.queries.until)}`
          : `on ${formatDate(input.queries.from)}`
      }.`
    : "";
  const references = input.children.map((c) => c.reference).join(" and ");
  const text = `Hello ${first},

${input.school} has put up its ${listName} for ${input.className} in ${input.sessionName}.

${lines}${twinsLine}

${next} The full list, with every applicant's points, is on the school's notice board and on its admissions page: scan the school's QR code.${queries}

Your reference ${twins ? "numbers are" : "number is"} ${references}.

Rahat, for ${input.school}`;
  return { subject, text };
}

export async function sendListNotice(input: ListNoticeInput): Promise<SendEmailResult> {
  const { subject, text } = buildListNotice(input);
  return sendEmail({ to: input.to, subject, text });
}
