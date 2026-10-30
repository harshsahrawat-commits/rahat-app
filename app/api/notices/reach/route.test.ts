import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * How many a notice would reach, with the session and the database mocked:
 * what is checked first, what notice_reach() is asked, and the refusals in
 * words. That it makes the same checks as sending is proven in the
 * tenant-isolation suite.
 */

const { mockResolveApiSession } = vi.hoisted(() => ({ mockResolveApiSession: vi.fn() }));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));

import { GET } from "./route";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const A = "aaaaaaaa-0000-4000-8000-00000000000a";
const B = "aaaaaaaa-0000-4000-8000-00000000000b";

function signedIn(responses: MockResponses = {}, userId = `t-${Math.random()}`) {
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}

const req = (query: string) => new Request(`http://localhost/api/notices/reach?${query}`);

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("GET /api/notices/reach", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await GET(req(`school=${SCHOOL}&audience=school`))).status).toBe(401);
  });

  it("asks notice_reach() for the audience and its targets, and answers the counts, never cached", async () => {
    const supabase = signedIn({ "rpc.notice_reach": { data: [{ recipient_count: 34, no_sign_in_count: 2 }] } });
    const res = await GET(req(`school=${SCHOOL}&audience=classes&targets=${A},${B}`));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toEqual({ ok: true, count: 34, noSignIn: 2 });
    expect(supabase.callsFor("rpc.notice_reach")[0]?.args[0]).toEqual({ p_school_id: SCHOOL, p_audience: "classes", p_targets: [A, B] });
  });

  it("refuses an address it cannot read before asking the database", async () => {
    const supabase = signedIn();
    for (const q of [`school=nope&audience=school`, `school=${SCHOOL}&audience=everyone`, `school=${SCHOOL}&audience=section&targets=x`]) {
      expect((await GET(req(q))).status, q).toBe(400);
    }
    expect(supabase.callsFor("rpc.notice_reach")).toEqual([]);
  });

  it("says when the audience is out of reach, the person is not staff, or the database fails", async () => {
    signedIn({ "rpc.notice_reach": { error: { code: "42501", hint: "notice_out_of_reach", message: "x" } } });
    expect((await GET(req(`school=${SCHOOL}&audience=school`))).status).toBe(403);
    signedIn({ "rpc.notice_reach": { error: { code: "42501", hint: "notice_not_staff", message: "x" } } });
    const notStaff = await GET(req(`school=${SCHOOL}&audience=school`));
    expect(notStaff.status).toBe(403);
    expect(await notStaff.json()).toEqual({ ok: false, error: "Only the school's staff send notices." });
    signedIn({ "rpc.notice_reach": { error: { code: "08006", message: "x" } } });
    expect((await GET(req(`school=${SCHOOL}&audience=school`))).status).toBe(502);
  });
});
