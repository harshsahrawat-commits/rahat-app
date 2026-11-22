import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession } = vi.hoisted(() => ({ mockResolveApiSession: vi.fn() }));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));

import { POST } from "./route";

/**
 * A parent taking back a leave of their child, or saying the child is back
 * (docs/children-leave.md), with the session and the database mocked: the
 * leave must be one of this child's as the parent reads them, what
 * withdraw_child_leave() is asked, and the refusals in words.
 */

const CHILD = "11111111-2222-4333-8444-555555555555";
const LEAVE = "00000000-0000-4000-8000-0000000000cc";
const OTHER = "00000000-0000-4000-8000-0000000000dd";
const NOW = new Date("2026-11-21T04:00:00Z");

function signedIn(over: MockResponses = {}) {
  const userId = `p-${Math.random()}`;
  const supabase = createMockSupabase({
    user: { id: userId },
    responses: { "rpc.parent_child_leaves": { data: [{ id: LEAVE }] }, "rpc.withdraw_child_leave": { data: null }, ...over },
  });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}

const at = (leaveId = LEAVE, studentId = CHILD) => ({ params: Promise.resolve({ studentId, leaveId }) });
const post = (body: unknown = {}) =>
  new Request(`http://localhost/api/parent/children/${CHILD}/leaves/${LEAVE}/back`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const GONE = { ok: false, error: "That leave isn't there any more." };

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
});

describe("POST /api/parent/children/[studentId]/leaves/[leaveId]/back", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await POST(post(), at())).status).toBe(401);
  });

  it("takes back as much as it still can when no day is given", async () => {
    const supabase = signedIn();
    const res = await POST(post(), at());
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.parent_child_leaves")[0]?.args[0]).toEqual({ stu: CHILD });
    expect(supabase.callsFor("rpc.withdraw_child_leave").map((c) => c.args[0])).toEqual([{ p_leave: LEAVE }]);
  });

  it("says the child is back from a day, today at the earliest", async () => {
    const supabase = signedIn();
    expect((await POST(post({ backOn: "2026-11-22" }), at())).status).toBe(200);
    expect(supabase.callsFor("rpc.withdraw_child_leave")[0]?.args[0]).toEqual({ p_leave: LEAVE, p_back_on: "2026-11-22" });
    for (const backOn of ["2026-11-20", "tomorrow", 5]) {
      const res = await POST(post({ backOn }), at());
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ ok: false, error: "Choose a day from today to the leave's last day." });
    }
    expect(supabase.callsFor("rpc.withdraw_child_leave")).toHaveLength(1);
  });

  it("404s for a leave that is not this child's, a stranger's child and a made-up id, without asking to take it back", async () => {
    const supabase = signedIn();
    for (const res of [await POST(post(), at(OTHER)), await POST(post(), at("soon")), await POST(post(), at(LEAVE, "not-an-id"))]) {
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual(GONE);
    }
    signedIn({ "rpc.parent_child_leaves": { data: [] } });
    expect((await POST(post(), at())).status).toBe(404);
    expect(supabase.callsFor("rpc.withdraw_child_leave")).toEqual([]);
  });

  it("puts the database's refusals into words", async () => {
    signedIn({ "rpc.withdraw_child_leave": { error: { code: "22023", hint: "child_leave_over" } } });
    const over = await POST(post(), at());
    expect(over.status).toBe(409);
    expect(await over.json()).toEqual({ ok: false, error: "That leave is over, so there's nothing to take back." });
    signedIn({ "rpc.withdraw_child_leave": { error: { code: "42501", hint: "child_leave_unknown" } } });
    const unknown = await POST(post(), at());
    expect(unknown.status).toBe(404);
    expect(await unknown.json()).toEqual(GONE);
  });

  it("502s when the read or the taking back fails for another reason", async () => {
    signedIn({ "rpc.parent_child_leaves": { error: { message: "down" } } });
    expect((await POST(post(), at())).status).toBe(502);
    signedIn({ "rpc.withdraw_child_leave": { error: { code: "XX000", message: "boom" } } });
    const res = await POST(post(), at());
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ ok: false, error: "Couldn't load right now. Try again in a moment." });
  });
});
