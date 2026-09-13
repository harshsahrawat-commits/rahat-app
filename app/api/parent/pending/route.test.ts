import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

// The session resolver is exercised on its own in lib/supabase/api-session.test.ts;
// here it is mocked so these cases test the HANDLER — the auth gate, the rate
// limit, the shape of the call, the payload, and the cache header.
const { mockResolveApiSession } = vi.hoisted(() => ({
  mockResolveApiSession: vi.fn(),
}));
vi.mock("@/lib/supabase/api-session", () => ({
  resolveApiSession: mockResolveApiSession,
}));

import { GET } from "./route";

const SCHOOL = "11111111-1111-1111-1111-111111111111";
const STUDENT = "22222222-2222-2222-2222-222222222222";

/** One row of the pre-confirmation projection (migration 20260806120000). */
function pending(over: Record<string, unknown> = {}) {
  return {
    school_id: SCHOOL,
    school_name: "Sunrise Public School",
    student_id: STUDENT,
    student_full_name: "Meera Iyer",
    class_label: "Class 4",
    ...over,
  };
}

function signedIn(responses: MockResponses = {}, userId = `p-${Math.random()}`) {
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}

function req(): Request {
  return new Request("http://localhost/api/parent/pending");
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("GET /api/parent/pending", () => {
  it("401s when signed out and never touches the database", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    const res = await GET(req());
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ ok: false, error: "Sign in again." });
  });

  it("returns exactly what the function returns, and not one field more", async () => {
    // The response shape IS the ruling: a school, a child's name and a class.
    // No date of birth at any stage before confirmation, and nothing else the
    // register holds — so this is asserted as an exact object, never a subset.
    signedIn({
      "rpc.parent_pending_confirmations": {
        data: [pending(), pending({ student_id: "33333333-3333-3333-3333-333333333333", student_full_name: "Arjun Iyer", class_label: null })],
      },
    });

    const res = await GET(req());

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      pending: [
        {
          schoolId: SCHOOL,
          schoolName: "Sunrise Public School",
          studentId: STUDENT,
          studentFullName: "Meera Iyer",
          classLabel: "Class 4",
        },
        {
          schoolId: SCHOOL,
          schoolName: "Sunrise Public School",
          studentId: "33333333-3333-3333-3333-333333333333",
          studentFullName: "Arjun Iyer",
          // A child between enrolments has no current class and must still be
          // confirmable.
          classLabel: null,
        },
      ],
    });
  });

  it("calls the function with no arguments — there is nothing to probe with", async () => {
    const supabase = signedIn({ "rpc.parent_pending_confirmations": { data: [] } });

    await GET(req());

    const rpc = supabase.callsFor("rpc.parent_pending_confirmations");
    expect(rpc).toHaveLength(1);
    expect(rpc[0]!.args).toEqual([undefined]);
  });

  it("returns an empty list, not an error, for a parent with nothing waiting", async () => {
    signedIn({ "rpc.parent_pending_confirmations": { data: null } });
    const res = await GET(req());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, pending: [] });
  });

  it("502s with calm microcopy when the read fails", async () => {
    signedIn({ "rpc.parent_pending_confirmations": { error: { message: "boom" } } });
    const res = await GET(req());
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({
      ok: false,
      error: "Couldn't load right now. Try again in a moment.",
    });
  });

  it("marks every response private and uncacheable", async () => {
    signedIn({ "rpc.parent_pending_confirmations": { data: [pending()] } });
    const res = await GET(req());
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("429s with a Retry-After once the per-user limit is spent", async () => {
    const userId = "rate-limited-pending";
    let res = new Response();
    // 30 calls a minute per user; the 31st must be refused.
    for (let i = 0; i < 31; i++) {
      signedIn({ "rpc.parent_pending_confirmations": { data: [] } }, userId);
      res = await GET(req());
    }
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect(await res.json()).toEqual({
      ok: false,
      error: "Too many at once. Wait a moment.",
    });
  });
});
