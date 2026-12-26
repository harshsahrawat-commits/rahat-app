import { format } from "node:util";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The fortnightly review on Rahat's clock (clock.ts), with the batch calls
 * (review-batch.ts) and the database faked, so nothing is paid for: when a
 * review is kept and sent, how a batch in flight is read and saved, when it
 * is sent again and when it fails for good, the fortnight trimmed to fit one
 * call, every text clipped to the table's limits, and never a word anyone
 * sent in the log.
 */

vi.mock("./review-batch", () => ({ startReview: vi.fn(), collectReview: vi.fn() }));

import { MAX_CASE_TOKENS } from "@/lib/adapting/night";
import { feedbackOutcome, fitted, forSaving, fortnightReview, GIVE_UP_LOOKING_AFTER_MS, MAX_SENDS, runFeedbackClock, STOP_BATCH_AFTER_MS } from "./clock";
import { collectReview, startReview } from "./review-batch";
import type { FeedbackReview, ReviewThought } from "./review";

const NOW = Date.parse("2026-12-14T19:00:00Z");
const ID = "00000000-0000-4000-8000-0000000000a1";
const WORDS = "Attendance every period, please, for Aarav.";

const FORTNIGHT = {
  review_on: "2026-12-15",
  pieces: [
    { id: "f-1", school_id: "sch-1", side: "staff", role: "Class teacher", words: WORDS, sent_at: "2026-12-01T04:00:00Z", writer_name: "Mrs Sharma" },
    { id: "f-2", school_id: "sch-2", side: "parent", role: "Parent", words: "Period attendance.", sent_at: "2026-12-02T04:00:00Z", writer_name: null },
  ],
  schools: [
    { id: "sch-1", name: "Green Valley School" },
    { id: "sch-2", name: "Hill View School" },
  ],
  open_groups: [{ id: "g-1", title: "Bus timings", ask: "Parents want the bus's time.", look: "weird" }],
  modules: [{ key: "period_attendance", name: "Attendance by period", what: "Attendance in each lesson." }],
};
const REVIEW = fortnightReview(FORTNIGHT)!;

const thought = (over: Partial<ReviewThought> = {}): ReviewThought => ({
  joined: [],
  groups: [
    {
      title: "Attendance in every period",
      ask: "Teachers and parents want attendance in each lesson.",
      pieceIds: ["f-1", "f-2"],
      look: "module",
      place: "period_attendance",
      need: null,
      why: "The library's module does it.",
      unsure: null,
      counts: { pieces: 2, schools: 2, staff: 1, parents: 1, roles: ["Class teacher", "Parent"] },
    },
  ],
  ungrouped: [],
  brief: { patterns: ["Attendance by period at two schools."], urgent: [] },
  dropped: { joined: 0, groups: 0, pieces: 0 },
  ...over,
});
const usage = { inputTokens: 9000, outputTokens: 2000 };

type Row = {
  id: string;
  review: unknown;
  batch_id: string | null;
  batch_sent_at: string | null;
  sends: number;
  input_tokens: number | null;
  output_tokens: number | null;
};

/** A fake service-role client: the review in flight, what each call answers, and every write it was asked for. */
function fakeDb(state: {
  open?: Row | null;
  openError?: { code: string; message: string };
  due?: unknown;
  dueError?: { code: string; message: string };
  insertError?: { code: string; message: string };
  saveError?: { code: string; message: string };
  updateError?: { code: string; message: string };
}) {
  const writes: { inserted: unknown[]; updates: unknown[]; rpcs: [string, unknown][] } = { inserted: [], updates: [], rpcs: [] };
  const db = {
    from(table: string) {
      expect(table).toBe("feedback_reviews");
      return {
        select: () => ({
          eq: () => ({ maybeSingle: async () => (state.openError ? { data: null, error: state.openError } : { data: state.open ?? null, error: null }) }),
        }),
        insert: (row: Record<string, unknown>) => {
          writes.inserted.push(row);
          return {
            select: () => ({
              single: async () =>
                state.insertError
                  ? { data: null, error: state.insertError }
                  : { data: { id: ID, review: row.review, batch_id: null, batch_sent_at: null, sends: 0, input_tokens: null, output_tokens: null }, error: null },
            }),
          };
        },
        update: (values: unknown) => {
          writes.updates.push(values);
          return { eq: () => ({ eq: async () => ({ error: state.updateError ?? null }) }) };
        },
      };
    },
    async rpc(name: string, args?: unknown) {
      writes.rpcs.push([name, args]);
      if (name === "feedback_review_fortnight") return state.dueError ? { data: null, error: state.dueError } : { data: state.due ?? null, error: null };
      if (name === "feedback_review_save") return state.saveError ? { data: null, error: state.saveError } : { data: 1, error: null };
      throw new Error(`unexpected rpc ${name}`);
    },
  };
  return { db: db as unknown as Parameters<typeof runFeedbackClock>[0], writes };
}

