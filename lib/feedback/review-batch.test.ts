import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The fortnightly review as a Message Batch (review-batch.ts), with
 * Anthropic's client mocked so no paid call runs: what is sent, how a batch
 * still running is read and stopped, and the review coming back either read
 * or named to be sent again. Never an exception.
 */

const { batches, clients, MockAPIError } = vi.hoisted(() => {
  class MockAPIError extends Error {
    constructor(
      message: string,
      readonly status?: number,
    ) {
      super(message);
    }
  }
  return { batches: { create: vi.fn(), retrieve: vi.fn(), cancel: vi.fn(), results: vi.fn() }, clients: [] as unknown[], MockAPIError };
});
vi.mock("@anthropic-ai/sdk", () => {
  class Anthropic {
    static APIError = MockAPIError;
    messages = { batches };
    constructor(options: unknown) {
      clients.push(options);
    }
  }
  return { default: Anthropic, AnthropicError: MockAPIError };
});

import { MAX_CASE_TOKENS } from "@/lib/adapting/night";
import { FEEDBACK_REVIEW_MODEL } from "@/lib/ai-models";
import { takeClaudeRefusals } from "@/lib/claude-credit";
import { collectReview, startReview } from "./review-batch";
import { reviewParams, type FeedbackReview, type ReviewAnswer } from "./review";

const REVIEW: FeedbackReview = {
  reviewOf: "2026-12-12",
  schools: [{ id: "sch-green", name: "Green Valley School" }],
  pieces: [{ id: "f-1", schoolId: "sch-green", side: "staff", role: "Class teacher", words: "Attendance every period, please.", sentAt: "2026-12-01T04:00:00Z", writerName: "Mrs Sharma" }],
  openGroups: [],
  modules: [],
};

const answer: ReviewAnswer = {
  joined: [],
  groups: [{ title: "Attendance in every period", ask: "A teacher wants attendance in each lesson.", pieces: ["R1"], look: "new", place: "", need: "Attendance by period.", why: "Rahat takes it once a day.", unsure: false, unsure_why: "" }],
  brief: { patterns: [], urgent: [] },
};
const message = (said: string = JSON.stringify(answer), stop = "end_turn") => ({
  model: "claude-opus-5-5",
  stop_reason: stop,
  content: [{ type: "text", text: said }],
  usage: { input_tokens: 9000, output_tokens: 2000 },
});
/** The batch's results as the SDK streams them. */
const lines = (...items: unknown[]) =>
  Promise.resolve(
    (async function* () {
      yield* items;
    })(),
  );

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
});
afterEach(() => vi.unstubAllEnvs());

