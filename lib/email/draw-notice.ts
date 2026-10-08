/**
 * The notice of a draw of lots (docs/admissions.md, steps 19 and 20): the email each
 * family in a draw receives when the office schedules it, so they are told
 * at least two days before, as Delhi's circular of 22 November 2025 asks
 * (paragraph 16: by website, notice board and email). It says when and where
 * the draw is held, which child (or twins, on one slip) is in it and why, that
 * it is held before the parents and filmed, how (paper slips, or on screen
 * from a number the parents make, which anyone can check afterwards), and the
 * reference. It goes to the
 * email the family chose for its Rahat sign-in and carries no link, like
 * every email Rahat sends. Pure builder plus a best-effort sender.
 */

import { drawDay, drawWhen, type DrawKind, type DrawMethod } from "@/lib/admissions/entry-draws";
import { sendEmail, type SendEmailResult } from "./resend";

export type DrawNoticeInput = {
  to: string;
  /** The parent the email is addressed to. */
  parentName: string;
  /** The family's children in this draw: one, or a set of twins on one slip. */
  children: { name: string; reference: string }[];
  school: string;
  className: string;
  sessionName: string;
  /** The seats the draw is for, such as "the general seats". */
  seats: string;
  kind: DrawKind;
  /** The tied points, for a tie. */
  points: number | null;
  /** When it is held (ISO), and where. */
  at: string;
  place: string;
  /** With paper slips, or on screen (step 20); slips when left out. */
  method?: DrawMethod;
};

function firstNameOf(name: string): string {
  const trimmed = name.trim();
  return trimmed ? trimmed.split(/\s+/)[0]! : "there";
}

const together = (names: string[]) => (names.length <= 2 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

export function buildDrawNotice(input: DrawNoticeInput): { subject: string; text: string } {
  const first = firstNameOf(input.parentName);
  const names = input.children.map((c) => c.name);
  const who = together(names);
  const twins = names.length > 1;
  const when = drawWhen(input.at);
  const subject = `Draw of lots on ${drawDay(input.at)}: ${who}, ${input.className}, ${input.school}`;
  const why =
    input.kind === "lottery"
      ? `More children applied for ${input.seats} in ${input.className} for ${input.sessionName} than there are seats, and the school fills them by lottery.`
      : `${twins ? "They are" : `${names[0]} is`} among the children tied on ${input.points} points for ${input.seats} in ${input.className} for ${input.sessionName}, and the order of children on equal points is decided by a draw.`;
  const onScreen = input.method === "on_screen";
  const slip = twins ? (onScreen ? " As twins, they are drawn together." : " As twins, they are on one slip.") : "";
  const how = onScreen
    ? "The draw is held on a screen in front of the parents and filmed, and you are welcome to attend. The parents there make a number, for example by picking numbered tokens, and Rahat puts the children in order from it. Afterwards anyone can check the order from that number on the school's admissions page."
    : "The draw is held in front of the parents and filmed, and you are welcome to attend. The school will show the slips before they go into the box.";
  const references = input.children.map((c) => c.reference).join(" and ");
  const text = `Hello ${first},

${input.school} holds a draw of lots on ${when}, at ${input.place}. ${who} ${twins ? "are" : "is"} in it.${slip}

${why}

${how}

Your reference ${input.children.length > 1 ? "numbers are" : "number is"} ${references}.

Rahat, for ${input.school}`;
  return { subject, text };
}

export async function sendDrawNotice(input: DrawNoticeInput): Promise<SendEmailResult> {
  const { subject, text } = buildDrawNotice(input);
  return sendEmail({ to: input.to, subject, text });
}
