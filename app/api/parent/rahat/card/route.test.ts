import { beforeEach, describe, expect, it, vi } from "vitest";
import { BAR_WORDS } from "@/lib/agent/bar-words";
import { CARD_WORDS } from "@/lib/agent/cards";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession, store, rt, runtimeFor } = vi.hoisted(() => {
  const rt = {
    carryOut: vi.fn(async () => ({ ok: true, summary: "Added to your diary: Aarav's fees are due on Friday", before: null, after: { entryId: "e" }, undoWith: { forget: "e" } })),
    undo: vi.fn(async () => ({ ok: true, outcome: "undone" })),
  };
  return {
    mockResolveApiSession: vi.fn(),
    store: { addChange: vi.fn(async () => "step-9"), outcome: vi.fn(async () => {}), undone: vi.fn(async () => true) },
    rt,
    // The school each runtime was made for, and only the parent's own change.
    runtimeFor: vi.fn((schoolId: string) => (tool: string) => (tool === "add_note_to_diary" && schoolId ? rt : null)),
  };
});
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));
vi.mock("@/lib/agent/card-records", () => ({ supabaseCardStore: () => store }));
vi.mock("@/lib/agent/changes/parent-diary-run", () => ({ parentChangeRuntime: runtimeFor }));
// The staff side's tapper is never asked on the parent side.
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: vi.fn(() => Promise.reject(new Error("staff side asked"))) }));

import { POST as decide } from "./route";
import { POST as undo } from "../undo/route";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const CARD = "cccccccc-0000-4000-8000-000000000001";
const STEP = "dddddddd-0000-4000-8000-000000000001";

function signedIn(responses: MockResponses, open: { data: unknown; error: unknown } = { data: true, error: null }) {
  const user = { id: `parent-${Math.random()}` };
  const supabase = createMockSupabase({ user, responses: { "rpc.memory_side_open": open, ...responses } });
  mockResolveApiSession.mockResolvedValue({ supabase, user, via: "cookie" });
  return supabase;
}

