import { beforeEach, describe, expect, it, vi } from "vitest";
import { BAR_WORDS } from "@/lib/agent/bar-words";
import { CARD_WORDS } from "@/lib/agent/cards";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockStaffForAction, store, rt } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  store: { addChange: vi.fn(async () => "step-9"), outcome: vi.fn(async () => {}), undone: vi.fn(async () => true) },
  rt: {
    carryOut: vi.fn(async () => ({ ok: true, summary: "Added to your diary: Call Aarav's mother", before: null, after: { entryId: "e" }, undoWith: { forget: "e" } })),
    undo: vi.fn(async () => ({ ok: true, outcome: "undone" })),
  },
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("@/lib/agent/card-records", () => ({ supabaseCardStore: () => store }));
vi.mock("@/lib/agent/changes/carry-out", () => ({ changeRuntime: () => rt }));

import { POST as decide } from "./route";
import { POST as undo } from "../undo/route";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const CARD = "cccccccc-0000-4000-8000-000000000001";
const STEP = "dddddddd-0000-4000-8000-000000000001";

function signedIn(responses: MockResponses, user: { id: string } | null = { id: `teacher-${Math.random()}` }) {
  const supabase = createMockSupabase({ user, responses });
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "dev-school", staffId: "s", role: "teacher", fullName: null, codes: [] } });
  return supabase;
}

const post = (path: string, body: unknown) =>
  new Request(`http://localhost/api/rahat/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) });

const WAITING = {
  id: CARD,
  run_id: "run-1",
  tool: "add_to_diary",
  title: "Add to your diary",
  proposal: { words: "Call Aarav's mother", dueOn: "2026-11-06" },
  final: null,
  edited: false,
  cannot_undo: false,
  status: "waiting",
  outcome: null,
  outcome_reason: null,
  expires_at: "2099-11-11T04:30:00Z",
};

beforeEach(() => {
  mockStaffForAction.mockReset();
  vi.clearAllMocks();
});

describe("POST /api/rahat/card", () => {
  it("approves the person's own card in the school of the address and answers it done, never cached", async () => {
    const db = signedIn({ "rahat_cards.select": { data: WAITING, error: null }, "rpc.rahat_decide_card": { data: "approved", error: null } });
    const res = await decide(post("card", { school: "dev-school", cardId: CARD, decision: "approve" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toMatchObject({ ok: true, words: null, card: { id: CARD, state: "done", change: { stepId: "step-9" } } });
    expect(mockStaffForAction).toHaveBeenCalledWith("dev-school");
    expect(db.callsFor("rpc.rahat_decide_card")).toHaveLength(1);
    expect(rt.carryOut).toHaveBeenCalledTimes(1);
  });

  it("refuses what is not a tap before anything is read", async () => {
    for (const body of [
      "not json",
      { school: "dev-school", cardId: "card-1", decision: "approve" },
      { school: "dev-school", cardId: CARD, decision: "maybe" },
      { school: "dev-school", cardId: CARD, decision: "approve", final: ["x"] },
      { school: "", cardId: CARD, decision: "approve" },
    ]) {
      const res = await decide(post("card", body));
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ ok: false, error: BAR_WORDS.unreachable });
    }
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });

  it("refuses the signed out, someone not on the school's staff, and the school not answering", async () => {
    for (const [refusal, status, error] of [
      ["sign_in", 401, BAR_WORDS.signIn],
      ["not_staff", 403, BAR_WORDS.notYours],
      ["try_again", 502, BAR_WORDS.unreachable],
    ] as const) {
      mockStaffForAction.mockResolvedValueOnce({ ok: false, refusal });
      const res = await decide(post("card", { school: "dev-school", cardId: CARD, decision: "decline" }));
      expect(res.status).toBe(status);
      expect(await res.json()).toEqual({ ok: false, error });
    }
  });

  it("passes a decided card's refusal on in words, and a broken read as the school not answering", async () => {
    signedIn({ "rahat_cards.select": { data: WAITING, error: null }, "rpc.rahat_decide_card": { data: null, error: { message: "x", hint: "rahat_card_decided" } } });
    const decided = await decide(post("card", { school: "dev-school", cardId: CARD, decision: "approve" }));
    expect(decided.status).toBe(409);
    expect(await decided.json()).toEqual({ ok: false, error: CARD_WORDS.refused.decided });

    vi.spyOn(console, "error").mockImplementation(() => {});
    signedIn({ "rahat_cards.select": { data: null, error: { message: "permission denied" } } });
    const broken = await decide(post("card", { school: "dev-school", cardId: CARD, decision: "approve" }));
    expect(broken.status).toBe(502);
  });
});

describe("POST /api/rahat/undo", () => {
  it("undoes the person's own change and says what came of it", async () => {
    signedIn({
      "rahat_steps.select": {
        data: { id: STEP, run_id: "run-1", card_id: CARD, tool: "add_to_diary", does: "change", done_at: new Date(Date.now() - 60_000).toISOString(), cannot_undo: false, after_state: {}, undo_with: { forget: "e" }, undo_at: null },
        error: null,
      },
      "rahat_runs.select": { data: { side: "staff" }, error: null },
    });
    const res = await undo(post("undo", { school: "dev-school", stepId: STEP }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, undo: "undone" });
    expect(store.undone).toHaveBeenCalledWith(STEP, "undone", expect.any(Date));
  });

  it("refuses a step that is not a change of the person's here, and a body that is not a tap", async () => {
    signedIn({ "rahat_steps.select": { data: null, error: null } });
    const gone = await undo(post("undo", { school: "dev-school", stepId: STEP }));
    expect(gone.status).toBe(404);
    expect(await gone.json()).toEqual({ ok: false, error: CARD_WORDS.refused.gone });
    expect((await undo(post("undo", { school: "dev-school", stepId: "step-9" }))).status).toBe(400);
  });
});
