/**
 * The words of the morning's questions as the Rahat team works on them
 * (docs/adapting-plan.md, section 5.4; capability 6, A9): approving a
 * question, changing its words, withdrawing it, and sending a person the
 * approved ones by email. Kept apart from the screen so the actions and the
 * page say the same thing, and so it is tested without rendering.
 *
 * The case file is the Rahat team's alone (the owner's decisions 8 and 18):
 * none of these words is ever shown to anyone at a school.
 */

import { nextEmail, type NextEmail } from "@/lib/adapting/case-email";
import { dayInIndia } from "../team-view";
import { EMAIL_COPY } from "./emails-copy";

export { EMAIL_COPY };

type PersonRow = { id: string; full_name: string; email: string | null; stopped_at: string | null; removed_at: string | null };
type QuestionRow = Parameters<typeof nextEmail>[0]["questions"][number];
type EmailRow = Parameters<typeof nextEmail>[0]["emails"][number];
type LinkRow = Parameters<typeof nextEmail>[0]["links"][number];

/** One chosen person's email of questions, as the morning's screen shows it. */
export type PersonEmailView = {
  personId: string;
  title: string;
  /** What the next email would carry, or why none can go now. */
  next: NextEmail;
  /** The last email to this person: sent, or could not be sent. */
  last: string | null;
  /** Whether a question to them is still to ask by email; when none is, only how the last email went is said. */
  waiting: boolean;
};

/**
 * For each chosen person with a question to ask by email still waiting: what
 * the next email would carry, and how the last one went.
 */
export function emailsView(input: { people: PersonRow[]; questions: QuestionRow[]; emails: EmailRow[]; links: LinkRow[] }): PersonEmailView[] {
  const asked = new Set(
    input.questions
      .filter((q) => q.via === "email" && q.sent_at === null && q.withdrawn_at === null && q.answered_by_source_id === null)
      .map((q) => q.person_id),
  );
  // Someone already written to stays on the list with how their last email went, so a member who
  // has just pressed Send sees that it went, even once nothing is left to ask them.
  const written = new Set(input.emails.map((e) => e.person_id));
  return input.people
    .filter((p) => p.removed_at === null && (asked.has(p.id) || written.has(p.id)))
    .map((p) => {
      const last = [...input.emails].filter((e) => e.person_id === p.id).sort((a, b) => (a.added_at < b.added_at ? 1 : -1))[0];
      return {
        personId: p.id,
        waiting: asked.has(p.id),
        title: EMAIL_COPY.sendTitle(p.full_name),
        next: nextEmail({ personId: p.id, people: input.people, questions: input.questions, emails: input.emails, links: input.links }),
        last: !last
          ? null
          : last.sent_at
            ? EMAIL_COPY.sentOn(dayInIndia(last.sent_at))
            : last.failed_at
              ? EMAIL_COPY.failedOn(dayInIndia(last.failed_at))
              : null,
      };
    });
}