const inFlight = (over: Partial<Row> = {}): Row => ({
  id: ID,
  review: REVIEW,
  batch_id: "msgbatch_1",
  batch_sent_at: new Date(NOW - 60 * 60_000).toISOString(),
  sends: 1,
  input_tokens: null,
  output_tokens: null,
  ...over,
});
const run = (db: Parameters<typeof runFeedbackClock>[0], stopBy = NOW + 60_000) => runFeedbackClock(db, { now: () => NOW, stopBy });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
  vi.mocked(startReview).mockResolvedValue({ ok: true, batchId: "msgbatch_2" });
});
afterEach(() => vi.unstubAllEnvs());

describe("the clock starting a fortnightly review", () => {
  it("the clock starts nothing without a model key, or once this hour's run is out of time", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const { db, writes } = fakeDb({ due: FORTNIGHT });
    expect(await run(db)).toEqual({ did: "nothing", reason: "no_key", pieces: 0, groups: 0, errors: 0 });
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    expect(await run(db, NOW)).toMatchObject({ did: "skipped", reason: "no_time" });
    expect(writes.rpcs).toEqual([]);
    expect(startReview).not.toHaveBeenCalled();
  });

  it("the clock does nothing while no review is due", async () => {
    const { db, writes } = fakeDb({ due: null });
    expect(await run(db)).toEqual({ did: "nothing", reason: null, pieces: 0, groups: 0, errors: 0 });
    expect(writes.inserted).toEqual([]);
  });

  it("when a review is due, Rahat keeps it exactly as it will be sent, then sends it and keeps the batch's number with it", async () => {
    const { db, writes } = fakeDb({ due: FORTNIGHT });
    expect(await run(db)).toEqual({ did: "sent", reason: null, pieces: 2, groups: 0, errors: 0 });
    expect(writes.inserted).toEqual([{ review_on: "2026-12-15", review: REVIEW }]);
    expect(startReview).toHaveBeenCalledWith(ID, REVIEW);
    expect(writes.updates).toEqual([{ batch_id: "msgbatch_2", batch_sent_at: new Date(NOW).toISOString(), sends: 1, reason: null }]);
  });

  it("a review another hour's run already kept is left to that run, and a call that failed counts as an error", async () => {
    expect(await run(fakeDb({ due: FORTNIGHT, insertError: { code: "23505", message: "duplicate" } }).db)).toMatchObject({ did: "skipped", reason: "already_kept" });
    expect(startReview).not.toHaveBeenCalled();
    expect(await run(fakeDb({ dueError: { code: "57014", message: "timeout" } }).db)).toMatchObject({ did: "nothing", errors: 1 });
    expect(await run(fakeDb({ openError: { code: "08006", message: "gone" } }).db)).toMatchObject({ did: "nothing", errors: 1 });
    expect(await run(fakeDb({ due: { review_on: "soon" } }).db)).toMatchObject({ did: "nothing", errors: 1 });
  });

  it("a review whose batch went out but whose number could not be kept is stopped, rather than paid for twice", async () => {
    const { db, writes } = fakeDb({ due: FORTNIGHT, updateError: { code: "08006", message: "gone" } });
    expect(await run(db)).toMatchObject({ errors: 1 });
    expect(writes.updates).toEqual([
      expect.objectContaining({ batch_id: "msgbatch_2" }),
      expect.objectContaining({ state: "failed", reason: "batch_lost" }),
    ]);
  });
});

