import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession } = vi.hoisted(() => ({ mockResolveApiSession: vi.fn() }));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));

import { GET, POST } from "./route";

/**
 * A parent reading their child's leaves and telling the school of one
 * (docs/children-leave.md), with the session and the database mocked: what
 * is checked first, what tell_child_leave() is asked, and the refusals in
 * words. Who may tell and read is proven in the tenant-isolation suite.
 */

const SCHOOL = "00000000-0000-4000-8000-000000000001";
const CHILD = "11111111-2222-4333-8444-555555555555";
const KEY = "00000000-0000-4000-8000-0000000000aa";
const LEAVE = "00000000-0000-4000-8000-0000000000cc";
// Thursday 19 November 2026, 6:30 pm in India.
const NOW = new Date("2026-11-19T13:00:00Z");
const TODAY = "2026-11-19";

const ROW = {
  id: LEAVE,
  starts_on: "2026-11-20",
  ends_on: "2026-11-22",
  ends_on_was: null,
  reason: "family",
  note: "A wedding in Jaipur",
  reason_given_at: null,
  reason_given_source: null,
  reason_given_by_name: null,
  reason_note: null,
  source: "family",
  told_by_name: "Sunita Mehta",
  told_by_me: true,
  told_at: "2026-11-19T12:00:00Z",
  withdrawn_at: null,
  shortened_at: null,
  taken_back_source: null,
  taken_back_by_name: null,
};

const responses = (over: MockResponses = {}): MockResponses => ({
  "students.select": { data: { id: CHILD, school_id: SCHOOL, full_name: "Aarav Mehta" } },
  "rpc.parent_child_leaves": { data: [ROW] },
  "rpc.tell_child_leave": { data: LEAVE },
  ...over,
});

function signedIn(over: MockResponses = {}) {
  const userId = `p-${Math.random()}`;
  const supabase = createMockSupabase({ user: { id: userId }, responses: responses(over) });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}

const at = (studentId = CHILD) => ({ params: Promise.resolve({ studentId }) });
const get = () => new Request(`http://localhost/api/parent/children/${CHILD}/leaves`);
const post = (body: unknown) =>
  new Request(`http://localhost/api/parent/children/${CHILD}/leaves`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const telling = { requestKey: KEY, startsOn: "2026-11-20", endsOn: "2026-11-22", reason: "family", words: "  A wedding in Jaipur " };

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
});

describe("GET /api/parent/children/[studentId]/leaves", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await GET(get(), at())).status).toBe(401);
  });

  it("answers the child's leaves and today, private and uncached", async () => {
    const supabase = signedIn();
    const res = await GET(get(), at());
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toEqual({
      ok: true,
      today: TODAY,
      leaves: [
        {
          id: LEAVE,
          startsOn: "2026-11-20",
          endsOn: "2026-11-22",
          endsOnWas: null,
          reason: "family",
          note: "A wedding in Jaipur",
          reasonGivenAt: null,
          reasonGivenSource: null,
          reasonGivenByName: null,
          reasonNote: null,
          source: "family",
          toldByName: "Sunita Mehta",
          toldByMe: true,
          toldAt: "2026-11-19T12:00:00Z",
          withdrawnAt: null,
          shortenedAt: null,
          takenBackSource: null,
          takenBackByName: null,
        },
      ],
    });
    expect(supabase.callsFor("rpc.parent_child_leaves")[0]?.args[0]).toEqual({ stu: CHILD });
  });

  it("404s for a child who is not the parent's and for a made-up id, in the same words, never an empty list", async () => {
    signedIn({ "students.select": { data: null }, "rpc.parent_child_leaves": { data: [] } });
    const stranger = await GET(get(), at());
    expect(stranger.status).toBe(404);
    expect(await stranger.json()).toEqual({ ok: false, error: "That child isn't on your list." });
    const supabase = signedIn();
    const madeUp = await GET(get(), at("not-an-id"));
    expect(madeUp.status).toBe(404);
    expect(await madeUp.json()).toEqual({ ok: false, error: "That child isn't on your list." });
    expect(supabase.calls).toEqual([]);
  });

  it("answers a child with no leave yet with an empty list", async () => {
    signedIn({ "rpc.parent_child_leaves": { data: [] } });
    expect(await (await GET(get(), at())).json()).toEqual({ ok: true, today: TODAY, leaves: [] });
  });

  it("502s when a read fails, never an empty list", async () => {
    signedIn({ "rpc.parent_child_leaves": { error: { message: "down" } } });
    const res = await GET(get(), at());
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ ok: false, error: "Couldn't load right now. Try again in a moment." });
  });
});

