import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The fortnightly review as a Message Batch (review-batch.ts), with
 * Anthropic's client mocked so no paid call runs: what is sent, how a batch
 * still running is read and stopped, and the review coming back either read
 * or named to be asked again as a direct call. Never an exception.
 */

const { batches, clients, MockAPIError } = vi.hoisted(() => {
  class MockAPIError extends Error {}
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

describe("sending the fortnight's review", () => {
  it("sends every school's pieces as one request under its custom_id", async () => {
    batches.create.mockResolvedValue({ id: "msgbatch_1", processing_status: "in_progress" });
    expect(await startReview("review-2026-12-12", REVIEW)).toEqual({ ok: true, batchId: "msgbatch_1" });
    const { requests } = batches.create.mock.calls[0]![0];
    expect(requests).toEqual([{ custom_id: "review-2026-12-12", params: reviewParams(REVIEW) }]);
    expect(requests[0].params.model).toBe(FEEDBACK_REVIEW_MODEL);
    // Never sent again by the client itself: a create whose reply was lost may already have made the batch.
    expect(clients.at(-1)).toEqual({ maxRetries: 0 });
  });

  it("sends nothing without a key, under an id the API would refuse, with no pieces, or for a fortnight too long", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    expect(await startReview("review-1", REVIEW)).toEqual({ ok: false, reason: "no_key" });
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    expect(await startReview("review 1!", REVIEW)).toEqual({ ok: false, reason: "bad_id" });
    expect(await startReview("review-1", { ...REVIEW, pieces: [] })).toEqual({ ok: false, reason: "nothing_new" });
    const huge = { ...REVIEW, pieces: [{ ...REVIEW.pieces[0]!, words: "x".repeat(MAX_CASE_TOKENS * 4) }] };
    expect(await startReview("review-1", huge)).toEqual({ ok: false, reason: "too_big" });
    expect(batches.create).not.toHaveBeenCalled();
  });

  it("never throws when the batch cannot be sent", async () => {
    batches.create.mockRejectedValue(new MockAPIError("overloaded"));
    expect(await startReview("review-1", REVIEW)).toEqual({ ok: false, reason: "failed" });
  });
});

describe("reading the review's batch", () => {
  it("says a running batch is running, and asks it to stop once the clock has waited long enough", async () => {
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

  it("reads the review from its own result once the batch has ended, past any other", async () => {
    batches.retrieve.mockResolvedValue({ processing_status: "ended" });
    batches.results.mockReturnValue(
      lines({ custom_id: "review-0", result: { type: "errored", error: { type: "error", error: { type: "overloaded_error" } } } }, { custom_id: "review-1", result: { type: "succeeded", message: message() } }),
    );
    const result = await collectReview("msgbatch_1", "review-1", REVIEW, true);
    expect(batches.cancel).not.toHaveBeenCalled();
    expect(result).toMatchObject({ state: "ended", read: { ok: true, batch: true, model: "claude-opus-5-5", usage: { inputTokens: 9000, outputTokens: 2000 } } });
    expect("read" in result && result.read.ok && result.read.thought.groups[0]!.pieceIds).toEqual(["f-1"]);
  });

  it("names the review to be asked again when it errored, was canceled, expired or has no result", async () => {
    batches.retrieve.mockResolvedValue({ processing_status: "ended" });
    for (const type of ["errored", "canceled", "expired"] as const) {
      batches.results.mockReturnValue(lines({ custom_id: "review-1", result: { type } }));
      expect(await collectReview("msgbatch_1", "review-1", REVIEW, false)).toEqual({ state: "ended", again: type });
    }
    batches.results.mockReturnValue(lines({ custom_id: "review-0", result: { type: "succeeded", message: message() } }));
    expect(await collectReview("msgbatch_1", "review-1", REVIEW, false)).toEqual({ state: "ended", again: "missing" });
  });

  it("returns a refused or cut-off review as read, with its reason, rather than paying for it twice", async () => {
    batches.retrieve.mockResolvedValue({ processing_status: "ended" });
    batches.results.mockReturnValue(lines({ custom_id: "review-1", result: { type: "succeeded", message: message("{", "max_tokens") } }));
    expect(await collectReview("msgbatch_1", "review-1", REVIEW, false)).toEqual({
      state: "ended",
      read: { ok: false, reason: "too_long", model: "claude-opus-5-5", usage: { inputTokens: 9000, outputTokens: 2000 }, batch: true },
    });
  });

  it("never throws, and calls nothing without a key", async () => {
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
