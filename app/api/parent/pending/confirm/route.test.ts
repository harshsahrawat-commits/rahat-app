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
const STUDENT = "22222222-2222-2222-2222-222222222222";

/** The one refusal this endpoint has. It must be identical for a child that
 *  isn't the caller's, one that is already confirmed, one that was denied, and
 *  an id that never existed — anything else is an existence oracle. */
const REFUSAL = "That child isn't waiting for your confirmation.";

function signedIn(responses: MockResponses = {}, userId = `p-${Math.random()}`) {
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "bearer" });
  return supabase;
}

function req(body: unknown): Request {
  return new Request("http://localhost/api/parent/pending/confirm", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("POST /api/parent/pending/confirm", () => {
  it("401s when signed out and never touches the database", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    const res = await POST(req({ schoolId: SCHOOL, studentId: STUDENT }));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ ok: false, error: "Sign in again." });
  });

  it("confirms through the function and answers plainly", async () => {
    const supabase = signedIn({ "rpc.parent_confirm_child": { data: true } });

    const res = await POST(req({ schoolId: SCHOOL, studentId: STUDENT }));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    const rpc = supabase.callsFor("rpc.parent_confirm_child");
    expect(rpc).toHaveLength(1);
    expect(rpc[0]!.args).toEqual([{ sch: SCHOOL, stu: STUDENT }]);
  });

  it("404s — never 403 — when the function says there is nothing pending", async () => {
    // false covers a child the caller doesn't guard, one already confirmed, one
    // already denied and an id that never existed. The endpoint must not be
    // able to tell them apart either.
    signedIn({ "rpc.parent_confirm_child": { data: false } });

    const res = await POST(req({ schoolId: SCHOOL, studentId: STUDENT }));

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ ok: false, error: REFUSAL });
  });

  it("answers a malformed id exactly as it answers a stranger's, and never calls the function", async () => {
    for (const body of [
      { schoolId: "not-a-uuid", studentId: STUDENT },
      { schoolId: SCHOOL, studentId: "not-a-uuid" },
      { schoolId: SCHOOL },
      {},
      { schoolId: 42, studentId: STUDENT },
    ]) {
      const supabase = signedIn({ "rpc.parent_confirm_child": { data: true } });
      const res = await POST(req(body));
      expect(res.status, JSON.stringify(body)).toBe(404);
      expect(await res.json()).toEqual({ ok: false, error: REFUSAL });
      expect(supabase.callsFor("rpc.parent_confirm_child")).toHaveLength(0);
    }
  });

  it("answers an unparseable body the same way", async () => {
    const supabase = signedIn({ "rpc.parent_confirm_child": { data: true } });
    const res = await POST(req("{ not json"));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ ok: false, error: REFUSAL });
    expect(supabase.callsFor("rpc.parent_confirm_child")).toHaveLength(0);
  });

  it("502s with calm microcopy when the write fails", async () => {
    signedIn({ "rpc.parent_confirm_child": { error: { message: "boom" } } });
    const res = await POST(req({ schoolId: SCHOOL, studentId: STUDENT }));
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({
      ok: false,
      error: "Couldn't save that right now. Try again in a moment.",
    });
  });

  it("marks every response private and uncacheable", async () => {
    signedIn({ "rpc.parent_confirm_child": { data: true } });
    const res = await POST(req({ schoolId: SCHOOL, studentId: STUDENT }));
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("429s with a Retry-After once the per-user limit is spent", async () => {
    const userId = "rate-limited-confirm";
    let res = new Response();
    // 20 calls a minute per user; the 21st must be refused.
    for (let i = 0; i < 21; i++) {
      signedIn({ "rpc.parent_confirm_child": { data: true } }, userId);
      res = await POST(req({ schoolId: SCHOOL, studentId: STUDENT }));
    }
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect(await res.json()).toEqual({
      ok: false,
      error: "Too many at once. Wait a moment.",
    });
  });
});
