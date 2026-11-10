import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession } = vi.hoisted(() => ({
  mockResolveApiSession: vi.fn(),
}));
vi.mock("@/lib/supabase/api-session", () => ({
  resolveApiSession: mockResolveApiSession,
}));

import { POST } from "./route";

const SCHOOL = "11111111-1111-1111-1111-111111111111";

/** The single answer a denial ever gives. Identical whether links were stamped
 *  or there were none — the endpoint never reveals whether this family exists
 *  at that school. */
const MESSAGE = "Done. Nothing about this family is visible to you. The school's office will see your answer and check the email they hold.";

function signedIn(responses: MockResponses = {}, userId = `p-${Math.random()}`) {
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}

function req(body: unknown): Request {
  return new Request("http://localhost/api/parent/pending/deny", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("POST /api/parent/pending/deny", () => {
  it("401s when signed out and never touches the database", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    const res = await POST(req({ schoolId: SCHOOL }));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ ok: false, error: "Sign in again." });
  });

  it("denies through the function and tells the parent what happens next", async () => {
    const supabase = signedIn({ "rpc.parent_deny_links": { data: true } });

    const res = await POST(req({ schoolId: SCHOOL }));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, message: MESSAGE });
    const rpc = supabase.callsFor("rpc.parent_deny_links");
    expect(rpc).toHaveLength(1);
    expect(rpc[0]!.args).toEqual([{ sch: SCHOOL }]);
  });

  it("answers identically when there was nothing to deny", async () => {
    // Quiet-idempotent by design: a second tap, a stale tab and a school the
    // caller has no connection to all look the same on the wire, so a denial
    // can never be used to ask whether a family exists at a school.
    signedIn({ "rpc.parent_deny_links": { data: false } });

    const res = await POST(req({ schoolId: SCHOOL }));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, message: MESSAGE });
  });

  it("answers a malformed or missing school id the same way, and never calls the function", async () => {
    for (const body of [{ schoolId: "not-a-uuid" }, {}, { schoolId: 42 }]) {
      const supabase = signedIn({ "rpc.parent_deny_links": { data: true } });
      const res = await POST(req(body));
      expect(res.status, JSON.stringify(body)).toBe(200);
      expect(await res.json()).toEqual({ ok: true, message: MESSAGE });
      expect(supabase.callsFor("rpc.parent_deny_links")).toHaveLength(0);
    }
  });

  it("answers an unparseable body the same way", async () => {
    const supabase = signedIn({ "rpc.parent_deny_links": { data: true } });
    const res = await POST(req("{ not json"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, message: MESSAGE });
    expect(supabase.callsFor("rpc.parent_deny_links")).toHaveLength(0);
  });

  it("502s with calm microcopy when the write fails — a failed no is never reported as done", async () => {
    // The one case that must NOT be quiet: if the denial did not land, telling
    // the parent it is done would be a lie.
    signedIn({ "rpc.parent_deny_links": { error: { message: "boom" } } });
    const res = await POST(req({ schoolId: SCHOOL }));
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({
      ok: false,
      error: "Couldn't save that right now. Try again in a moment.",
    });
  });

  it("marks every response private and uncacheable", async () => {
    signedIn({ "rpc.parent_deny_links": { data: true } });
    const res = await POST(req({ schoolId: SCHOOL }));
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("429s with a Retry-After once the per-user limit is spent", async () => {
    const userId = "rate-limited-deny";
    let res = new Response();
    // 10 calls a minute per user; the 11th must be refused.
    for (let i = 0; i < 11; i++) {
      signedIn({ "rpc.parent_deny_links": { data: true } }, userId);
      res = await POST(req({ schoolId: SCHOOL }));
    }
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect(await res.json()).toEqual({
      ok: false,
      error: "Too many at once. Wait a moment.",
    });
  });
});
