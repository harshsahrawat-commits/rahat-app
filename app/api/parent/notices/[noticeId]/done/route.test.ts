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

function signedIn(responses: MockResponses = {}, userId = `p-${Math.random()}`) {
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}

const req = () => new Request(`http://localhost/api/parent/notices/${NOTICE}/done`, { method: "POST" });
const params = (noticeId: string) => ({ params: Promise.resolve({ noticeId }) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("POST /api/parent/notices/[noticeId]/done", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await POST(req(), params(NOTICE))).status).toBe(401);
  });

  it("marks it for the whole family, naming no child", async () => {
    const supabase = signedIn({ "rpc.mark_notice_done": { data: 2 } });
    const res = await POST(req(), params(NOTICE));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.mark_notice_done").map((c) => c.args[0])).toEqual([{ p_notice_id: NOTICE }]);
  });

  it("is no error when nothing was left to mark", async () => {
    signedIn({ "rpc.mark_notice_done": { data: 0 } });
    expect((await POST(req(), params(NOTICE))).status).toBe(200);
  });

  it("answers a malformed id like a stranger's, without asking the database", async () => {
    const supabase = signedIn();
    const res = await POST(req(), params("not-an-id"));
    expect(res.status).toBe(404);
    expect(supabase.callsFor("rpc.mark_notice_done")).toEqual([]);
  });

  // Decision 11: closed by its sender after its deadline (should-have a46), it takes no more presses.
  it("tells the parent a notice its sender closed meanwhile no longer takes Done", async () => {
    signedIn({ "rpc.mark_notice_done": { error: { code: "23514", hint: "notice_closed", message: "x" } } });
    const res = await POST(req(), params(NOTICE));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ ok: false, error: "This notice was closed, so it no longer takes answers." });
  });

  it("is a 502 when the write fails", async () => {
    signedIn({ "rpc.mark_notice_done": { error: { message: "boom" } } });
    const res = await POST(req(), params(NOTICE));
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ ok: false, error: "Couldn't save that right now. Try again in a moment." });
  });
});
