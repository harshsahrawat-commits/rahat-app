/**
 * The fortnightly review of Feedback and ideas as a Message Batch
 * (docs/adapting-plan.md, section 5.8, F2): sent at half the usual price, as
 * the nightly run's nights are (lib/adapting/night-batch.ts), because nobody
 * waits for it. Every school's pieces go in one request, so alike pieces from
 * different schools can be grouped together. Anthropic's batch page (read
 * through the claude-api skill on 28 November 2026): most batches finish
 * within an hour, one can take up to 24 hours, results are matched by each
 * request's custom_id, and a batch request cannot set streaming or a backup
 * model, which Rahat does not use anyway.
 *
 * Part of F2 with no database and no clock, like review.ts: F2's clock
 * (clock.ts) sends the batch, keeps its id and the FeedbackReview with the
 * review's record, and calls collectReview until it says the batch has
 * ended. A review that comes back to be asked again is sent again as a new
 * batch, a few times at most: the hourly clock has three minutes, too short
 * to wait for a fortnight's answer as a direct call, and a fortnightly
 * reading an hour later than planned harms nobody.
 *
 * Never throws. For the server only (it reads ANTHROPIC_API_KEY).
 */

import Anthropic, { AnthropicError } from "@anthropic-ai/sdk";
import { FEEDBACK_REVIEW_EFFORT, FEEDBACK_REVIEW_MODEL } from "@/lib/ai-models";
import { claudeFetch, noteClaudeFailure } from "@/lib/claude-credit";
import { readReviewMessage, reviewParams, reviewRefusal, type FeedbackReview, type ReviewResult } from "./review";

/** A custom_id as the Batches API takes it. */
const CUSTOM_ID = /^[A-Za-z0-9_-]{1,64}$/;

export type StartReviewResult =
  | { ok: true; batchId: string }
  | { ok: false; reason: "no_key" | "bad_id" | "nothing_new" | "too_big" | "failed" }
  /** Claude answered that it did not take it: no credit, a bad key, too many calls, or overloaded. */
  | { ok: false; reason: "waiting" };

/**
 * Sends one fortnight's review as a batch of one request, under the custom_id
 * the clock chooses (the review's record's id). A review with no pieces, or
 * one too long to read, is not sent: the cheap checks before paying.
 */
export async function startReview(
  customId: string,
  review: FeedbackReview,
  model: string = FEEDBACK_REVIEW_MODEL,
  effort: "low" | "medium" | "high" = FEEDBACK_REVIEW_EFFORT,
): Promise<StartReviewResult> {
  if (!process.env.ANTHROPIC_API_KEY) return { ok: false, reason: "no_key" };
  if (!CUSTOM_ID.test(customId)) return { ok: false, reason: "bad_id" };
  const params = reviewParams(review, model, effort);
  const refusal = reviewRefusal(review, params);
  if (refusal !== null) return { ok: false, reason: refusal };
  try {
    // No retries: a create whose reply was lost may already have made the batch, and a second would bill the fortnight twice.
    // The clock sends again on its next turn instead.
    const client = new Anthropic({ maxRetries: 0, fetch: claudeFetch });
    const created = await client.messages.batches.create({ requests: [{ custom_id: customId, params }] });
    return { ok: true, batchId: created.id };
  } catch (e) {
    const trouble = noteClaudeFailure(e);
    logFailure("sending the batch failed", e);
    // After any other error of the service, or no answer, the batch may have been made, so that send counts.
    const overloaded = e instanceof Anthropic.APIError && e.status === 529;
    if (trouble !== null && (trouble !== "down" || overloaded)) return { ok: false, reason: "waiting" };
    return { ok: false, reason: "failed" };
  }
}

export type CollectReviewResult =
  /** Still running: look again later. */
  | { state: "running" }
  /** Asked to stop: once it has, the review comes back to be asked again, so look again shortly. */
  | { state: "canceling" }
  /**
   * Ended and read, from its message with review.ts's checks. A read that
   * failed because the answer was not in the asked shape (reason "failed") is
   * sent again, since a second reading may well succeed; a refused or cut-off
   * one is not.
   */
  | { state: "ended"; read: ReviewResult & { batch: true } }
  /** Ended without an answer to read: send it again. */
  | { state: "ended"; again: "errored" | "canceled" | "expired" | "missing" }
  | { state: "failed"; reason: "no_key" | "failed" };

/**
 * Looks at a review's batch. While it runs, it says so; with stopIfRunning
 * (the clock passes it once it has waited long enough) it asks the batch to
 * stop. Once it has ended, the review is read from its message, or named to
 * be asked again: an error, a cancel, an expiry, or no result under its
 * custom_id. A message that is read but refused or cut short is returned as
 * read, with its reason, since asking again would most likely end the same
 * way; the Rahat team sees it. One whose answer is not in the asked shape is
 * returned as read with reason "failed", for the clock to ask again.
 */
export async function collectReview(batchId: string, customId: string, review: FeedbackReview, stopIfRunning: boolean): Promise<CollectReviewResult> {
  if (!process.env.ANTHROPIC_API_KEY) return { state: "failed", reason: "no_key" };
  try {
    const client = new Anthropic({ maxRetries: 2, fetch: claudeFetch });
    const batch = await client.messages.batches.retrieve(batchId);
    if (batch.processing_status === "canceling") return { state: "canceling" };
    if (batch.processing_status !== "ended") {
      if (!stopIfRunning) return { state: "running" };
      await client.messages.batches.cancel(batchId);
      return { state: "canceling" };
    }
    for await (const line of await client.messages.batches.results(batchId)) {
      if (line.custom_id !== customId) continue;
      const result = line.result;
      if (result.type === "succeeded") return { state: "ended", read: { ...readReviewMessage(result.message, review), batch: true } };
      return { state: "ended", again: result.type };
    }
    return { state: "ended", again: "missing" };
  } catch (e) {
    // Not found here is this batch's number, which a key from a new account cannot see, and says nothing
    // against the key: the clock looks again for a while and then gives the batch up.
    if (!(e instanceof Anthropic.APIError && e.status === 404)) noteClaudeFailure(e);
    logFailure("reading the batch failed", e);
    return { state: "failed", reason: "failed" };
  }
}

function logFailure(what: string, e: unknown) {
  if (e instanceof Anthropic.APIError || e instanceof AnthropicError) console.error(`[feedback-review-batch] ${what}:`, e.message);
  else console.error(`[feedback-review-batch] ${what}:`, e);
}
