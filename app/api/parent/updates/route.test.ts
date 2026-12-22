import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * A family's New updates in Rahat at one school (F-285), with the session
 * mocked. Which updates a parent reads is the database's rule
 * (my_rahat_updates(), proven in the tenant-isolation suite); here: the
 * checks that come first, the call for the parent side, and the failures.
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
    const supabase = signedIn({ "rpc.my_rahat_updates": { data: rows } });
    const res = await GET(at(SCHOOL));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toEqual({ ok: true, updates: rows });
    expect(supabase.callsFor("rpc.my_rahat_updates").map((c) => c.args[0])).toEqual([{ p_school: SCHOOL, p_side: "parent" }]);
  });

  it("a failed read is a 502, never an empty list", async () => {
    signedIn({ "rpc.my_rahat_updates": { data: null, error: { code: "08006", message: "down" } } });
    const res = await GET(at(SCHOOL));
    expect(res.status).toBe(502);
    expect((await res.json()).ok).toBe(false);
  });
});
