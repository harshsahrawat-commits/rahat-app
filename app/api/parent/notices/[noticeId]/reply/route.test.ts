import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession } = vi.hoisted(() => ({
  mockResolveApiSession: vi.fn(),
}));
vi.mock("@/lib/supabase/api-session", () => ({
  resolveApiSession: mockResolveApiSession,
}));

import { POST } from "./route";

const NOTICE = "dddddddd-0000-4000-8000-000000000001";
const RIYA = "11111111-2222-3333-4444-555555555555";

const MINE: MockResponses = {
  "rpc.parent_notices": {
    data: [{ notice_id: NOTICE, student_id: RIYA, school_id: "s", asks_reply: true, reply_text: null }],
  },
};

function signedIn(responses: MockResponses = {}, userId = `p-${Math.random()}`) {
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}

const req = (body: unknown) =>
  new Request(`http://localhost/api/parent/notices/${NOTICE}/reply`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
const params = (noticeId: string) => ({ params: Promise.resolve({ noticeId }) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("POST /api/parent/notices/[noticeId]/reply", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await POST(req({ text: "Yes" }), params(NOTICE))).status).toBe(401);
  });

  it("sends the trimmed reply for the child the notice reached in the family", async () => {
    const supabase = signedIn({ ...MINE, "rpc.reply_to_notice": { data: null } });
    const res = await POST(req({ text: "  We'll come.  " }), params(NOTICE));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.reply_to_notice").map((c) => c.args[0])).toEqual([
      { p_notice_id: NOTICE, p_student_id: RIYA, p_text: "We'll come." },
    ]);
  });

  it("asks for words, and no more than 1,000, before asking the database", async () => {
    const supabase = signedIn(MINE);
    const empty = await POST(req({ text: "   " }), params(NOTICE));
    expect(empty.status).toBe(400);
    expect(await empty.json()).toEqual({ ok: false, error: "Write your reply first." });
    const long = await POST(req({ text: "a".repeat(1001) }), params(NOTICE));
    expect(await long.json()).toEqual({ ok: false, error: "A reply can be up to 1,000 characters." });
    expect(supabase.callsFor("rpc.reply_to_notice")).toEqual([]);
  });

  it("answers a notice that isn't the family's, and a malformed id, with the same 404", async () => {
    signedIn({ "rpc.parent_notices": { data: [] } });
    const res = await POST(req({ text: "Yes" }), params(NOTICE));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ ok: false, error: "That notice wasn't sent to your family." });
    expect((await POST(req({ text: "Yes" }), params("not-an-id"))).status).toBe(404);
  });

  it("says the database's refusals in words", async () => {
    for (const [hint, error] of [
      ["notice_reply_closed", "Replies to this notice have closed."],
      ["notice_already_replied", "Your family has already replied."],
      ["notice_withdrawn", "This notice was withdrawn."],
      // Closed by its sender after its deadline (decision 11, should-have a46).
      ["notice_closed", "This notice was closed, so it no longer takes answers."],
    ]) {
      signedIn({ ...MINE, "rpc.reply_to_notice": { error: { code: "23514", hint, message: "x" } } });
      const res = await POST(req({ text: "Yes" }), params(NOTICE));
      expect(res.status, hint).toBe(409);
      expect(await res.json()).toEqual({ ok: false, error });
    }
  });

  it("is a 502 when a read or the write fails", async () => {
    signedIn({ "rpc.parent_notices": { error: { message: "boom" } } });
    expect((await POST(req({ text: "Yes" }), params(NOTICE))).status).toBe(502);
    signedIn({ ...MINE, "rpc.reply_to_notice": { error: { code: "08006", message: "boom" } } });
    const res = await POST(req({ text: "Yes" }), params(NOTICE));
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ ok: false, error: "Couldn't send that right now. Try again in a moment." });
  });
});
