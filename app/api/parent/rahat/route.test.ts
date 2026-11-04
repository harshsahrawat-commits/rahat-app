import { beforeEach, describe, expect, it, vi } from "vitest";
import { anthropicAdapter } from "@/lib/agent/adapters/anthropic";
import type { Adapter } from "@/lib/agent/adapters";
import { BAR_WORDS } from "@/lib/agent/bar-words";
import { memoryRecords } from "@/lib/agent/records-in-memory";
import { standInModel, standInRouter } from "@/lib/agent/stand-in";
import { readEvents } from "@/lib/agent/wire";

const { mockParentAsker, mockResolveApiSession } = vi.hoisted(() => ({ mockParentAsker: vi.fn(), mockResolveApiSession: vi.fn() }));
vi.mock("@/lib/agent/ask", () => ({ parentAsker: mockParentAsker }));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));

import { POST } from "./route";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const KEY = "0b7d2c1e-4f5a-4b6c-8d7e-9f0a1b2c3d4e";

function signedIn() {
  const userId = `parent-${Math.random()}`;
  const session = { supabase: {}, user: { id: userId }, via: "cookie" };
  mockResolveApiSession.mockResolvedValue(session);
  const mem = memoryRecords();
  const model = standInModel([{ text: "Aarav Mehta is in 3-A." }]);
  const adapter: Adapter = { ...anthropicAdapter, model: () => model };
  mockParentAsker.mockResolvedValue({
    ok: true,
    asker: { userId, schoolId: SCHOOL, side: "parent", staffId: null },
    deps: {
      records: mem.records,
      briefing: async () => ({ cached: "RULES", person: "You are answering Mrs Neha Mehta, a parent at this school." }),
      adapterFor: () => adapter,
      router: standInRouter("fact").router,
    },
    tools: [],
  });
  return { mem, session, userId };
}

const req = (body: unknown) =>
  new Request("http://localhost/api/parent/rahat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("POST /api/parent/rahat", () => {
  it("streams Rahat's answer to a parent, at a school of their own children, kept on the parent side", async () => {
    const { mem, session, userId } = signedIn();
    const res = await POST(req({ schoolId: SCHOOL, words: "Which Section is Aarav in?", requestKey: KEY, place: "/parent" }));
    expect(res.status).toBe(200);
    const events = [];
    for await (const e of readEvents(res.body!)) events.push(e);
    expect(mockParentAsker).toHaveBeenCalledWith(session, SCHOOL);
    expect(events.at(-1)).toEqual({ type: "end", outcome: "done", notice: null });
    expect(mem.chats[0]).toMatchObject({ userId, schoolId: SCHOOL, side: "parent", place: "/parent" });
    expect(mem.runs[0].owner).toMatchObject({ userId, side: "parent" });
  });

  it("asks a signed-out person to sign in, before reading anything", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    const res = await POST(req({ schoolId: SCHOOL, words: "Hi", requestKey: KEY }));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ ok: false, error: BAR_WORDS.signIn });
    expect(mockParentAsker).not.toHaveBeenCalled();
  });

  it("refuses a school that is not an id, and a question that is not one", async () => {
    signedIn();
    for (const body of [{ words: "Hi", requestKey: KEY }, { schoolId: "dev-school", words: "Hi", requestKey: KEY }, { schoolId: SCHOOL, words: " ", requestKey: KEY }]) {
      expect((await POST(req(body))).status).toBe(400);
    }
    expect(mockParentAsker).not.toHaveBeenCalled();
  });

  it("says so when the parent has no confirmed child at that school, or the school does not answer", async () => {
    signedIn();
    mockParentAsker.mockResolvedValueOnce({ ok: false, refusal: "not_parent" });
    const res = await POST(req({ schoolId: SCHOOL, words: "Hi", requestKey: KEY }));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ ok: false, error: BAR_WORDS.notYourSchool });
    mockParentAsker.mockResolvedValueOnce({ ok: false, refusal: "try_again" });
    expect((await POST(req({ schoolId: SCHOOL, words: "Hi", requestKey: KEY }))).status).toBe(502);
  });
});
