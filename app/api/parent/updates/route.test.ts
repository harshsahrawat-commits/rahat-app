import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * A family's New updates in Rahat at one school (F-285), with the session
 * mocked. Which updates a parent reads is the database's rule
 * (my_rahat_updates(), proven in the tenant-isolation suite), and so is who
 * reads a thank-you (my_rahat_update_thanks(), b68); here: the checks that
 * come first, the calls for the parent side, and the failures.
 */

const { mockResolveApiSession } = vi.hoisted(() => ({ mockResolveApiSession: vi.fn() }));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));

import { GET } from "./route";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const at = (schoolId: string) => new Request(`http://localhost/api/parent/updates?schoolId=${schoolId}`);

function signedIn(responses: MockResponses = {}, userId = `p-${Math.random()}`) {
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "bearer" });
  return supabase;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("GET /api/parent/updates: a family reads the new updates in Rahat at a school of their children", () => {
  it("401s when signed out, and 400s with no school", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await GET(at(SCHOOL))).status).toBe(401);
    signedIn();
    expect((await GET(at("nope"))).status).toBe(400);
  });

  it("Pooja (parent; mother of Aarav in 4-A) reads Dev School's updates for the parent side, newest first as the database gives them, privately", async () => {
    const rows = [
      { id: id(9), title: "Fees by UPI", words: "Pay the school's fees by UPI.", release: "beta", released_at: "2026-12-24T05:30:00Z" },
      { id: id(8), title: "Feedback and ideas", words: "Tell the Rahat team.", release: "full", released_at: "2026-12-20T05:30:00Z" },
    ];
    const supabase = signedIn({ "rpc.my_rahat_updates": { data: rows }, "rpc.my_rahat_update_thanks": { data: [] } });
    const res = await GET(at(SCHOOL));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    // b68 (F-285's thank-you): each update says whether it answers Pooja's own feedback; here none does.
    expect(await res.json()).toEqual({ ok: true, updates: rows.map((r) => ({ ...r, thanked: false })) });
    expect(supabase.callsFor("rpc.my_rahat_updates").map((c) => c.args[0])).toEqual([{ p_school: SCHOOL, p_side: "parent" }]);
  });

  it("Pooja reads the thank-you only on the update that answers her own feedback, as the database gives it (b68)", async () => {
    const rows = [
      { id: id(9), title: "Missed lessons on the family's page", words: "See each lesson Aarav missed.", release: "full", released_at: "2026-12-24T05:30:00Z" },
      { id: id(8), title: "Fees by UPI", words: "Pay the school's fees by UPI.", release: "beta", released_at: "2026-12-20T05:30:00Z" },
    ];
    const supabase = signedIn({ "rpc.my_rahat_updates": { data: rows }, "rpc.my_rahat_update_thanks": { data: [{ id: id(9) }] } });
    const res = await GET(at(SCHOOL));
    expect((await res.json()).updates.map((u: { id: string; thanked: boolean }) => [u.id, u.thanked])).toEqual([
      [id(9), true],
      [id(8), false],
    ]);
    expect(supabase.callsFor("rpc.my_rahat_update_thanks").map((c) => c.args[0])).toEqual([{ p_school: SCHOOL, p_side: "parent" }]);
  });

  it("a failed read of the updates or of the thank-you is a 502, never an empty list", async () => {
    signedIn({ "rpc.my_rahat_updates": { data: null, error: { code: "08006", message: "down" } }, "rpc.my_rahat_update_thanks": { data: [] } });
    const res = await GET(at(SCHOOL));
    expect(res.status).toBe(502);
    expect((await res.json()).ok).toBe(false);
    signedIn({ "rpc.my_rahat_updates": { data: [] }, "rpc.my_rahat_update_thanks": { data: null, error: { code: "08006", message: "down" } } });
    expect((await GET(at(SCHOOL))).status).toBe(502);
  });
});
