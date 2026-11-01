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
const KEY = "/sections/[sectionId]/attendance|section:00000000-0000-4000-8000-000000000007|h8";

function signedIn(responses: MockResponses = {}, userId = `t-${Math.random()}`) {
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}

const req = (body: unknown) =>
  new Request("http://localhost/api/habits/arrangement", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("POST /api/habits/arrangement", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await POST(req({ action: "stop", schoolId: SCHOOL }))).status).toBe(401);
  });

  it("forgets one habit by its key", async () => {
    const supabase = signedIn({ "rpc.forget_habit": { data: null, error: null } });
    const res = await POST(req({ action: "forget", schoolId: SCHOOL, key: KEY }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.forget_habit")[0]!.args).toEqual([{ p_school_id: SCHOOL, p_habit_key: KEY }]);
  });

  it("sends each exit, and the way back, to its own function", async () => {
    const cases = [
      ["stop", "stop_changing_my_screens"],
      ["forget_everything", "forget_everything"],
      ["start_again", "start_arranging_again"],
    ] as const;
    for (const [action, fn] of cases) {
      const supabase = signedIn({ [`rpc.${fn}`]: { data: null, error: null } });
      expect((await POST(req({ action, schoolId: SCHOOL }))).status, action).toBe(200);
      expect(supabase.calls.filter((c) => c.method === "rpc").map((c) => c.table)).toEqual([`rpc.${fn}`]);
      expect(supabase.callsFor(`rpc.${fn}`)[0]!.args).toEqual([{ p_school_id: SCHOOL }]);
    }
  });

  it("400s, and writes nothing, for anything it does not know", async () => {
    const supabase = signedIn();
    for (const body of [
      {},
      { action: "stop" },
      { action: "stop", schoolId: "dev-school" },
      { action: "pause", schoolId: SCHOOL },
      { action: "forget", schoolId: SCHOOL },
      { action: "forget", schoolId: SCHOOL, key: "" },
      { action: "forget", schoolId: SCHOOL, key: "two words" },
      { action: "forget", schoolId: SCHOOL, key: "x".repeat(301) },
      { action: "forget", schoolId: SCHOOL, key: 7 },
      [{ action: "stop", schoolId: SCHOOL }],
      "not json",
    ]) {
      expect((await POST(req(body))).status, JSON.stringify(body)).toBe(400);
    }
    expect(supabase.calls.filter((c) => c.method === "rpc")).toEqual([]);
  });

  it("answers 403 for someone who is not current staff of the school, without logging it", async () => {
    signedIn({ "rpc.stop_changing_my_screens": { data: null, error: { code: "42501", hint: "habits_not_staff", message: "not staff" } } });
    expect((await POST(req({ action: "stop", schoolId: SCHOOL }))).status).toBe(403);
    expect(console.error).not.toHaveBeenCalled();
  });

  it("answers 400 for a key the database refuses, without logging it", async () => {
    signedIn({ "rpc.forget_habit": { data: null, error: { code: "23514", hint: "habits_key", message: "bad key" } } });
    expect((await POST(req({ action: "forget", schoolId: SCHOOL, key: KEY }))).status).toBe(400);
    expect(console.error).not.toHaveBeenCalled();
  });

  it("answers 502 and logs any other failure, never caching the answer", async () => {
    signedIn({ "rpc.forget_everything": { data: null, error: { code: "57014", message: "timeout" } } });
    const res = await POST(req({ action: "forget_everything", schoolId: SCHOOL }));
    expect(res.status).toBe(502);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(console.error).toHaveBeenCalled();
  });

  it("429s after 30 in a minute from one person", async () => {
    signedIn({ "rpc.stop_changing_my_screens": { data: null, error: null } }, "busy-person");
    for (let i = 0; i < 30; i++) expect((await POST(req({ action: "stop", schoolId: SCHOOL }))).status).toBe(200);
    const res = await POST(req({ action: "stop", schoolId: SCHOOL }));
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBeTruthy();
  });
});