describe("a review whose batch could not be sent", () => {
  it("is sent again in a later hour, and fails for good after the third try", async () => {
    vi.mocked(startReview).mockResolvedValue({ ok: false, reason: "failed" });
    const first = fakeDb({ open: inFlight({ batch_id: null, batch_sent_at: null, sends: 1 }) });
    expect(await run(first.db)).toMatchObject({ did: "nothing", reason: "not_sent", errors: 1 });
    expect(first.writes.updates).toEqual([{ sends: 2, batch_id: null, batch_sent_at: null }]);

    const last = fakeDb({ open: inFlight({ batch_id: null, batch_sent_at: null, sends: MAX_SENDS - 1 }) });
    expect(await run(last.db)).toMatchObject({ did: "failed", reason: "not_sent" });
    expect(last.writes.updates).toEqual([{ sends: MAX_SENDS, batch_id: null, batch_sent_at: null }, expect.objectContaining({ state: "failed", reason: "not_sent" })]);

    const spent = fakeDb({ open: inFlight({ batch_id: null, batch_sent_at: null, sends: MAX_SENDS }) });
    vi.mocked(startReview).mockClear();
    expect(await run(spent.db)).toMatchObject({ did: "failed", reason: "not_sent" });
    expect(startReview).not.toHaveBeenCalled();
  });

  it("waits, with no send counted, while Claude cannot be asked: no credit, a bad key, too many calls or an overload", async () => {
    vi.mocked(startReview).mockResolvedValue({ ok: false, reason: "waiting" });
    const { db, writes } = fakeDb({ open: inFlight({ batch_id: null, batch_sent_at: null, sends: MAX_SENDS - 1 }) });
    expect(await run(db)).toMatchObject({ did: "nothing", reason: "waiting", errors: 1 });
    expect(writes.updates).toEqual([{ batch_id: null, batch_sent_at: null, reason: "waiting" }]);
  });

  it("counts the sends again once the review is more than fourteen days old, so one review never holds the later ones back for good", async () => {
    vi.mocked(startReview).mockResolvedValue({ ok: false, reason: "waiting" });
    // The review of 1 December: an hour short of fourteen days it still waits, an hour past them the send counts.
    const open = inFlight({ review: { ...REVIEW, reviewOf: "2026-12-01" }, batch_id: null, batch_sent_at: null, sends: MAX_SENDS - 1 });
    const at = (iso: string) => ({ now: () => Date.parse(iso), stopBy: Date.parse(iso) + 60_000 });
    const waits = fakeDb({ open });
    expect(await runFeedbackClock(waits.db, at("2026-12-14T23:00:00Z"))).toMatchObject({ did: "nothing", reason: "waiting" });
    expect(waits.writes.updates).toEqual([{ batch_id: null, batch_sent_at: null, reason: "waiting" }]);
    const past = fakeDb({ open });
    expect(await runFeedbackClock(past.db, at("2026-12-15T01:00:00Z"))).toMatchObject({ did: "failed", reason: "not_sent" });
    expect(past.writes.updates[0]).toEqual({ sends: MAX_SENDS, batch_id: null, batch_sent_at: null });
  });

  it("fails at once when sending again could change nothing", async () => {
    vi.mocked(startReview).mockResolvedValue({ ok: false, reason: "too_big" });
    const { db, writes } = fakeDb({ open: inFlight({ batch_id: null, batch_sent_at: null, sends: 0 }) });
    expect(await run(db)).toMatchObject({ did: "failed", reason: "too_big" });
    expect(writes.updates).toEqual([expect.objectContaining({ state: "failed", reason: "too_big", ended_at: expect.any(String) })]);
  });
});

