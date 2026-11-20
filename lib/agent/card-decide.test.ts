import { describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { decideCard, undoChange, type CardStore } from "./card-decide";
import { CARD_WORDS, type CardRow } from "./cards";
import type { ChangeRuntime } from "./changes/carry-out";

vi.mock("@/app/actions/memory", () => ({ saveMemoryEntry: vi.fn(), forgetMemoryEntry: vi.fn() }));

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const CARD = "cccccccc-0000-4000-8000-000000000001";
const NOW = new Date("2026-11-04T10:00:00Z");
// The database keeps a proposal's keys in its own order.
const PROPOSAL = { dueOn: "2026-11-06", words: "Call Aarav's mother" };

const card = (over: Partial<CardRow> = {}): CardRow => ({
  id: CARD,
  run_id: "run-1",
  tool: "add_to_diary",
  title: "Add to your diary",
  proposal: PROPOSAL,
  final: null,
  edited: false,
  cannot_undo: false,
  status: "waiting",
  outcome: null,
  outcome_reason: null,
  expires_at: "2026-11-11T09:00:00Z",
  ...over,
});

function store(): CardStore & { changes: unknown[]; outcomes: unknown[]; undos: unknown[] } {
  const s = {
    changes: [] as unknown[],
    outcomes: [] as unknown[],
    undos: [] as unknown[],
    async addChange(step: unknown) {
      s.changes.push(step);
      return "step-9";
    },
    async outcome(cardId: string, outcome: unknown) {
      s.outcomes.push({ cardId, outcome });
    },
    async undone(stepId: string, outcome: string) {
      s.undos.push({ stepId, outcome });
      return true;
    },
  };
  return s;
}

function runtime(over: Partial<ChangeRuntime> = {}): ChangeRuntime & { carryOut: ReturnType<typeof vi.fn>; undo: ReturnType<typeof vi.fn> } {
  return {
    carryOut: vi.fn(async () => ({
      ok: true as const,
      summary: "Added to your diary: Call Aarav's mother, due Friday, 6 November 2026",
      before: null,
      after: { entryId: "entry-1" },
      undoWith: { forget: "entry-1" },
    })),
    undo: vi.fn(async () => ({ ok: true as const, outcome: "undone" as const })),
    ...over,
  } as never;
}

function deps(responses: MockResponses, rt: ChangeRuntime | null = runtime(), s = store()) {
  const db = createMockSupabase({ user: { id: "teacher-1" }, responses });
  return { db, s, rt, deps: { db: db as never, schoolId: SCHOOL, slug: "dev-school", store: s, runtime: () => rt, now: () => NOW } };
}

describe("approving a card", () => {
  it("decides it as the person, carries out the proposal as it was, and records the change and the outcome", async () => {
    const { db, s, rt, deps: d } = deps({ "rahat_cards.select": { data: card(), error: null }, "rpc.rahat_decide_card": { data: "approved", error: null } });
    const answer = await decideCard(d, { cardId: CARD, decision: "approve", final: null });

    expect(answer).toMatchObject({ ok: true, words: null, card: { state: "done", edited: false, change: { stepId: "step-9", undo: null } } });
    expect(db.callsFor("rahat_cards").filter((c) => c.method === "eq").map((c) => c.args)).toEqual([
      ["id", CARD],
      ["school_id", SCHOOL],
      ["side", "staff"],
    ]);
    expect(db.callsFor("rpc.rahat_decide_card")[0].args[0]).toEqual({ p_card: CARD, p_decision: "approve", p_final: null });
    expect((rt as ReturnType<typeof runtime>).carryOut).toHaveBeenCalledWith({ words: "Call Aarav's mother", dueOn: "2026-11-06" }, { slug: "dev-school", db: d.db, cardId: CARD });
    expect(s.changes).toEqual([
      expect.objectContaining({ schoolId: SCHOOL, runId: "run-1", cardId: CARD, tool: "add_to_diary", after: { entryId: "entry-1" }, undoWith: { forget: "entry-1" }, cannotUndo: false }),
    ]);
    expect(s.outcomes).toEqual([{ cardId: CARD, outcome: { done: true } }]);
  });

  it("hands back what a change carried out tells Rahat, and its button, without keeping them in the change's record", async () => {
    const told = { documentId: "doc-1", title: "PTM circular" };
    const link = { href: "/dev-school/workspace/doc-1", title: "Open PTM circular" };
    const rt = runtime({
      carryOut: vi.fn(async () => ({ ok: true as const, summary: "Made a document in My documents: PTM circular", before: null, after: { documentId: "doc-1" }, undoWith: { documentId: "doc-1" }, told, link })),
    });
    const { s, deps: d } = deps({ "rahat_cards.select": { data: card(), error: null }, "rpc.rahat_decide_card": { data: "approved", error: null } }, rt);
    expect(await decideCard(d, { cardId: CARD, decision: "approve", final: null })).toMatchObject({ ok: true, told, link });
    expect(s.changes[0]).not.toHaveProperty("told");
    expect(s.changes[0]).not.toHaveProperty("link");
  });

  it("approves the person's edit, checked first, and marks it edited only when it differs", async () => {
    const { db, deps: d } = deps({ "rahat_cards.select": { data: card(), error: null }, "rpc.rahat_decide_card": { data: "approved", error: null } });
    const edited = await decideCard(d, { cardId: CARD, decision: "approve", final: { words: " Call Aarav's father ", dueOn: null } });
    expect(edited).toMatchObject({ ok: true, card: { state: "done", edited: true, final: { words: "Call Aarav's father", dueOn: null } } });
    expect(db.callsFor("rpc.rahat_decide_card")[0].args[0]).toMatchObject({ p_final: { words: "Call Aarav's father", dueOn: null } });

    const same = deps({ "rahat_cards.select": { data: card(), error: null }, "rpc.rahat_decide_card": { data: "approved", error: null } });
    expect(await decideCard(same.deps, { cardId: CARD, decision: "approve", final: { words: "Call Aarav's mother", dueOn: "2026-11-06" } })).toMatchObject({ card: { edited: false } });
  });

  it("refuses a version the change cannot take, and a change Rahat no longer has, before deciding anything", async () => {
    const bad = deps({ "rahat_cards.select": { data: card(), error: null } });
    expect(await decideCard(bad.deps, { cardId: CARD, decision: "approve", final: { words: "", dueOn: null } })).toEqual({ ok: false, status: 400, error: CARD_WORDS.refused.notValid });
    expect(bad.db.callsFor("rpc.rahat_decide_card")).toEqual([]);

    const gone = deps({ "rahat_cards.select": { data: card({ tool: "mark_absent" }), error: null } }, null);
    expect(await decideCard(gone.deps, { cardId: CARD, decision: "approve", final: null })).toEqual({ ok: false, status: 409, error: CARD_WORDS.refused.unknown });
    expect(gone.db.callsFor("rpc.rahat_decide_card")).toEqual([]);
  });

  it("records a carry-out that failed, with nothing changed and no Undo", async () => {
    const rt = runtime({ carryOut: vi.fn(async () => ({ ok: false as const, reason: "refused", words: "You are not on this school's staff." })) });
    const { s, deps: d } = deps({ "rahat_cards.select": { data: card(), error: null }, "rpc.rahat_decide_card": { data: "approved", error: null } }, rt);
    expect(await decideCard(d, { cardId: CARD, decision: "approve", final: null })).toMatchObject({
      ok: true,
      words: "You are not on this school's staff.",
      card: { state: "failed", failed: "refused", change: null },
    });
    expect(s.changes).toEqual([]);
    expect(s.outcomes).toEqual([{ cardId: CARD, outcome: { done: false, reason: "refused" } }]);
  });

  it("keeps only the outcome of a card whose question has gone", async () => {
    const { s, deps: d } = deps({ "rahat_cards.select": { data: card({ run_id: null }), error: null }, "rpc.rahat_decide_card": { data: "approved", error: null } });
    expect(await decideCard(d, { cardId: CARD, decision: "approve", final: null })).toMatchObject({ card: { state: "done", change: null } });
    expect(s.changes).toEqual([]);
    expect(s.outcomes).toEqual([{ cardId: CARD, outcome: { done: true } }]);
  });
});

describe("declining, and the refusals", () => {
  it("declines with nothing carried out", async () => {
    const rt = runtime();
    const { s, deps: d } = deps({ "rahat_cards.select": { data: card(), error: null }, "rpc.rahat_decide_card": { data: "declined", error: null } }, rt);
    expect(await decideCard(d, { cardId: CARD, decision: "decline", final: null })).toMatchObject({ ok: true, card: { state: "declined" } });
    expect(rt.carryOut).not.toHaveBeenCalled();
    expect(s.outcomes).toEqual([]);
  });

  it("answers a card that is not the person's here as gone, and passes the database's refusals on in words", async () => {
    expect(await decideCard(deps({ "rahat_cards.select": { data: null, error: null } }).deps, { cardId: CARD, decision: "approve", final: null })).toEqual({
      ok: false,
      status: 404,
      error: CARD_WORDS.refused.gone,
    });
    const refusal = (hint: string) => deps({ "rahat_cards.select": { data: card(), error: null }, "rpc.rahat_decide_card": { data: null, error: { message: "x", hint } } });
    expect(await decideCard(refusal("rahat_card_decided").deps, { cardId: CARD, decision: "decline", final: null })).toMatchObject({ status: 409, error: CARD_WORDS.refused.decided });
    expect(await decideCard(refusal("rahat_card_expired").deps, { cardId: CARD, decision: "approve", final: null })).toMatchObject({ status: 410, error: CARD_WORDS.refused.expired });
    expect(await decideCard(refusal("other").deps, { cardId: CARD, decision: "approve", final: null })).toMatchObject({ status: 502 });
    const decided = refusal("rahat_card_decided");
    await decideCard(decided.deps, { cardId: CARD, decision: "approve", final: null });
    expect((decided.rt as ReturnType<typeof runtime>).carryOut).not.toHaveBeenCalled();
  });

  it("throws on a failed read rather than call a card gone", async () => {
    await expect(decideCard(deps({ "rahat_cards.select": { data: null, error: { message: "permission denied" } } }).deps, { cardId: CARD, decision: "approve", final: null })).rejects.toThrow("permission denied");
  });
});

const step = (over: Record<string, unknown> = {}) => ({
  id: "step-9",
  run_id: "run-1",
  card_id: CARD,
  tool: "add_to_diary",
  does: "change",
  done_at: "2026-11-04T09:45:00Z",
  cannot_undo: false,
  after_state: { entryId: "entry-1" },
  undo_with: { forget: "entry-1" },
  undo_at: null,
  ...over,
});

describe("Undo", () => {
  const staffRun = { "rahat_runs.select": { data: { side: "staff" }, error: null } };

  it("undoes the person's own change within 30 minutes, once, and records it", async () => {
    const rt = runtime();
    const { db, s, deps: d } = deps({ "rahat_steps.select": { data: step(), error: null }, ...staffRun }, rt);
    expect(await undoChange(d, { stepId: "step-9" })).toEqual({ ok: true, undo: "undone" });
    expect(rt.undo).toHaveBeenCalledWith({ after: { entryId: "entry-1" }, undoWith: { forget: "entry-1" } }, { slug: "dev-school", db: d.db, cardId: CARD });
    expect(s.undos).toEqual([{ stepId: "step-9", outcome: "undone" }]);
    expect(db.callsFor("rahat_steps").filter((c) => c.method === "eq").map((c) => c.args)).toEqual([
      ["id", "step-9"],
      ["school_id", SCHOOL],
    ]);
  });

  it("passes on the line an undo has of its own for this tap, and records only that it was undone", async () => {
    const rt = runtime({ undo: vi.fn(async () => ({ ok: true as const, outcome: "undone" as const, words: "Couldn't email the Class teacher a correction. Tell them another way." })) });
    const { s, deps: d } = deps({ "rahat_steps.select": { data: step(), error: null }, ...staffRun }, rt);
    expect(await undoChange(d, { stepId: "step-9" })).toEqual({
      ok: true,
      undo: "undone",
      words: "Couldn't email the Class teacher a correction. Tell them another way.",
    });
    expect(s.undos).toEqual([{ stepId: "step-9", outcome: "undone" }]);
  });

  it("records a change left as it was, because it was changed since", async () => {
    const rt = runtime({ undo: vi.fn(async () => ({ ok: true as const, outcome: "changed_since" as const })) });
    const { s, deps: d } = deps({ "rahat_steps.select": { data: step(), error: null }, ...staffRun }, rt);
    expect(await undoChange(d, { stepId: "step-9" })).toEqual({ ok: true, undo: "changed_since" });
    expect(s.undos).toEqual([{ stepId: "step-9", outcome: "changed_since" }]);
  });

  it("refuses after 30 minutes, a second time, one that cannot be undone, and anything not a change of the person's here", async () => {
    const tryIt = async (over: Record<string, unknown>, run: unknown = { side: "staff" }) => {
      const rt = runtime();
      const { deps: d } = deps({ "rahat_steps.select": { data: over === null ? null : step(over), error: null }, "rahat_runs.select": { data: run, error: null } }, rt);
      const answer = await undoChange(d, { stepId: "step-9" });
      expect(rt.undo).not.toHaveBeenCalled();
      return answer;
    };
    expect(await tryIt({ done_at: "2026-11-04T09:30:00Z" })).toEqual({ ok: false, status: 409, error: CARD_WORDS.refused.undoClosed });
    expect(await tryIt({ undo_at: "2026-11-04T09:50:00Z" })).toEqual({ ok: false, status: 409, error: CARD_WORDS.refused.undoDone });
    expect(await tryIt({ cannot_undo: true })).toEqual({ ok: false, status: 409, error: CARD_WORDS.cannotUndo });
    expect(await tryIt({ does: "draft" })).toMatchObject({ status: 404 });
    expect(await tryIt({}, { side: "parent" })).toMatchObject({ status: 404 });
    expect(await tryIt({}, null)).toMatchObject({ status: 404 });
  });

  it("says so when another Undo was recorded first", async () => {
    const s = store();
    s.undone = async () => false;
    const { deps: d } = deps({ "rahat_steps.select": { data: step(), error: null }, ...staffRun }, runtime(), s);
    expect(await undoChange(d, { stepId: "step-9" })).toEqual({ ok: false, status: 409, error: CARD_WORDS.refused.undoDone });
  });
});
