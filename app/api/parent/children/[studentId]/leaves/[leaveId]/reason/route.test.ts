import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession } = vi.hoisted(() => ({ mockResolveApiSession: vi.fn() }));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));

import { POST } from "./route";

/**
 * A parent giving the reason of a leave told on its first day without one
 * (docs/children-leave.md; the owner, 22 November 2026), with the session
 * and the database mocked: the checks before anything is asked, the leave
 * must be one of this child's as the parent reads them, what
 * give_child_leave_reason() is asked, and the refusals in words.
 */

const CHILD = "11111111-2222-4333-8444-555555555555";
const LEAVE = "00000000-0000-4000-8000-0000000000cc";
const OTHER = "00000000-0000-4000-8000-0000000000dd";
const NOW = new Date("2026-11-21T06:00:00Z");

function signedIn(over: MockResponses = {}) {
  const userId = `p-${Math.random()}`;
  const supabase = createMockSupabase({
    user: { id: userId },
    responses: {
      "students.select": { data: { full_name: "Aarav Mehta" } },
      "rpc.parent_child_leaves": { data: [{ id: LEAVE }] },
      "rpc.give_child_leave_reason": { data: null },
      ...over,
    },
  });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}

const at = (leaveId = LEAVE, studentId = CHILD) => ({ params: Promise.resolve({ studentId, leaveId }) });
const post = (body: unknown) =>
  new Request(`http://localhost/api/parent/children/${CHILD}/leaves/${LEAVE}/reason`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const GIVEN = { reason: "unwell", words: " Fever since last night " };
const GONE = { ok: false, error: "That leave isn't there any more." };

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
});

describe("POST /api/parent/children/[studentId]/leaves/[leaveId]/reason", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await POST(post(GIVEN), at())).status).toBe(401);
  });

  it("gives the reason, with the words trimmed, private and uncached", async () => {
    const supabase = signedIn();
    const res = await POST(post(GIVEN), at());
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toEqual({ ok: true, id: LEAVE });
    expect(supabase.callsFor("rpc.parent_child_leaves")[0]?.args[0]).toEqual({ stu: CHILD });
    expect(supabase.callsFor("rpc.give_child_leave_reason").map((c) => c.args[0])).toEqual([{ p_leave: LEAVE, p_reason: "unwell", p_note: "Fever since last night" }]);
  });

  it("refuses no reason and Other without words before anything is asked, naming the field", async () => {
    const supabase = signedIn();
    const none = await POST(post({ reason: "" }), at());
    expect(none.status).toBe(400);
    expect(await none.json()).toMatchObject({ ok: false, field: "reason" });
    const other = await POST(post({ reason: "other", words: " " }), at());
    expect(await other.json()).toEqual({ ok: false, error: "Say why, in up to 500 characters.", field: "words" });
    expect(supabase.callsFor("rpc.parent_child_leaves")).toEqual([]);
    expect(supabase.callsFor("rpc.give_child_leave_reason")).toEqual([]);
  });

  it("404s for a leave that is not this child's, a stranger's child and a made-up id, without asking", async () => {
    const supabase = signedIn();
    for (const res of [await POST(post(GIVEN), at(OTHER)), await POST(post(GIVEN), at("soon")), await POST(post(GIVEN), at(LEAVE, "not-an-id"))]) {
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual(GONE);
    }
    signedIn({ "students.select": { data: null } });
    expect((await POST(post(GIVEN), at())).status).toBe(404);
    expect(supabase.callsFor("rpc.give_child_leave_reason")).toEqual([]);
  });

  it("puts the database's refusals into words, naming the child", async () => {
    signedIn({ "rpc.give_child_leave_reason": { error: { code: "22023", hint: "child_leave_reason_given" } } });
    const given = await POST(post(GIVEN), at());
    expect(given.status).toBe(409);
    expect(await given.json()).toEqual({ ok: false, error: "The school already has the reason for Aarav's leave.", field: null });
    signedIn({ "rpc.give_child_leave_reason": { error: { code: "22023", hint: "child_leave_taken_back" } } });
    expect(await (await POST(post(GIVEN), at())).json()).toEqual({ ok: false, error: "That leave was taken back, so it needs no reason.", field: null });
    signedIn({ "rpc.give_child_leave_reason": { error: { code: "42501", hint: "child_leave_unknown" } } });
    expect((await POST(post(GIVEN), at())).status).toBe(404);
  });

  it("502s when a read or the write fails for another reason", async () => {
    signedIn({ "rpc.parent_child_leaves": { error: { message: "down" } } });
    expect((await POST(post(GIVEN), at())).status).toBe(502);
    signedIn({ "rpc.give_child_leave_reason": { error: { code: "XX000", message: "boom" } } });
    const res = await POST(post(GIVEN), at());
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ ok: false, error: "Couldn't load right now. Try again in a moment." });
  });
});
