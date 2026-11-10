/**
 * Standing answers (capability 3, R13; the owner, 17 October 2026, decision
 * 8; docs/communication-plan.md, "Standing answers"): a member of staff's
 * typed answer to a parent's question, kept for a while for the other
 * parents of the same Section or teaching group who ask the same, so Ritu
 * Sharma answers "chapters 4 to 7" once, not thirty times.
 *
 * This file holds the pure half: which reply is kept, for whom, until when,
 * and the words its author sees. lib/requests/standing-keep.ts writes the
 * row; lib/requests/standing-checks.ts holds the two checks before an
 * answer is given again; the reuse itself (the parent's Rahat looking first,
 * and "Not what you asked?") is a later part of R13.
 *
 * WHICH REPLY. Only an answer a person had to type: a family's question,
 * answered by the member of staff it reached as the child's Class teacher
 * or subject teacher, with words they wrote themselves (not a button, not
 * Rahat's draft they approved), as the first answer straight after the
 * parent's opening message. A follow-up later in a conversation answers
 * that conversation, not the question at its top, so it is never kept. A
 * question sent to one named person or to the office has no audience the
 * structure knows, so its answer is never kept either.
 *
 * FOR WHOM. The parents of the Section the question reached the Class
 * teacher through, or of the teaching group it reached the subject teacher
 * through (the request's recipient, `via`). Never across schools: the row
 * carries the school.
 *
 * UNTIL WHEN. The school's setting `standing_answer_hours`, 36 by default;
 * 0 keeps nothing.
 *
 * Pure: no Supabase, no React, nothing only a server has.
 */

import { sentInWords } from "@/lib/notices/compose";

/** Whom a kept answer may be given to again. */
export type StandingAudience = { audience: "section"; sectionId: string } | { audience: "group"; groupId: string };

/** The recipient a question reached, as request_recipients holds it. */
export type StandingRecipient = {
  kind: string;
  via: string;
  viaSectionId: string | null;
  viaGroupId: string | null;
};

/** One message of the conversation, in the order written. */
export type StandingMessage = {
  id: string;
  side: "asker" | "recipient" | "rahat";
  body: string;
  choice: string | null;
  drafted: boolean;
  sentAt: string;
};

/** What is kept: the parent's question and the typed answer, with when it was written. */
export type StandingWords = { question: string; answer: string; answeredAt: string };

/** The parents a question's answer may reach again, from whom it reached; null when the structure knows no such group. */
export function standingAudience(r: StandingRecipient): StandingAudience | null {
  if (r.kind !== "staff") return null;
  if (r.via === "class_teacher" && r.viaSectionId) return { audience: "section", sectionId: r.viaSectionId };
  if (r.via === "subject_teacher" && r.viaGroupId) return { audience: "group", groupId: r.viaGroupId };
  return null;
}

/**
 * The question and the answer to keep when `replyId` is a typed first answer
 * to a family's question; null otherwise. Rahat's own lines (it moved, it
 * expired) are passed over, so a question moved to the new Class teacher and
 * answered by her is still a question and its answer.
 */
export function standingWords(
  request: { askerKind: string; kind: string },
  messages: readonly StandingMessage[],
  replyId: string,
): StandingWords | null {
  if (request.askerKind !== "family" || request.kind !== "question") return null;
  const written = messages.filter((m) => m.side !== "rahat");
  if (written.length !== 2) return null;
  const [question, reply] = written;
  if (question.side !== "asker" || reply.side !== "recipient" || reply.id !== replyId) return null;
  if (reply.drafted || reply.choice !== null) return null;
  const q = question.body.trim();
  const a = reply.body.trim();
  if (!q || !a) return null;
  return { question: q, answer: a, answeredAt: reply.sentAt };
}

/** When a kept answer stops being given again; null when the school keeps none (0 hours). */
export function standingUntil(answeredAt: string, hours: number): string | null {
  if (!Number.isFinite(hours) || hours <= 0) return null;
  return new Date(new Date(answeredAt).getTime() + hours * 3_600_000).toISOString();
}

/** A kept answer, as its author reads it on the conversation. */
export type MyStandingAnswer = {
  messageId: string;
  untilAt: string;
  reuseCount: number;
  notWhatAskedCount: number;
};

/** The words of standing answers. */
export const STANDING_WORDS = {
  /** Who it is kept for, by the Section or teaching group's own label: "4-A", "Hindi 4-A". */
  parentsOf: (label: string) => `the parents of ${label}`,
  /** When the Section or group can no longer be read (closed, or its name gone). */
  otherParents: "other parents",
  /**
   * Under the author's own answer on the conversation, so they know their
   * words may reach other parents, and how often they did (the owner's "shows
   * Ritu in her own log that her answer was reused").
   */
  kept: (parents: string, until: string, now: number, untilAt: string) =>
    new Date(untilAt).getTime() > now
      ? `Rahat may give this answer, with your name, to ${parents} who ask the same, until ${until}.`
      : `Rahat gave this answer, with your name, to ${parents} who asked the same, until ${until}.`,
  reused: (n: number) => (n === 1 ? "Given again to 1 parent." : `Given again to ${n} parents.`),
  notWhatAsked: (n: number) => (n === 1 ? "1 said it wasn't what they asked, and asked you." : `${n} said it wasn't what they asked, and asked you.`),
} as const;

/** The line under the author's answer: what is kept, until when, and how often it was given again. */
export function keptLine(kept: MyStandingAnswer, parents: string, now: number): string {
  const lines = [STANDING_WORDS.kept(parents, sentInWords(kept.untilAt), now, kept.untilAt)];
  if (kept.reuseCount > 0) lines.push(STANDING_WORDS.reused(kept.reuseCount));
  if (kept.notWhatAskedCount > 0) lines.push(STANDING_WORDS.notWhatAsked(kept.notWhatAskedCount));
  return lines.join(" ");
}
