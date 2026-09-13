import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

// The session resolver is exercised on its own in lib/supabase/api-session.test.ts;
// here it is mocked so these cases test the HANDLER — the auth gate, the rate
// limit, the shape of the query, the payload, and the cache header.
const { mockResolveApiSession } = vi.hoisted(() => ({
  mockResolveApiSession: vi.fn(),
}));
vi.mock("@/lib/supabase/api-session", () => ({
  resolveApiSession: mockResolveApiSession,
}));

import { GET } from "./route";

const SCHOOL = "school-1";

function row(over: Record<string, unknown> = {}) {
  return {
    id: "stu-1",
    full_name: "Meera Iyer",
    school_id: SCHOOL,
    verified_at: null,
    ...over,
  };
}

/** One row of the display projection (migration 20260805130000). */
function label(over: Record<string, unknown> = {}) {
  return {
    student_id: "stu-1",
    school_id: SCHOOL,
    school_name: "Sunrise Public School",
    class_label: "Class 4",
    ...over,
  };
}

/** Sign a parent in with a mocked RLS client. Each test gets its own user id so
 *  the module-level rate limiter (which persists across cases in this file)
 *  doesn't bleed between them. */
function signedIn(responses: MockResponses = {}, userId = `p-${Math.random()}`) {
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}