describe("a review sent to the model", () => {
  it("the clock waits while the model reads, and asks a batch that ran past its time to stop", async () => {
    vi.mocked(collectReview).mockResolvedValue({ state: "running" });
    expect(await run(fakeDb({ open: inFlight() }).db)).toMatchObject({ did: "running" });
    expect(collectReview).toHaveBeenLastCalledWith("msgbatch_1", ID, REVIEW, false);
    vi.mocked(collectReview).mockResolvedValue({ state: "canceling" });
    const late = inFlight({ batch_sent_at: new Date(NOW - STOP_BATCH_AFTER_MS - 60_000).toISOString() });
    expect(await run(fakeDb({ open: late }).db)).toMatchObject({ did: "running" });
    expect(collectReview).toHaveBeenLastCalledWith("msgbatch_1", ID, REVIEW, true);
  });

  it("an answer that came back is saved, every text within the length the database keeps", async () => {
    vi.mocked(collectReview).mockResolvedValue({ state: "ended", read: { ok: true, thought: thought(), model: "claude-opus-5-5", usage, batch: true } });
    const { db, writes } = fakeDb({ open: inFlight() });
    expect(await run(db)).toEqual({ did: "saved", reason: null, pieces: 0, groups: 1, errors: 0 });
    expect(writes.rpcs).toEqual([
      ["feedback_review_save", { p_review: ID, p_thought: forSaving(thought()), p_model: "claude-opus-5-5", p_input: 9000, p_output: 2000 }],
    ]);
    expect(writes.updates).toEqual([]);
  });

  it("a review with no answer, or one not in the asked shape, is sent again, counting what each reading cost; the third time it fails", async () => {
    vi.mocked(collectReview).mockResolvedValue({ state: "ended", again: "expired" });
    const expired = fakeDb({ open: inFlight() });
    expect(await run(expired.db)).toMatchObject({ did: "sent", reason: "expired" });
    expect(expired.writes.updates).toEqual([expect.objectContaining({ batch_id: "msgbatch_2", sends: 2, reason: "expired" })]);

    vi.mocked(collectReview).mockResolvedValue({ state: "ended", read: { ok: false, reason: "failed", model: "claude-opus-5-5", usage, batch: true } });
    const unusable = fakeDb({ open: inFlight({ input_tokens: 100, output_tokens: 10 }) });
    expect(await run(unusable.db)).toMatchObject({ did: "sent", reason: "unusable" });
    expect(unusable.writes.updates).toEqual([
      { input_tokens: 9100, output_tokens: 2010, model: "claude-opus-5-5" },
      expect.objectContaining({ batch_id: "msgbatch_2", sends: 2, reason: "unusable" }),
    ]);

    vi.mocked(collectReview).mockResolvedValue({ state: "ended", again: "errored" });
    const spent = fakeDb({ open: inFlight({ sends: MAX_SENDS }) });
    vi.mocked(startReview).mockClear();
    expect(await run(spent.db)).toMatchObject({ did: "failed", reason: "errored" });
    expect(startReview).not.toHaveBeenCalled();
  });

  it("an answer the model refused or cut short is recorded as failed, with what it cost, and not paid for again", async () => {
    vi.mocked(collectReview).mockResolvedValue({ state: "ended", read: { ok: false, reason: "refused", model: "claude-opus-5-5", usage, batch: true } });
    const { db, writes } = fakeDb({ open: inFlight() });
    expect(await run(db)).toMatchObject({ did: "failed", reason: "refused" });
    expect(writes.updates).toEqual([expect.objectContaining({ state: "failed", reason: "refused", input_tokens: 9000, output_tokens: 2000, model: "claude-opus-5-5" })]);
    expect(startReview).not.toHaveBeenCalled();
  });

  it("a review the database refuses to save fails, and one Rahat could not save because the database did not answer is tried again the next hour", async () => {
    vi.mocked(collectReview).mockResolvedValue({ state: "ended", read: { ok: true, thought: thought(), model: "claude-opus-5-5", usage, batch: true } });
    const refused = fakeDb({ open: inFlight(), saveError: { code: "23514", message: "violates check constraint" } });
    expect(await run(refused.db)).toMatchObject({ did: "failed", reason: "not_saved" });
    const unreached = fakeDb({ open: inFlight(), saveError: { code: "08006", message: "connection failure" } });
    expect(await run(unreached.db)).toMatchObject({ did: "nothing", errors: 1 });
    expect(unreached.writes.updates).toEqual([]);
  });

  it("a batch Rahat could not read counts as an error for the next hour to try again, and is given up two days after it was sent", async () => {
    vi.mocked(collectReview).mockResolvedValue({ state: "failed", reason: "failed" });
    const fresh = fakeDb({ open: inFlight() });
    const result = await run(fresh.db);
    expect(result).toMatchObject({ did: "nothing", errors: 1 });
    expect(feedbackOutcome(result)).toBe("failed");
    expect(fresh.writes.updates).toEqual([]);

    const lost = fakeDb({ open: inFlight({ batch_sent_at: new Date(NOW - GIVE_UP_LOOKING_AFTER_MS - 60_000).toISOString() }) });
    expect(await run(lost.db)).toMatchObject({ did: "failed", reason: "unreachable" });
    expect(lost.writes.updates).toEqual([expect.objectContaining({ state: "failed", reason: "unreachable", ended_at: expect.any(String) })]);
  });

  it("when sending again fails, the old batch is let go, so the next hour sends again without counting its cost twice", async () => {
    vi.mocked(collectReview).mockResolvedValue({ state: "ended", read: { ok: false, reason: "failed", model: "claude-opus-5-5", usage, batch: true } });
    vi.mocked(startReview).mockResolvedValue({ ok: false, reason: "failed" });
    const { db, writes } = fakeDb({ open: inFlight({ input_tokens: 0, output_tokens: 0 }) });
    expect(await run(db)).toMatchObject({ did: "nothing", reason: "not_sent", errors: 1 });
    expect(writes.updates).toEqual([
      { input_tokens: 9000, output_tokens: 2000, model: "claude-opus-5-5" },
      { sends: 2, batch_id: null, batch_sent_at: null },
    ]);
  });

  it("the clock never writes a word anyone sent, such as Aarav's name, into the logs", async () => {
    vi.mocked(collectReview).mockResolvedValue({ state: "ended", read: { ok: true, thought: thought(), model: "claude-opus-5-5", usage, batch: true } });
    await run(fakeDb({ open: inFlight(), saveError: { code: "23514", message: "violates check constraint" } }).db);
    await run(fakeDb({ due: FORTNIGHT, insertError: { code: "42501", message: "permission denied" } }).db);
    expect(vi.mocked(console.error).mock.calls.length).toBeGreaterThan(0);
    // Read exactly as the log prints them (console.error formats its arguments this way).
    expect(vi.mocked(console.error).mock.calls.map((args) => format(...args)).join(" ").toLowerCase()).not.toContain("aarav");
  });
});