const post = (path: string, body: unknown) =>
  new Request(`http://localhost/api/parent/rahat/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) });

const WAITING = {
  id: CARD,
  run_id: "run-1",
  tool: "add_note_to_diary",
  title: "Add to your diary",
  proposal: { words: "Aarav's fees are due on Friday", kind: "note", child: null },
  final: null,
  edited: false,
  cannot_undo: false,
  status: "waiting",
  outcome: null,
  outcome_reason: null,
  expires_at: "2099-11-11T04:30:00Z",
};

/** The filters a read was made with, as [column, value] pairs. */
const filters = (db: ReturnType<typeof createMockSupabase>, table: string) =>
  db.callsFor(table).filter((c) => c.method === "eq").map((c) => c.args);

beforeEach(() => {
  vi.clearAllMocks();
});

describe("POST /api/parent/rahat/card", () => {
  it("approves the parent's own card on the parent side of the chat's school and answers it done, never cached", async () => {
    const db = signedIn({ "rahat_cards.select": { data: WAITING, error: null }, "rpc.rahat_decide_card": { data: "approved", error: null } });
    const res = await decide(post("card", { schoolId: SCHOOL, cardId: CARD, decision: "approve" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toMatchObject({ ok: true, words: null, card: { id: CARD, state: "done", change: { stepId: "step-9" } } });
    expect(db.callsFor("rpc.memory_side_open")[0].args).toEqual([{ s: SCHOOL, p_side: "parent" }]);
    expect(filters(db, "rahat_cards")).toEqual([
      ["id", CARD],
      ["school_id", SCHOOL],
      ["side", "parent"],
    ]);
    expect(runtimeFor).toHaveBeenCalledWith(SCHOOL);
    expect(rt.carryOut).toHaveBeenCalledWith(WAITING.proposal, expect.objectContaining({ cardId: CARD }));
  });

  it("declines with nothing carried out, and an edited version is carried out as the parent left it", async () => {
    signedIn({ "rahat_cards.select": { data: WAITING, error: null }, "rpc.rahat_decide_card": { data: "declined", error: null } });
    const declined = await decide(post("card", { schoolId: SCHOOL, cardId: CARD, decision: "decline" }));
    expect(await declined.json()).toMatchObject({ ok: true, card: { state: "declined" } });
    expect(rt.carryOut).not.toHaveBeenCalled();

    signedIn({ "rahat_cards.select": { data: WAITING, error: null }, "rpc.rahat_decide_card": { data: "approved", error: null } });
    const edited = { words: "Fees due Friday", kind: "preference", child: null };
    const res = await decide(post("card", { schoolId: SCHOOL, cardId: CARD, decision: "approve", final: edited }));
    expect(await res.json()).toMatchObject({ ok: true, card: { state: "done", edited: true } });
    expect(rt.carryOut).toHaveBeenCalledWith(edited, expect.anything());
  });

  it("refuses what is not a tap before anyone is asked who they are", async () => {
    for (const body of [
      "not json",
      { schoolId: SCHOOL, cardId: "card-1", decision: "approve" },
      { schoolId: "dev-school", cardId: CARD, decision: "approve" },
      { school: "dev-school", cardId: CARD, decision: "approve" },
      { schoolId: SCHOOL, cardId: CARD, decision: "maybe" },
      { schoolId: SCHOOL, cardId: CARD, decision: "approve", final: ["x"] },
    ]) {
      const res = await decide(post("card", body));
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ ok: false, error: BAR_WORDS.unreachable });
    }
    expect(mockResolveApiSession).not.toHaveBeenCalled();
  });

  it("refuses the signed out, a school with no child of theirs, and the school not answering", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await decide(post("card", { schoolId: SCHOOL, cardId: CARD, decision: "approve" }))).status).toBe(401);

    const notHere = signedIn({}, { data: false, error: null });
    const res = await decide(post("card", { schoolId: SCHOOL, cardId: CARD, decision: "approve" }));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ ok: false, error: BAR_WORDS.notYourSchool });
    expect(notHere.callsFor("rahat_cards")).toHaveLength(0);

    signedIn({}, { data: null, error: { message: "down" } });
    expect((await decide(post("card", { schoolId: SCHOOL, cardId: CARD, decision: "approve" }))).status).toBe(502);
  });

  it("finds no card that is not the parent's own on the parent side, and passes a decided card's refusal on", async () => {
    signedIn({ "rahat_cards.select": { data: null, error: null } });
    const gone = await decide(post("card", { schoolId: SCHOOL, cardId: CARD, decision: "approve" }));
    expect(gone.status).toBe(404);
    expect(await gone.json()).toEqual({ ok: false, error: CARD_WORDS.refused.gone });

    signedIn({ "rahat_cards.select": { data: WAITING, error: null }, "rpc.rahat_decide_card": { data: null, error: { hint: "rahat_card_decided" } } });
    const decided = await decide(post("card", { schoolId: SCHOOL, cardId: CARD, decision: "approve" }));
    expect(decided.status).toBe(409);
    expect(rt.carryOut).not.toHaveBeenCalled();
  });

  it("never carries out a staff change from a parent's tap", async () => {
    signedIn({ "rahat_cards.select": { data: { ...WAITING, tool: "add_to_diary", proposal: { words: "Call", dueOn: null } }, error: null } });
    const res = await decide(post("card", { schoolId: SCHOOL, cardId: CARD, decision: "approve" }));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ ok: false, error: CARD_WORDS.refused.unknown });
    expect(rt.carryOut).not.toHaveBeenCalled();
  });
});

describe("POST /api/parent/rahat/undo", () => {
  const STEP_ROW = { id: STEP, run_id: "run-1", card_id: CARD, tool: "add_note_to_diary", does: "change", done_at: new Date(Date.now() - 60_000).toISOString(), cannot_undo: false, after_state: {}, undo_with: { forget: "e" }, undo_at: null };

  it("undoes the parent's own change on the parent side and says what came of it", async () => {
    const db = signedIn({ "rahat_steps.select": { data: STEP_ROW, error: null }, "rahat_runs.select": { data: { side: "parent" }, error: null } });
    const res = await undo(post("undo", { schoolId: SCHOOL, stepId: STEP }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, undo: "undone" });
    expect(store.undone).toHaveBeenCalledWith(STEP, "undone", expect.any(Date));
    expect(db.callsFor("rpc.memory_side_open")[0].args).toEqual([{ s: SCHOOL, p_side: "parent" }]);
  });

  it("refuses a step of the staff side, one that is not theirs, and a body that is not a tap", async () => {
    signedIn({ "rahat_steps.select": { data: STEP_ROW, error: null }, "rahat_runs.select": { data: { side: "staff" }, error: null } });
    const staff = await undo(post("undo", { schoolId: SCHOOL, stepId: STEP }));
    expect(staff.status).toBe(404);
    expect(rt.undo).not.toHaveBeenCalled();

    signedIn({ "rahat_steps.select": { data: null, error: null } });
    expect((await undo(post("undo", { schoolId: SCHOOL, stepId: STEP }))).status).toBe(404);
    expect((await undo(post("undo", { schoolId: SCHOOL, stepId: "step-9" }))).status).toBe(400);
  });
});
