import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession } = vi.hoisted(() => ({
  mockResolveApiSession: vi.fn(),
}));
vi.mock("@/lib/supabase/api-session", () => ({
  resolveApiSession: mockResolveApiSession,
}));

import { GET } from "./route";

const STUDENT = "11111111-2222-3333-4444-555555555555";
const OTHER_STUDENT = "99999999-8888-7777-6666-555555555555";
const RPC = "rpc.family_medical_visits";
const OWN = { "rpc.parent_children_display": { data: [{ student_id: STUDENT, school_id: "s1", school_name: "Dev School", class_label: "4-A" }] } };

/** Aarav's headache, as the database answers it. */
function row(over: Record<string, unknown> = {}) {
  return {
    id: "v1",
    came_at: "2026-12-22T05:10:00+00:00",
    reason: "headache",
    details: null,
    given: "Water and rest",
    outcome: "back_to_class",
    left_at: "2026-12-22T05:25:00+00:00",
    written_by_name: "Ms Joseph",
    reason_kept_back: false,
    in_error_at: null,
    ...over,
  };
}

function signedIn(responses: MockResponses = {}, userId = `p-${Math.random()}`) {
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "bearer" });
  return supabase;
}

function req(): Request {
  return new Request(`http://localhost/api/parent/children/${STUDENT}/medical-visits`);
}

function params(studentId: string) {
  return { params: Promise.resolve({ studentId }) };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("GET /api/parent/children/[studentId]/medical-visits", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    const res = await GET(req(), params(STUDENT));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ ok: false, error: "Sign in again." });
  });

  it("gives Aarav's mother his visits in the function's order, and only the named fields, whatever the function returns", async () => {
    signedIn({ ...OWN, [RPC]: { data: [row(), row({ id: "v2", reason: null, given: null, outcome: "sent_home", reason_kept_back: true, written_by_staff_id: "st1", told_family: false })] } });

    const res = await GET(req(), params(STUDENT));

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    const headache = {
      id: "v1",
      cameAt: "2026-12-22T05:10:00+00:00",
      reason: "headache",
      details: null,
      given: "Water and rest",
      outcome: "back_to_class",
      leftAt: "2026-12-22T05:25:00+00:00",
      writtenBy: "Ms Joseph",
      reasonKeptBack: false,
      inErrorAt: null,
    };
    expect(await res.json()).toEqual({
      ok: true,
      visits: [headache, { ...headache, id: "v2", reason: null, given: null, outcome: "sent_home", reasonKeptBack: true }],
    });
  });

  it("answers 200 with nothing for the caller's own child who never went", async () => {
    signedIn({ ...OWN, [RPC]: { data: [] } });

    const res = await GET(req(), params(STUDENT));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, visits: [] });
  });

  it("404s — never 403, never an empty list — for a child not on the caller's list, staff included", async () => {
    // A member of staff reads every child's row of their school, so only the
    // caller's own list tells a family's child from anyone else's (#202).
    signedIn({ ...OWN, [RPC]: { data: [] } });

    const res = await GET(req(), params(OTHER_STUDENT));

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ ok: false, error: "That child isn't on your list." });
  });

  it("answers a malformed id exactly as it answers a stranger's, and never queries", async () => {
    const supabase = signedIn();

    const res = await GET(req(), params("not-a-uuid"));

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ ok: false, error: "That child isn't on your list." });
    expect(supabase.callsFor(RPC)).toHaveLength(0);
    expect(supabase.callsFor("rpc.parent_children_display")).toHaveLength(0);
  });

  it("asks the function about the requested child", async () => {
    const supabase = signedIn({ ...OWN, [RPC]: { data: [] } });

    await GET(req(), params(STUDENT));

    expect(supabase.callsFor(RPC)).toEqual([
      expect.objectContaining({ method: "rpc", args: [{ p_student: STUDENT }] }),
    ]);
  });

  it("says a failed read is a failure, never an empty list", async () => {
    signedIn({ ...OWN, [RPC]: { data: null, error: { message: "boom" } } });

    const res = await GET(req(), params(STUDENT));

    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ ok: false, error: "Couldn't load right now. Try again in a moment." });
  });
});