describe("the fortnight's feedback as the review reads it", () => {
  it("is read from the database, and an open group with a first look Rahat does not know is read as unclear", () => {
    expect(REVIEW).toEqual({
      reviewOf: "2026-12-15",
      schools: FORTNIGHT.schools,
      pieces: [
        { id: "f-1", schoolId: "sch-1", side: "staff", role: "Class teacher", words: WORDS, sentAt: "2026-12-01T04:00:00Z", writerName: "Mrs Sharma" },
        { id: "f-2", schoolId: "sch-2", side: "parent", role: "Parent", words: "Period attendance.", sentAt: "2026-12-02T04:00:00Z", writerName: null },
      ],
      openGroups: [{ id: "g-1", title: "Bus timings", ask: "Parents want the bus's time.", look: "unclear" }],
      modules: [{ key: "period_attendance", name: "Attendance by period", what: "Attendance in each lesson." }],
    });
    for (const bad of [null, [], { ...FORTNIGHT, review_on: 5 }, { ...FORTNIGHT, pieces: [{ id: "f-1" }] }, { ...FORTNIGHT, modules: null }]) {
      expect(fortnightReview(bad)).toBeNull();
    }
  });

  it("keeps the oldest pieces that fit in one reading, and only the schools they came from", () => {
    const long = (id: string, schoolId: string): FeedbackReview["pieces"][number] => ({
      id, schoolId, side: "staff", role: "Teacher", words: "x".repeat(3800), sentAt: "2026-12-01T04:00:00Z", writerName: null,
    });
    // Each piece is about a thousand tokens: far more than one call reads.
    const many = Array.from({ length: Math.ceil(MAX_CASE_TOKENS / 900) }, (_, i) => long(`f-${i}`, "sch-1"));
    const big: FeedbackReview = { ...REVIEW, pieces: [...many, long("f-new", "sch-2")] };
    const fit = fitted(big);
    expect(fit.pieces.length).toBeLessThan(big.pieces.length);
    expect(fit.pieces).toEqual(big.pieces.slice(0, fit.pieces.length));
    expect(fit.schools).toEqual([{ id: "sch-1", name: "Green Valley School" }]);
    expect(fitted(REVIEW)).toEqual(REVIEW);
  });

  it("cuts every text of a group to the length the database keeps, and leaves no text empty", () => {
    const t = thought();
    const saved = forSaving({
      ...t,
      groups: [{ ...t.groups[0]!, ask: "a".repeat(2500), why: "   ", unsure: "u".repeat(4000) }],
      brief: { patterns: ["p".repeat(600), "  "], urgent: [] },
    });
    expect(saved.groups[0]).toMatchObject({ ask: "a".repeat(2000), why: null, unsure: "u".repeat(3000), pieceIds: ["f-1", "f-2"] });
    expect(saved.groups[0]).not.toHaveProperty("counts");
    expect(saved.brief).toEqual({ patterns: ["p".repeat(500)], urgent: [] });
  });

  it("never cuts an emoji in half at a limit, which the database would refuse", () => {
    const t = thought();
    // 119 letters and then emoji: a cut by UTF-16 units at 120 would keep half of the first.
    const saved = forSaving({ ...t, groups: [{ ...t.groups[0]!, title: `${"t".repeat(119)}🙂🙂` }] });
    expect(saved.groups[0]!.title).toBe(`${"t".repeat(119)}🙂`);
    expect(Array.from(saved.groups[0]!.title!)).toHaveLength(120);
  });
});
