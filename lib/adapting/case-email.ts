/**
 * What the next email of questions to one chosen person holds
 * (docs/adapting-plan.md, section 5.4; capability 6, A9): the questions the
 * Rahat team approved for that person to be asked by email, a few at most,
 * oldest first; whether it is the person's first email, which opens with
 * Rahat's introduction and names who at the school asked Rahat to learn; and
 * the reply address that tells the reply reader which email a reply answers.
 *
 * The database keeps every one of these rules too (migration
 * 20261128010000): this only lets the screen say what will go before the
 * team presses Send, and keeps the action from writing down an email the
 * database would refuse.
 *
 * Pure: no Supabase, no sending.
 */

import { QUESTIONS_PER_PERSON } from "./night";

/** The owner's name, for anyone who would rather talk to a person (the email's own words, N9). */
export const RAHAT_OWNER_NAME = "Harsh";

type PersonRow = { id: string; email: string | null; stopped_at: string | null; removed_at: string | null };
type QuestionRow = {
  id: string;
  person_id: string;
  body: string;
  via: string;
  approved_at: string | null;
  sent_at: string | null;
  withdrawn_at: string | null;
  answered_by_source_id: string | null;
  added_at: string;
};
type EmailRow = { id: string; person_id: string; first: boolean; asked_by: string | null; sent_at: string | null; failed_at: string | null; added_at: string };
type LinkRow = { email_id: string; question_id: string };

export type NextEmail =
  | {
      ok: true;
      /** The questions it carries, in the order they are asked. */
      questions: { id: string; body: string }[];
      first: boolean;
      /** Who asked Rahat to learn, as the last email of the case named them: the team's words, offered again. */
      askedBy: string;
    }
  | { ok: false; reason: "gone" | "stopped" | "no_address" | "nothing" };

/** The next email of questions to one person, from the case's rows as the team's functions return them. */
export function nextEmail(input: { personId: string; people: PersonRow[]; questions: QuestionRow[]; emails: EmailRow[]; links: LinkRow[] }): NextEmail {
  const person = input.people.find((p) => p.id === input.personId);
  if (!person || person.removed_at !== null) return { ok: false, reason: "gone" };
  if (person.stopped_at !== null) return { ok: false, reason: "stopped" };
  // The shape an email of questions takes (case_emails_to_check): a dot after the @ too.
  if (!person.email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(person.email)) return { ok: false, reason: "no_address" };

  // An email neither sent nor failed still holds its questions: each waits in one email at a time.
  const open = new Set(input.emails.filter((e) => e.sent_at === null && e.failed_at === null).map((e) => e.id));
  const waiting = new Set(input.links.filter((l) => open.has(l.email_id)).map((l) => l.question_id));
  const questions = input.questions
    .filter(
      (q) =>
        q.person_id === person.id && q.via === "email" && q.approved_at !== null && q.sent_at === null &&
        q.withdrawn_at === null && q.answered_by_source_id === null && !waiting.has(q.id),
    )
    .sort((a, b) => (a.added_at < b.added_at ? -1 : a.added_at > b.added_at ? 1 : 0))
    .slice(0, QUESTIONS_PER_PERSON)
    .map((q) => ({ id: q.id, body: q.body }));
  if (questions.length === 0) return { ok: false, reason: "nothing" };

  // A first email that failed never reached the person.
  const first = !input.emails.some((e) => e.person_id === person.id && e.first && e.failed_at === null);
  const named = [...input.emails].filter((e) => e.asked_by !== null).sort((a, b) => (a.added_at < b.added_at ? 1 : -1))[0];
  return { ok: true, questions, first, askedBy: named?.asked_by ?? "" };
}

/**
 * The receiving domain for replies, from RAHAT_REPLY_DOMAIN (a subdomain kept
 * for receiving, whose MX record points at Resend), or null when it is not
 * set or is not a plain host name: then nothing is sent, because a reply
 * would have nowhere to come back to.
 */
export function replyDomain(env: Record<string, string | undefined>): string | null {
  const raw = (env.RAHAT_REPLY_DOMAIN ?? "").trim().toLowerCase();
  if (raw.length > 253 || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(raw)) return null;
  return raw;
}

/** The address a reply to one email comes back to: its token alone names the email. */
export function replyAddress(token: string, domain: string): string {
  return `reply+${token}@${domain}`;
}

/** Who asked Rahat to learn, as the team typed it: one line, 1 to 300 characters, or null. */
export function cleanAskedBy(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const line = value.replace(/\s+/g, " ").trim();
  return line.length >= 1 && line.length <= 300 ? line : null;
}

/** The provider's id for a sent email, kept only in the shape the database takes. */
export function providerId(id: string | null): string | null {
  return id !== null && /^[A-Za-z0-9_.:-]{1,200}$/.test(id) ? id : null;
}