describe("POST /api/parent/children/[studentId]/leaves", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await POST(post(telling), at())).status).toBe(401);
  });

  it("tells the school, with the child's school from the child's own row and the words trimmed", async () => {
    const supabase = signedIn();
    const res = await POST(post(telling), at());
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toEqual({ ok: true, id: LEAVE });
    expect(supabase.callsFor("rpc.tell_child_leave").map((c) => c.args[0])).toEqual([
      { p_school: SCHOOL, p_student: CHILD, p_starts: "2026-11-20", p_ends: "2026-11-22", p_reason: "family", p_note: "A wedding in Jaipur", p_key: KEY },
    ]);
  });

  it("tells a leave of today alone with no words", async () => {
    const supabase = signedIn();
    expect((await POST(post({ requestKey: KEY, startsOn: TODAY, endsOn: TODAY, reason: "unwell" }), at())).status).toBe(200);
    expect(supabase.callsFor("rpc.tell_child_leave")[0]?.args[0]).toMatchObject({ p_starts: TODAY, p_ends: TODAY, p_reason: "unwell", p_note: null });
  });

  it("tells a leave that starts today without its reason, which follows later", async () => {
    const supabase = signedIn();
    expect((await POST(post({ requestKey: KEY, startsOn: TODAY, endsOn: TODAY, reason: null }), at())).status).toBe(200);
    expect(supabase.callsFor("rpc.tell_child_leave")[0]?.args[0]).toMatchObject({ p_starts: TODAY, p_reason: null, p_note: null });
  });

  it("refuses the days, the reason and the words before the database is asked, naming the field", async () => {
    const supabase = signedIn();
    const cases: Array<[Record<string, unknown>, string, string]> = [
      [{ startsOn: "2026-11-18" }, "Choose days from today on, with the last day on or after the first.", "startsOn"],
      [{ endsOn: "2026-11-19" }, "Choose days from today on, with the last day on or after the first.", "endsOn"],
      [{ reason: "present" }, "Choose a reason. Only a leave that starts today can have its reason told later.", "reason"],
      // A leave told ahead needs its reason (the owner, 22 November 2026).
      [{ reason: null }, "Choose a reason. Only a leave that starts today can have its reason told later.", "reason"],
      [{ reason: "other", words: " " }, "Say why, in up to 500 characters.", "words"],
      [{ words: "x".repeat(501) }, "Keep it to 500 characters.", "words"],
    ];
    for (const [over, error, field] of cases) {
      const res = await POST(post({ ...telling, ...over }), at());
      expect(res.status, error).toBe(400);
      expect(await res.json()).toEqual({ ok: false, error, field });
    }
    expect(supabase.callsFor("rpc.tell_child_leave")).toEqual([]);
  });

  it("refuses a telling with no key, and a child who is not the parent's as a 404", async () => {
    signedIn();
    expect((await POST(post({ ...telling, requestKey: "soon" }), at())).status).toBe(400);
    const supabase = signedIn({ "students.select": { data: null } });
    const res = await POST(post(telling), at());
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ ok: false, error: "That child isn't on your list." });
    expect(supabase.callsFor("rpc.tell_child_leave")).toEqual([]);
  });

  it("puts the database's refusals into words, by the child's first name", async () => {
    signedIn({ "rpc.tell_child_leave": { error: { code: "23P01", hint: "child_leave_overlap", message: "the school already holds a leave" } } });
    const overlap = await POST(post(telling), at());
    expect(overlap.status).toBe(409);
    expect(await overlap.json()).toEqual({
      ok: false,
      error: "The school already holds a leave for Aarav on some of those days. Take that one back first, or choose other days.",
      field: "startsOn",
    });
    signedIn({ "rpc.tell_child_leave": { error: { code: "22023", hint: "child_leave_not_at_school" } } });
    expect((await (await POST(post(telling), at())).json()).error).toBe("Aarav isn't on the school's roll for all of those days.");
    signedIn({ "rpc.tell_child_leave": { error: { code: "42501", hint: "child_leave_not_yours" } } });
    const notMine = await POST(post(telling), at());
    expect(notMine.status).toBe(404);
    expect(await notMine.json()).toEqual({ ok: false, error: "That child isn't on your list." });
  });

  it("502s on anything else the database says, and says to try again", async () => {
    signedIn({ "rpc.tell_child_leave": { error: { code: "XX000", message: "boom" } } });
    const res = await POST(post(telling), at());
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ ok: false, error: "Couldn't load right now. Try again in a moment." });
  });
});
