/**
 * Drafting the office's answers to families' questions about their
 * entry-level points before the question window closes (capability 3, R12;
 * the owner's answer 18 of 9 November 2026, docs/communication-plan.md):
 * when someone who admits children arrives, each family whose questions are
 * due (lib/admissions/prepared-answers.ts, two school days before the
 * window's last day) gets Rahat's draft of the answers, and nothing goes to
 * the family until they press Approve. POST /api/rahat/due calls this once
 * per visit, beside the person's due tasks and prepared replies.
 *
 * For each family, the oldest window first, up to MAX_FAMILIES a visit:
 *   - Skip it when every question due already has an answer card of the
 *     person's waiting, or when a run with its key was already started (an
 *     earlier visit, another tab, or another member of the office: the key
 *     is the family and its newest question due, not the person).
 *   - Otherwise run it through the socket under the person's own sign-in
 *     (./socket.ts, `ahead`), with only the tools that read and the answer
 *     card, so the run can look the points up and propose the answers, and
 *     nothing else.
 *
 * The reads and the run are handed in, so the tests run without a database
 * or a model.
 */

import { PREPARED_ANSWER_WORDS, preparedAnswerNote, type FamilyToPrepare } from "@/lib/admissions/prepared-answers";
import { keyFrom } from "./due";

/** The request key of a family's prepared answers: one per family and newest question due, whoever arrives. */
export function preparedAnswersKey(applicationId: string, newestQuestionId: string): string {
  return keyFrom(`rahat-prepared-answers:${applicationId}:${newestQuestionId}`);
}

/** The most families one visit prepares; any more wait for the next visit. */
export const MAX_FAMILIES = 3;

export type PrepareAnswersDeps = {
  /** The families whose answers are due, the oldest window first (familiesToPrepare); none for someone who doesn't admit children. */
  waiting(): Promise<FamilyToPrepare[]>;
  /** Which of these questions already have an answer card of the person's waiting. */
  answerCards(questionIds: readonly string[]): Promise<Set<string>>;
  /** Which of these keys already started a run the person can see. */
  started(keys: readonly string[]): Promise<Set<string>>;
  /** Runs the preparation; answers the run's id, or null when none started (the key had started one). */
  run(job: { family: FamilyToPrepare; requestKey: string; words: string; title: string; note: string }): Promise<string | null>;
};

/** What one visit did: how many families' answers Rahat started preparing. */
export type PrepareAnswersOutcome = { prepared: number };

export async function prepareAnswers(deps: PrepareAnswersDeps): Promise<PrepareAnswersOutcome> {
  const waiting = await deps.waiting();
  if (waiting.length === 0) return { prepared: 0 };
  const keyed = waiting.map((f) => ({ f, key: preparedAnswersKey(f.applicationId, f.newestQuestionId) }));
  const [cards, started] = await Promise.all([deps.answerCards(waiting.flatMap((f) => f.questionIds)), deps.started(keyed.map((k) => k.key))]);
  const todo = keyed.filter(({ f, key }) => !started.has(key) && f.questionIds.some((id) => !cards.has(id))).slice(0, MAX_FAMILIES);
  let prepared = 0;
  for (const { f, key } of todo) {
    const runId = await deps.run({
      family: f,
      requestKey: key,
      words: PREPARED_ANSWER_WORDS.question(f.child, f.reference),
      title: PREPARED_ANSWER_WORDS.chatTitle(f.child, f.reference),
      note: preparedAnswerNote(f),
    });
    if (runId !== null) prepared += 1;
  }
  return { prepared };
}