describe("sending a fortnight's feedback to the model", () => {
  it("every school's feedback goes in one batch at half the usual price, and the batch is never sent a second time by itself when its reply is lost", async () => {
    batches.create.mockResolvedValue({ id: "msgbatch_1", processing_status: "in_progress" });
    expect(await startReview("review-2026-12-12", REVIEW)).toEqual({ ok: true, batchId: "msgbatch_1" });
    const { requests } = batches.create.mock.calls[0]![0];
    expect(requests).toEqual([{ custom_id: "review-2026-12-12", params: reviewParams(REVIEW) }]);
    expect(requests[0].params.model).toBe(FEEDBACK_REVIEW_MODEL);
    // Never sent again by the client itself: a create whose reply was lost may already have made the batch.
    expect(clients.at(-1)).toMatchObject({ maxRetries: 0 });
  });

  it("nothing is sent or paid for in a fortnight with no feedback, one too long to read, without a model key, or under a name the model's service would refuse", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    expect(await startReview("review-1", REVIEW)).toEqual({ ok: false, reason: "no_key" });
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    expect(await startReview("review 1!", REVIEW)).toEqual({ ok: false, reason: "bad_id" });
    expect(await startReview("review-1", { ...REVIEW, pieces: [] })).toEqual({ ok: false, reason: "nothing_new" });
    const huge = { ...REVIEW, pieces: [{ ...REVIEW.pieces[0]!, words: "x".repeat(MAX_CASE_TOKENS * 4) }] };
    expect(await startReview("review-1", huge)).toEqual({ ok: false, reason: "too_big" });
    expect(batches.create).not.toHaveBeenCalled();
  });

  it("when the batch cannot be sent, the clock is told it failed instead of Rahat stopping with an error", async () => {
    batches.create.mockRejectedValue(new MockAPIError("overloaded"));
    expect(await startReview("review-1", REVIEW)).toEqual({ ok: false, reason: "failed" });
  });

  it("when Claude answered that it could not take the batch (no credit, a bad key, too many calls, overloaded), the review waits; a lost reply or a refused request does not", async () => {
    for (const [status, words] of [[400, "Your credit balance is too low to access the Anthropic API."], [401, "invalid x-api-key"], [429, "slow down"], [529, "Overloaded"]] as const) {
      batches.create.mockRejectedValue(new MockAPIError(words, status));
      expect(await startReview("review-1", REVIEW)).toEqual({ ok: false, reason: "waiting" });
    }
    // The batch may have been made: sending again could be paid for twice, so it counts.
    for (const status of [500, 504]) {
      batches.create.mockRejectedValue(new MockAPIError("Internal server error", status));
      expect(await startReview("review-1", REVIEW)).toEqual({ ok: false, reason: "failed" });
    }
    batches.create.mockRejectedValue(new MockAPIError("Connection error."));
    expect(await startReview("review-1", REVIEW)).toEqual({ ok: false, reason: "failed" });
    batches.create.mockRejectedValue(new MockAPIError("requests.0.params: invalid", 400));
    expect(await startReview("review-1", REVIEW)).toEqual({ ok: false, reason: "failed" });
  });
});

describe("no credit left at Anthropic", () => {
  it("counts a call Claude refused for want of credit, so the clock emails the Rahat team, on sending the batch and on reading it (#1812)", async () => {
    const noCredit = Object.assign(new MockAPIError("Your credit balance is too low to access the Anthropic API."), { status: 400 });
    takeClaudeRefusals();
    batches.create.mockRejectedValue(noCredit);
    await startReview("review-1", REVIEW);
    expect(takeClaudeRefusals()).toEqual({ credit: 1, setup: 0 });
    batches.retrieve.mockRejectedValue(noCredit);
    await collectReview("msgbatch_1", "review-1", REVIEW, false);
    expect(takeClaudeRefusals()).toEqual({ credit: 1, setup: 0 });
  });

  it("a review Anthropic no longer knows, say because the key now belongs to a new account, is not reported to the Rahat team as a refused key, while a refused key still is (#1812)", async () => {
    const unknown = Object.assign(new MockAPIError("not_found_error"), { status: 404 });
    takeClaudeRefusals();
    batches.retrieve.mockRejectedValue(unknown);
    expect(await collectReview("msgbatch_1", "review-1", REVIEW, false)).toEqual({ state: "failed", reason: "failed" });
    expect(takeClaudeRefusals()).toEqual({ credit: 0, setup: 0 });
    // The key itself refused on the same look still counts.
    batches.retrieve.mockRejectedValue(Object.assign(new MockAPIError("invalid x-api-key"), { status: 401 }));
    await collectReview("msgbatch_1", "review-1", REVIEW, false);
    expect(takeClaudeRefusals()).toEqual({ credit: 0, setup: 1 });
    // Sending names the model, so not found there is a model the key may not use.
    batches.create.mockRejectedValue(unknown);
    await startReview("review-1", REVIEW);
    expect(takeClaudeRefusals()).toEqual({ credit: 0, setup: 1 });
  });
});

