import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession } = vi.hoisted(() => ({
  mockResolveApiSession: vi.fn(),
}));
vi.mock("@/lib/supabase/api-session", () => ({
  resolveApiSession: mockResolveApiSession,
}));

import { CLEAR_ALL_MAX } from "@/lib/waiting/clear-all";
import { POST } from "./route";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const KEY = "absent:11111111-2222-3333-4444-555555555555:2026-10-29";

function signedIn(responses: MockResponses = {}, userId = `p-${Math.random()}`) {
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}

const req = (body: unknown) =>
  new Request("http://localhost/api/parent/cleared", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("POST /api/parent/cleared", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    const res = await POST(req({ schoolId: SCHOOL, key: KEY }));
    expect(res.status).toBe(401);
  });

  it("stores the clear for the signed-in parent, at the item's school", async () => {
    const supabase = signedIn();
    const res = await POST(req({ schoolId: SCHOOL, key: KEY }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(supabase.callsFor("cleared_items")).toContainEqual({
      table: "cleared_items",
      method: "insert",
      args: [{ school_id: SCHOOL, item_key: KEY }],
    });
  });

  it("is no error to clear the same item twice", async () => {
    signedIn({ "cleared_items.insert": { error: { code: "23505", message: "duplicate" } } });
    expect((await POST(req({ schoolId: SCHOOL, key: KEY }))).status).toBe(200);
  });

  it("refuses a school the parent has no confirmed child at", async () => {
    signedIn({ "cleared_items.insert": { error: { code: "42501", message: "rls" } } });
    const res = await POST(req({ schoolId: SCHOOL, key: KEY }));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ ok: false, error: "This isn't a school your children are at." });
  });

  it("refuses a malformed school or key before writing anything", async () => {
    for (const body of [{ schoolId: "nope", key: KEY }, { schoolId: SCHOOL, key: "has space" }, { schoolId: SCHOOL, key: "" }, { schoolId: SCHOOL, key: "x".repeat(201) }, "not json"]) {
      const supabase = signedIn();
      const res = await POST(req(body));
      expect(res.status).toBe(400);
      expect(supabase.callsFor("cleared_items")).toEqual([]);
    }
  });

  it("clears several at once, at each item's own school, and one already cleared does not stop the rest", async () => {
    const supabase = signedIn();
    const OTHER = "bbbbbbbb-0000-4000-8000-000000000001";
    const items = [
      { schoolId: SCHOOL, key: "homework:a:hindi" },
      { schoolId: SCHOOL, key: "homework:a:maths" },
      { schoolId: OTHER, key: "homework:b:hindi" },
    ];
    const res = await POST(req({ items }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(supabase.callsFor("cleared_items")).toEqual([
      {
        table: "cleared_items",
        method: "upsert",
        args: [items.map((i) => ({ school_id: i.schoolId, item_key: i.key })), { onConflict: "user_id,school_id,item_key", ignoreDuplicates: true }],
      },
    ]);
  });

  it("clears none of several when one of them cannot be right, or there are none or too many", async () => {
    const good = { schoolId: SCHOOL, key: KEY };
    for (const items of [[], "all", [good, { schoolId: "nope", key: KEY }], [good, { schoolId: SCHOOL, key: "has space" }], [good, null], Array.from({ length: CLEAR_ALL_MAX + 1 }, () => good)]) {
      const supabase = signedIn();
      const res = await POST(req({ items }));
      expect(res.status, JSON.stringify(items).slice(0, 80)).toBe(400);
      expect(supabase.callsFor("cleared_items")).toEqual([]);
    }
  });

  it("refuses several when one is at a school the parent has no confirmed child at", async () => {
    signedIn({ "cleared_items.upsert": { error: { code: "42501", message: "rls" } } });
    const res = await POST(req({ items: [{ schoolId: SCHOOL, key: KEY }, { schoolId: SCHOOL, key: "homework:a:maths" }] }));
    expect(res.status).toBe(403);
  });

  it("is a 502 when the write fails for another reason", async () => {
    signedIn({ "cleared_items.insert": { error: { code: "08006", message: "down" } } });
    const res = await POST(req({ schoolId: SCHOOL, key: KEY }));
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ ok: false, error: "Couldn't save that right now. Try again in a moment." });
  });
});
