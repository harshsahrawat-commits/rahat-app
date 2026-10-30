import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * Finding one child for a notice, with the session and the database mocked:
 * what notice_children() is asked and what comes back. That it finds only
 * children within the person's reach is proven in the tenant-isolation suite.
 */

const { mockResolveApiSession } = vi.hoisted(() => ({ mockResolveApiSession: vi.fn() }));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));

import { GET } from "./route";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const CHILD = "aaaaaaaa-0000-4000-8000-0000000000c1";

function signedIn(responses: MockResponses = {}, userId = `t-${Math.random()}`) {
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}

const req = (query: string) => new Request(`http://localhost/api/notices/children?${query}`);

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("GET /api/notices/children", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await GET(req(`school=${SCHOOL}&q=Aarav`))).status).toBe(401);
  });

  it("asks notice_children() and answers each child with their Section today", async () => {
    const supabase = signedIn({
      "rpc.notice_children": { data: [{ student_id: CHILD, full_name: "Aarav Sharma", admission_no: "1042", place: "8-B" }] },
    });
    const res = await GET(req(`school=${SCHOOL}&q=${encodeURIComponent(" Aarav ")}`));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toEqual({
      ok: true,
      children: [{ id: CHILD, name: "Aarav Sharma", admissionNo: "1042", place: "8-B" }],
      more: false,
    });
    expect(supabase.callsFor("rpc.notice_children")[0]?.args[0]).toEqual({ p_school_id: SCHOOL, p_search: "Aarav" });
  });

  it("answers nothing for fewer than two letters, without asking the database", async () => {
    const supabase = signedIn();
    expect(await (await GET(req(`school=${SCHOOL}&q=A`))).json()).toEqual({ ok: true, children: [] });
    expect(supabase.callsFor("rpc.notice_children")).toEqual([]);
    expect((await GET(req(`school=nope&q=Aarav`))).status).toBe(400);
  });

  it("says when there are more than it shows, and when the database fails", async () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ student_id: `${CHILD}`, full_name: `Child ${i}`, admission_no: null, place: null }));
    signedIn({ "rpc.notice_children": { data: many } });
    expect((await (await GET(req(`school=${SCHOOL}&q=Child`))).json()).more).toBe(true);
    signedIn({ "rpc.notice_children": { error: { code: "08006", message: "x" } } });
    expect((await GET(req(`school=${SCHOOL}&q=Child`))).status).toBe(502);
  });
});
