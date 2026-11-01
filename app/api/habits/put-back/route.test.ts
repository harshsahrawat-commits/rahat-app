import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession } = vi.hoisted(() => ({
  mockResolveApiSession: vi.fn(),
}));
vi.mock("@/lib/supabase/api-session", () => ({
  resolveApiSession: mockResolveApiSession,
}));

import { POST } from "./route";

const CHANGE = "2a0c2a4e-5b6d-4e7f-8a9b-0c1d2e3f4a5b";

function signedIn(responses: MockResponses = {}, userId = `t-${Math.random()}`) {
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}

const req = (body: unknown) =>
  new Request("http://localhost/api/habits/put-back", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("POST /api/habits/put-back", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await POST(req({ id: CHANGE }))).status).toBe(401);
  });

  it("puts the change back by its id", async () => {
    const supabase = signedIn({ "rpc.put_it_back": { data: null, error: null } });
    const res = await POST(req({ id: CHANGE }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.put_it_back")[0]!.args).toEqual([{ p_change: CHANGE }]);
  });

  it("400s, and writes nothing, without a change's id", async () => {
    const supabase = signedIn();
    for (const body of [{}, { id: "1" }, { id: null }, [CHANGE], "not json"]) {
      expect((await POST(req(body))).status, JSON.stringify(body)).toBe(400);
    }
    expect(supabase.calls.filter((c) => c.method === "rpc")).toEqual([]);
  });

  it("answers 403 for a change that is not the person's, without logging it", async () => {
    signedIn({ "rpc.put_it_back": { data: null, error: { code: "42501", hint: "habits_not_yours", message: "not yours" } } });
    expect((await POST(req({ id: CHANGE }))).status).toBe(403);
    expect(console.error).not.toHaveBeenCalled();
  });

  it("answers 502 and logs any other failure, never caching the answer", async () => {
    signedIn({ "rpc.put_it_back": { data: null, error: { code: "57014", message: "timeout" } } });
    const res = await POST(req({ id: CHANGE }));
    expect(res.status).toBe(502);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(console.error).toHaveBeenCalled();
  });

  it("429s after 30 in a minute from one person", async () => {
    signedIn({ "rpc.put_it_back": { data: null, error: null } }, "busy-person");
    for (let i = 0; i < 30; i++) expect((await POST(req({ id: CHANGE }))).status).toBe(200);
    const res = await POST(req({ id: CHANGE }));
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBeTruthy();
  });
});
