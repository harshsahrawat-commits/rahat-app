/**
 * The rules of sending feedback that a screen checks before it asks the
 * database (send_feedback(), migration 20261201180000), and the database's
 * refusals in words. Pure, so both sides' screens and the parent endpoint
 * share them and a test reads them without a database. The database checks
 * everything again; these only spare a round trip and put its answer into
 * words.
 */

import type { SentPicture } from "./picture";
import { FEEDBACK_MAX, FEEDBACK_WORDS } from "./words";

export type CheckedWords = { ok: true; words: string } | { ok: false; error: string };

/** The words as they will be kept (trimmed), or why they cannot be sent. */
export function checkFeedbackWords(input: unknown): CheckedWords {
  const words = typeof input === "string" ? input.trim() : "";
  if (words === "") return { ok: false, error: FEEDBACK_WORDS.errors.empty };
  if (words.length > FEEDBACK_MAX) return { ok: false, error: FEEDBACK_WORDS.errors.tooLong };
  return { ok: true, words };
}

/** A refusal from send_feedback() in the person's words, by its hint. Anything else is "try again". */
export function feedbackRefusal(hint: string | null | undefined): string {
  switch (hint) {
    case "feedback_empty":
      return FEEDBACK_WORDS.errors.empty;
    case "feedback_too_long":
      return FEEDBACK_WORDS.errors.tooLong;
    case "feedback_too_many":
      return FEEDBACK_WORDS.errors.tooMany;
    case "feedback_not_member":
      return FEEDBACK_WORDS.errors.notMember;
    default:
      return FEEDBACK_WORDS.errors.failed;
  }
}

/** One piece of feedback as the person reads it back: its words, the India day it was sent and, until its last day, the picture that went with it. */
export type SentFeedback = { id: string; words: string; sentOn: string; picture?: SentPicture };

/** The day a piece was sent, in India ("28 November 2026"). */
export function sentDay(sentAt: string): string {
  const moment = new Date(sentAt);
  if (Number.isNaN(moment.getTime())) return sentAt;
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }).format(moment);
}

/** The rows a person reads back, newest first, as the page shows them. */
export function sentFeedback(rows: readonly { id: string; words: string; sent_at: string; picture?: SentPicture }[]): SentFeedback[] {
  return [...rows]
    .sort((a, b) => (a.sent_at === b.sent_at ? a.id.localeCompare(b.id) : a.sent_at < b.sent_at ? 1 : -1))
    .map((r) => ({ id: r.id, words: r.words, sentOn: sentDay(r.sent_at), ...(r.picture ? { picture: r.picture } : {}) }));
}