describe("reading the model's answer from the batch", () => {
  it("a batch still being read is left running, and is asked to stop once the clock has waited long enough", async () => {
    batches.retrieve.mockResolvedValue({ processing_status: "in_progress" });
    expect(await collectReview("msgbatch_1", "review-1", REVIEW, false)).toEqual({ state: "running" });
    expect(batches.cancel).not.toHaveBeenCalled();

    batches.cancel.mockResolvedValue({ processing_status: "canceling" });
    expect(await collectReview("msgbatch_1", "review-1", REVIEW, true)).toEqual({ state: "canceling" });
    expect(batches.cancel).toHaveBeenCalledWith("msgbatch_1");

    batches.retrieve.mockResolvedValue({ processing_status: "canceling" });
    expect(await collectReview("msgbatch_1", "review-1", REVIEW, true)).toEqual({ state: "canceling" });
    expect(batches.cancel).toHaveBeenCalledTimes(1);
    expect(batches.results).not.toHaveBeenCalled();
  });

  it("once the batch has ended, the review is read from its own answer, never another's", async () => {
    batches.retrieve.mockResolvedValue({ processing_status: "ended" });
    batches.results.mockReturnValue(
      lines({ custom_id: "review-0", result: { type: "errored", error: { type: "error", error: { type: "overloaded_error" } } } }, { custom_id: "review-1", result: { type: "succeeded", message: message() } }),
    );
    const result = await collectReview("msgbatch_1", "review-1", REVIEW, true);
    expect(batches.cancel).not.toHaveBeenCalled();
    expect(result).toMatchObject({ state: "ended", read: { ok: true, batch: true, model: "claude-opus-5-5", usage: { inputTokens: 9000, outputTokens: 2000 } } });
    expect("read" in result && result.read.ok && result.read.thought.groups[0]!.pieceIds).toEqual(["f-1"]);
  });

  it("a review that came back with an error, was stopped, ran out of time or has no answer is named to be sent again", async () => {
    batches.retrieve.mockResolvedValue({ processing_status: "ended" });
    for (const type of ["errored", "canceled", "expired"] as const) {
      batches.results.mockReturnValue(lines({ custom_id: "review-1", result: { type } }));
      expect(await collectReview("msgbatch_1", "review-1", REVIEW, false)).toEqual({ state: "ended", again: type });
    }
    batches.results.mockReturnValue(lines({ custom_id: "review-0", result: { type: "succeeded", message: message() } }));
    expect(await collectReview("msgbatch_1", "review-1", REVIEW, false)).toEqual({ state: "ended", again: "missing" });
  });

  it("a review the model refused or cut short is kept with its reason rather than paid for twice", async () => {
    batches.retrieve.mockResolvedValue({ processing_status: "ended" });
    batches.results.mockReturnValue(lines({ custom_id: "review-1", result: { type: "succeeded", message: message("{", "max_tokens") } }));
    expect(await collectReview("msgbatch_1", "review-1", REVIEW, false)).toEqual({
      state: "ended",
      read: { ok: false, reason: "too_long", model: "claude-opus-5-5", usage: { inputTokens: 9000, outputTokens: 2000 }, batch: true },
    });
  });

  it("when the batch cannot be read, the clock is told so instead of Rahat stopping with an error, and nothing is called without a model key", async () => {
    batches.retrieve.mockRejectedValue(new MockAPIError("not found"));
    expect(await collectReview("msgbatch_1", "review-1", REVIEW, false)).toEqual({ state: "failed", reason: "failed" });
    batches.retrieve.mockResolvedValue({ processing_status: "ended" });
    batches.results.mockRejectedValue(new Error("socket"));
    expect(await collectReview("msgbatch_1", "review-1", REVIEW, false)).toEqual({ state: "failed", reason: "failed" });
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.clearAllMocks();
    expect(await collectReview("msgbatch_1", "review-1", REVIEW, false)).toEqual({ state: "failed", reason: "no_key" });
    expect(batches.retrieve).not.toHaveBeenCalled();
  });
});
