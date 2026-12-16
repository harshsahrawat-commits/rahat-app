import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The nightly run as one Message Batch (night-batch.ts), with Anthropic's
 * client mocked so no paid call runs: which nights are sent, how the morning
 * reads a batch that is still running, stopping it once the last safe hour has
 * come, and each night sent coming back either read or named to be asked again
 * as a direct call. Never an exception.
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

import { NIGHTLY_RUN_MODEL } from "@/lib/ai-models";
import { collectNights, startNights } from "./night-batch";
import { MAX_CASE_TOKENS, nightParams, type NightAnswer, type NightCase } from "./night";

const night = (over: Partial<NightCase> = {}): NightCase => ({
  schoolName: "Green Valley School",
  nightOf: "2026-11-24",
  people: [{ id: "p1", name: "Mrs Kapoor", role: "Vice principal", stopped: false }],
  sources: [
    { id: "s1", kind: "owner_note", personId: "p1", receivedAt: "2026-11-24", title: "Visit", text: "Saturdays are off except the first.", repliesTo: [], isNew: true },
  ],
  findings: [],
  questions: [],
  contradictions: [],
  ...over,
});
const OLD = night({ sources: [{ ...night().sources[0]!, isNew: false }] });

const answer: NightAnswer = {
  new_findings: [],
  sorted: [],
  contradictions: [],
  answered: [],
  withdrawn: [],
  questions: [{ to: "P1", question: "Which Saturdays are open?", why: "The calendar.", about: [] }],
  brief: { learned: ["Saturdays are mostly off."], contradicted: [], still_open: [], cannot_do: [] },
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

describe("sending tonight's nights", () => {
  it("tonight's batch is never sent a second time by itself when the reply to sending it is lost, so every school's night is paid for once (#1100)", async () => {
    batches.create.mockResolvedValue({ id: "msgbatch_1", processing_status: "in_progress" });
    await startNights([{ customId: "case-a", night: night() }]);
    // A create whose reply was lost may already have made the batch; the clock sends again on its next turn instead.
    expect(clients.at(-1)).toEqual({ maxRetries: 0 });
  });

  it("sends each night with something new as one request, under its own custom_id", async () => {
    batches.create.mockResolvedValue({ id: "msgbatch_1", processing_status: "in_progress" });
    const result = await startNights([
      { customId: "case-a", night: night() },
      { customId: "case-b", night: night({ schoolName: "Hill View" }) },
    ]);
    expect(result).toEqual({ ok: true, batchId: "msgbatch_1", sent: ["case-a", "case-b"], skipped: [] });
    const { requests } = batches.create.mock.calls[0]![0];
    expect(requests).toHaveLength(2);
    expect(requests[0]).toEqual({ custom_id: "case-a", params: nightParams(night()) });
    expect(requests[0].params.model).toBe(NIGHTLY_RUN_MODEL);
  });

  it("leaves out a night with nothing new, an id the API would refuse or one already used, and a case too long", async () => {
    batches.create.mockResolvedValue({ id: "msgbatch_2" });
    const huge = night({ sources: [{ ...night().sources[0]!, text: "x".repeat(MAX_CASE_TOKENS * 4) }] });
    const result = await startNights([
      { customId: "case-a", night: night() },
      { customId: "case-a", night: night() },
      { customId: "case b!", night: night() },
      { customId: "case-c", night: OLD },
      { customId: "case-d", night: huge },
    ]);
    expect(result).toEqual({
      ok: true,
      batchId: "msgbatch_2",
      sent: ["case-a"],
      skipped: [
        { customId: "case-a", reason: "same_id" },
        { customId: "case b!", reason: "bad_id" },
        { customId: "case-c", reason: "nothing_new" },
        { customId: "case-d", reason: "too_big" },
      ],
    });
  });

  it("sends nothing when no night has anything new, or without a key", async () => {
    expect(await startNights([{ customId: "case-c", night: OLD }])).toEqual({
      ok: false,
      reason: "nothing_to_send",
      skipped: [{ customId: "case-c", reason: "nothing_new" }],
    });
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    expect(await startNights([{ customId: "case-a", night: night() }])).toEqual({ ok: false, reason: "no_key", skipped: [] });
    expect(batches.create).not.toHaveBeenCalled();
  });

  it("never throws when the batch cannot be sent", async () => {
    batches.create.mockRejectedValue(new MockAPIError("overloaded"));
    expect(await startNights([{ customId: "case-a", night: night() }])).toEqual({ ok: false, reason: "failed", skipped: [] });
  });
});

describe("reading the batch in the morning", () => {
  const nights = new Map([
    ["case-a", night()],
    ["case-b", night()],
    ["case-c", night()],
    ["case-d", night()],
  ]);

  it("says a running batch is running, and asks it to stop once the last safe hour has come", async () => {
    batches.retrieve.mockResolvedValue({ processing_status: "in_progress" });
    expect(await collectNights("msgbatch_1", nights, false)).toEqual({ state: "running" });
    expect(batches.cancel).not.toHaveBeenCalled();

    batches.cancel.mockResolvedValue({ processing_status: "canceling" });
    expect(await collectNights("msgbatch_1", nights, true)).toEqual({ state: "canceling" });
    expect(batches.cancel).toHaveBeenCalledWith("msgbatch_1");

    batches.retrieve.mockResolvedValue({ processing_status: "canceling" });
    expect(await collectNights("msgbatch_1", nights, true)).toEqual({ state: "canceling" });
    expect(batches.cancel).toHaveBeenCalledTimes(1);
    expect(batches.results).not.toHaveBeenCalled();
  });

  it("returns every night sent once the batch has ended: read, or named to be asked again", async () => {
    batches.retrieve.mockResolvedValue({ processing_status: "ended" });
    batches.results.mockReturnValue(
      lines(
        { custom_id: "case-b", result: { type: "errored", error: { type: "error", error: { type: "overloaded_error" } } } },
        { custom_id: "case-a", result: { type: "succeeded", message: message() } },
        { custom_id: "case-x", result: { type: "succeeded", message: message() } },
        { custom_id: "case-c", result: { type: "canceled" } },
        { custom_id: "case-a", result: { type: "expired" } },
      ),
    );
    const result = await collectNights("msgbatch_1", nights, true);
    expect(batches.cancel).not.toHaveBeenCalled();
    expect(result.state).toBe("ended");
    if (result.state !== "ended") return;
    expect(result.nights.map((n) => n.customId)).toEqual(["case-a", "case-b", "case-c", "case-d"]);
    const [a, b, c, d] = result.nights;
    expect(a).toMatchObject({ customId: "case-a", read: { ok: true, batch: true, model: "claude-opus-5-5", usage: { inputTokens: 9000, outputTokens: 2000 } } });
    expect("read" in a! && a.read.ok && a.read.thought.questions).toEqual([{ personId: "p1", text: "Which Saturdays are open?", why: "The calendar.", about: [], unsure: null }]);
    expect(b).toEqual({ customId: "case-b", again: "errored" });
    expect(c).toEqual({ customId: "case-c", again: "canceled" });
    expect(d).toEqual({ customId: "case-d", again: "missing" });
  });

  it("returns a refused or cut-off night as read, with its reason, rather than paying for it twice", async () => {
    batches.retrieve.mockResolvedValue({ processing_status: "ended" });
    batches.results.mockReturnValue(lines({ custom_id: "case-a", result: { type: "succeeded", message: message("{", "max_tokens") } }));
    const result = await collectNights("msgbatch_1", new Map([["case-a", night()]]), false);
    expect(result).toEqual({
      state: "ended",
      nights: [{ customId: "case-a", read: { ok: false, reason: "too_long", model: "claude-opus-5-5", usage: { inputTokens: 9000, outputTokens: 2000 }, batch: true } }],
    });
  });

  it("never throws, and calls nothing without a key", async () => {
    batches.retrieve.mockRejectedValue(new MockAPIError("not found"));
    expect(await collectNights("msgbatch_1", nights, false)).toEqual({ state: "failed", reason: "failed" });
    batches.retrieve.mockResolvedValue({ processing_status: "ended" });
    batches.results.mockRejectedValue(new Error("socket"));
    expect(await collectNights("msgbatch_1", nights, false)).toEqual({ state: "failed", reason: "failed" });
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.clearAllMocks();
    expect(await collectNights("msgbatch_1", nights, false)).toEqual({ state: "failed", reason: "no_key" });
    expect(batches.retrieve).not.toHaveBeenCalled();
  });
});
