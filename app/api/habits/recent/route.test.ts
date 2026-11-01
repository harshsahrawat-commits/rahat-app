import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession } = vi.hoisted(() => ({
  mockResolveApiSession: vi.fn(),
}));
vi.mock("@/lib/supabase/api-session", () => ({
  resolveApiSession: mockResolveApiSession,
}));

import { POST } from "./route";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const CHILD = "1f0c2a4e-5b6d-4e7f-8a9b-0c1d2e3f4a5b";

function signedIn(responses: MockResponses = {}, userId = `t-${Math.random()}`) {
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}

const req = (body: unknown) =>
  new Request("http://localhost/api/habits/recent", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("POST /api/habits/recent", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await POST(req({ schoolId: SCHOOL, kind: "child", id: CHILD }))).status).toBe(401);
  });

  it("takes the record out of the person's Recent", async () => {
    const supabase = signedIn({ "rpc.remove_from_recent": { data: null, error: null } });
    const res = await POST(req({ schoolId: SCHOOL, kind: "child", id: CHILD }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.remove_from_recent")).toEqual([
      {
        table: "rpc.remove_from_recent",
        method: "rpc",
        args: [{ p_school_id: SCHOOL, p_subject_kind: "child", p_subject_id: CHILD }],
      },
    ]);
  });

  it("400s, and writes nothing, for anything that is not one record of a known kind", async () => {
    const supabase = signedIn();
    for (const body of [
      { schoolId: SCHOOL, kind: "child" },
      { schoolId: SCHOOL, kind: "pupil", id: CHILD },
      { schoolId: "sunrise", kind: "child", id: CHILD },
      { schoolId: SCHOOL, kind: "child", id: "1" },
      "not json",
    ]) {
      expect((await POST(req(body))).status).toBe(400);
    }
    expect(supabase.callsFor("rpc.remove_from_recent")).toEqual([]);
  });

  it("answers 403 for a school the person is not staff of, and 400 for a record not of the school, logging neither", async () => {
    signedIn({ "rpc.remove_from_recent": { data: null, error: { code: "42501", message: "not staff" } } });
    expect((await POST(req({ schoolId: SCHOOL, kind: "child", id: CHILD }))).status).toBe(403);
    signedIn({ "rpc.remove_from_recent": { data: null, error: { code: "23514", message: "not a record" } } });
    expect((await POST(req({ schoolId: SCHOOL, kind: "child", id: CHILD }))).status).toBe(400);
    expect(console.error).not.toHaveBeenCalled();
  });

  it("answers 502 and logs any other failure, never caching the answer", async () => {
    signedIn({ "rpc.remove_from_recent": { data: null, error: { code: "57014", message: "timeout" } } });
    const res = await POST(req({ schoolId: SCHOOL, kind: "child", id: CHILD }));
    expect(res.status).toBe(502);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(console.error).toHaveBeenCalled();
  });

  it("429s after 30 removals in a minute from one person", async () => {
    signedIn({ "rpc.remove_from_recent": { data: null, error: null } }, "busy-person");
    for (let i = 0; i < 30; i++) {
      expect((await POST(req({ schoolId: SCHOOL, kind: "child", id: CHILD }))).status).toBe(200);
    }
    const res = await POST(req({ schoolId: SCHOOL, kind: "child", id: CHILD }));
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBeTruthy();
  });
});
