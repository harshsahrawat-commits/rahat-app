import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * A parent's Feedback and ideas, with the session mocked. Who may send where,
 * the key, the limits and who reads it back are the database's rules (proven
 * in the tenant-isolation suite); here: the checks that come first, the calls,
 * and each refusal with its status.
 */

const { mockResolveApiSession } = vi.hoisted(() => ({ mockResolveApiSession: vi.fn() }));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));

import { FEEDBACK_WORDS } from "@/lib/feedback/words";
import { GET, POST } from "./route";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const KEY = id(5);

function signedIn(responses: MockResponses = {}, userId = `p-${Math.random()}`) {
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "bearer" });
  return { supabase, userId };
}

const post = (body: unknown) =>
  new Request("http://localhost/api/parent/feedback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("GET /api/parent/feedback", () => {
  it("401s when signed out, and 400s with no school", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await GET(new Request(`http://localhost/api/parent/feedback?schoolId=${SCHOOL}`))).status).toBe(401);
    signedIn();
    expect((await GET(new Request("http://localhost/api/parent/feedback?schoolId=nope"))).status).toBe(400);
  });

  it("lists what the parent sent there from the parent side, newest first, privately", async () => {
    const rows = [{ id: id(9), words: "Write to any teacher", sent_at: "2026-11-28T05:00:00Z" }];
    const { supabase, userId } = signedIn({ "feedback_to_rahat.select": { data: rows } });
    const res = await GET(new Request(`http://localhost/api/parent/feedback?schoolId=${SCHOOL}`));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toEqual({ ok: true, sent: rows });
    const eqs = supabase.callsFor("feedback_to_rahat").filter((c) => c.method === "eq").map((c) => c.args);
    expect(eqs).toEqual(expect.arrayContaining([
      ["school_id", SCHOOL],
      ["written_by", userId],
      ["side", "parent"],
    ]));
  });

  it("gives a piece the picture that went with it, where it opens and until when, and asks for no picture on an empty list", async () => {
    const rows = [
      { id: id(9), words: "This button confuses me", sent_at: "2026-12-22T05:00:00Z" },
      { id: id(8), words: "Write to any teacher", sent_at: "2026-11-28T05:00:00Z" },
    ];
    const { supabase } = signedIn({
      "feedback_to_rahat.select": { data: rows },
      "rpc.feedback_pictures_to_open": { data: [{ feedback_id: id(9), storage_path: "never/told/here.jpg", last_day: "2027-03-21" }] },
    });
    const res = await GET(new Request(`http://localhost/api/parent/feedback?schoolId=${SCHOOL}`));
    expect(await res.json()).toEqual({
      ok: true,
      sent: [{ ...rows[0], picture: { href: `/api/feedback/picture/${id(9)}`, until: "Kept until 21 March 2027" } }, rows[1]],
    });
    expect(supabase.callsFor("rpc.feedback_pictures_to_open")[0]!.args[0]).toEqual({ p_pieces: [id(9), id(8)] });

    const none = signedIn({ "feedback_to_rahat.select": { data: [] } });
    await GET(new Request(`http://localhost/api/parent/feedback?schoolId=${SCHOOL}`));
    expect(none.supabase.callsFor("rpc.feedback_pictures_to_open")).toEqual([]);
  });

  it("a failed read of the pictures is a 502, never \"no picture\"", async () => {
    signedIn({
      "feedback_to_rahat.select": { data: [{ id: id(9), words: "Hello", sent_at: "2026-12-22T05:00:00Z" }] },
      "rpc.feedback_pictures_to_open": { data: null, error: { code: "08006", message: "down" } },
    });
    expect((await GET(new Request(`http://localhost/api/parent/feedback?schoolId=${SCHOOL}`))).status).toBe(502);
  });

  it("a failed read is a 502, never an empty list", async () => {
    signedIn({ "feedback_to_rahat.select": { data: null, error: { code: "08006", message: "down" } } });
    const res = await GET(new Request(`http://localhost/api/parent/feedback?schoolId=${SCHOOL}`));
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ ok: false, error: FEEDBACK_WORDS.errors.failed });
  });
});

describe("POST /api/parent/feedback", () => {
  it("sends the trimmed words from the parent side with the screen's key", async () => {
    const { supabase } = signedIn({ "rpc.send_feedback": { data: id(9) } });
    const res = await POST(post({ schoolId: SCHOOL, key: KEY, words: "  Write to any teacher.  " }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.send_feedback")[0]!.args[0]).toEqual({ p_school: SCHOOL, p_side: "parent", p_words: "Write to any teacher.", p_key: KEY });
  });

  it("asks nobody for no school, no key, nothing to send or too many words", async () => {
    const { supabase } = signedIn();
    for (const [body, error] of [
      [{ key: KEY, words: "An idea" }, FEEDBACK_WORDS.errors.failed],
      [{ schoolId: SCHOOL, words: "An idea" }, FEEDBACK_WORDS.errors.failed],
      [{ schoolId: SCHOOL, key: KEY, words: "  " }, FEEDBACK_WORDS.errors.empty],
      [{ schoolId: SCHOOL, key: KEY, words: "x".repeat(4001) }, FEEDBACK_WORDS.errors.tooLong],
    ] as const) {
      const res = await POST(post(body));
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ ok: false, error });
    }
    expect(supabase.callsFor("rpc.send_feedback")).toEqual([]);
  });

  it("puts the database's refusals into words with their status", async () => {
    signedIn({ "rpc.send_feedback": { data: null, error: { code: "42501", hint: "feedback_not_member", message: "no" } } });
    let res = await POST(post({ schoolId: SCHOOL, key: KEY, words: "An idea" }));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ ok: false, error: FEEDBACK_WORDS.errors.notMember });

    signedIn({ "rpc.send_feedback": { data: null, error: { code: "23514", hint: "feedback_too_many", message: "twenty" } } });
    res = await POST(post({ schoolId: SCHOOL, key: KEY, words: "An idea" }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, error: FEEDBACK_WORDS.errors.tooMany });
    expect(console.error).not.toHaveBeenCalled();

    signedIn({ "rpc.send_feedback": { data: null, error: { code: "08006", message: "down" } } });
    res = await POST(post({ schoolId: SCHOOL, key: KEY, words: "An idea" }));
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ ok: false, error: FEEDBACK_WORDS.errors.failed });
  });
});