function req(): Request {
  return new Request("http://localhost/api/parent/children");
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("GET /api/parent/children", () => {
  it("401s when signed out and never touches the database", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    const res = await GET(req());
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ ok: false, error: "Sign in again." });
  });

  it("returns the caller's children, shaped for a UI rather than as raw rows", async () => {
    signedIn({
      "students.select": {
        data: [
          row(),
          row({ id: "stu-2", full_name: "Arjun Iyer", verified_at: "2026-07-01T00:00:00Z" }),
        ],
      },
      "rpc.parent_children_display": {
        data: [
          label(),
          // A child between enrolments: no current class, still listed.
          label({ student_id: "stu-2", class_label: null }),
        ],
      },
    });

    const res = await GET(req());

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      children: [
        {
          id: "stu-1",
          fullName: "Meera Iyer",
          schoolId: SCHOOL,
          schoolName: "Sunrise Public School",
          classLabel: "Class 4",
          identityConfirmed: false,
          identityConfirmedAt: null,
        },
        {
          id: "stu-2",
          fullName: "Arjun Iyer",
          schoolId: SCHOOL,
          schoolName: "Sunrise Public School",
          classLabel: null,
          identityConfirmed: true,
          identityConfirmedAt: "2026-07-01T00:00:00Z",
        },
      ],
    });
  });

  it("spans every school the parent is a guardian in", async () => {
    // Two schools in one payload: the row's own school_id travels with it, and
    // nothing in the handler collapses the list to a single school.
    signedIn({
      "students.select": {
        data: [row(), row({ id: "stu-9", school_id: "school-2" })],
      },
      "rpc.parent_children_display": {
        data: [
          label(),
          label({ student_id: "stu-9", school_id: "school-2", school_name: "Grace Academy" }),
        ],
      },
    });

    const res = await GET(req());
    const body = (await res.json()) as {
      children: Array<{ schoolId: string; schoolName: string | null }>;
    };
    expect(body.children.map((c) => c.schoolId)).toEqual([SCHOOL, "school-2"]);
    // The whole point of the projection: two schools, two names, so a switcher
    // showing both children can tell them apart.
    expect(body.children.map((c) => c.schoolName)).toEqual([
      "Sunrise Public School",
      "Grace Academy",
    ]);
  });

  it("applies NO school or guardian filter — RLS is the boundary, not the query", async () => {
    // The absence of a filter is the security-relevant fact here: a hard-coded
    // school would hide a second school's child, and a hand-rolled guardian
    // filter would be a second, drift-prone copy of the policy.
    const supabase = signedIn({ "students.select": { data: [] } });

    await GET(req());

    const methods = supabase.callsFor("students").map((c) => c.method);
    expect(methods).toContain("select");
    expect(methods).not.toContain("eq");
    expect(methods).not.toContain("filter");
  });

  it("hides archived students and orders by name", async () => {
    const supabase = signedIn({ "students.select": { data: [] } });

    await GET(req());

    const calls = supabase.callsFor("students");
    expect(calls).toContainEqual(
      expect.objectContaining({ method: "is", args: ["archived_at", null] }),
    );
    expect(calls).toContainEqual(
      expect.objectContaining({
        method: "order",
        args: ["full_name", { ascending: true }],
      }),
    );
  });

  it("returns an empty list, not an error, for a parent with no children yet", async () => {
    signedIn({ "students.select": { data: null } });
    const res = await GET(req());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, children: [] });
  });

  it("gives an unconfirmed parent an empty list — the gate is the database, not this handler", async () => {
    // Slice 2a's headline, seen from the endpoint: a parent who has followed
    // their invitation but not answered yet holds a real session, and both
    // reads return nothing to them. The handler has no confirmation check in
    // it and must never grow one — `students_select_parent` and
    // `parent_children_display()` (migration 20260806120000) are what refuse,
    // and the real refusal is proven against Postgres in the RLS suite. What
    // this case pins is that zero rows are answered as an empty list rather
    // than an error, so the parent screens can route to the confirmation
    // screen instead of showing a failure.
    const supabase = signedIn({
      "students.select": { data: [] },
      "rpc.parent_children_display": { data: [] },
    });

    const res = await GET(req());

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, children: [] });
    const methods = supabase.callsFor("students").map((c) => c.method);
    expect(methods).not.toContain("eq");
    expect(methods).not.toContain("filter");
  });

  it("502s with calm microcopy when the read fails", async () => {
    signedIn({ "students.select": { error: { message: "boom" } } });
    const res = await GET(req());
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({
      ok: false,
      error: "Couldn't load right now. Try again in a moment.",
    });
  });

  it("502s when the display projection fails rather than serving unlabelled children", async () => {
    // For a family with children at two schools an unlabelled switcher is two
    // identical-looking rows; "couldn't load" is the honest answer.
    signedIn({
      "students.select": { data: [row()] },
      "rpc.parent_children_display": { error: { message: "boom" } },
    });
    const res = await GET(req());
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({
      ok: false,
      error: "Couldn't load right now. Try again in a moment.",
    });
  });

  it("reads the display projection with no arguments — there is nothing to probe with", async () => {
    const supabase = signedIn({ "students.select": { data: [] } });

    await GET(req());

    const rpc = supabase.callsFor("rpc.parent_children_display");
    expect(rpc).toHaveLength(1);
    expect(rpc[0]!.args).toEqual([undefined]);
  });

  it("carries null labels for a child the projection has no row for", async () => {
    // The two reads are separate statements; a child added between them has no
    // label yet. Identity must never depend on the display projection.
    signedIn({
      "students.select": { data: [row()] },
      "rpc.parent_children_display": { data: [] },
    });

    const res = await GET(req());
    const body = (await res.json()) as {
      children: Array<{ fullName: string; schoolName: string | null; classLabel: string | null }>;
    };
    expect(body.children).toEqual([
      expect.objectContaining({
        fullName: "Meera Iyer",
        schoolName: null,
        classLabel: null,
      }),
    ]);
  });

  it("marks every response private and uncacheable", async () => {
    signedIn({ "students.select": { data: [row()] } });
    const res = await GET(req());
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("429s with a Retry-After once the per-user limit is spent", async () => {
    const userId = "rate-limited-parent";
    let res = new Response();
    // The limiter allows 30 calls a minute per user; the 31st must be refused.
    for (let i = 0; i < 31; i++) {
      signedIn({ "students.select": { data: [] } }, userId);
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
