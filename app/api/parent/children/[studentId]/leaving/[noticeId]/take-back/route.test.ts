import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession } = vi.hoisted(() => ({ mockResolveApiSession: vi.fn() }));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));

import { POST } from "./route";

/**
 * A parent taking back their notice that the child is leaving, until the
 * office records it (docs/leaving-plan.md, Part 1), with the session and the
 * database mocked. Who may take it back is proven in the tenant-isolation suite.
 */

const CHILD = "11111111-2222-4333-8444-555555555555";
const NOTICE = "00000000-0000-4000-8000-0000000000cc";

function signedIn(over: MockResponses = {}) {
  const userId = `p-${Math.random()}`;
  const supabase = createMockSupabase({
    user: { id: userId },
    responses: { "rpc.parent_child_leaving_notices": { data: [{ id: NOTICE }] }, "rpc.take_back_child_leaving": { data: null }, ...over },
  });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}

const at = (noticeId = NOTICE) => ({ params: Promise.resolve({ studentId: CHILD, noticeId }) });
const post = () => new Request(`http://localhost/api/parent/children/${CHILD}/leaving/${NOTICE}/take-back`, { method: "POST" });
const rpcs = (db: ReturnType<typeof createMockSupabase>) => db.calls.filter((c) => c.method === "rpc").map((c) => [c.table, c.args[0]]);

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("taking back a family's notice", () => {
  it("takes back one of this child's notices as the parent", async () => {
    const db = signedIn();
    const res = await POST(post(), at());
    expect(res.status).toBe(200);
    expect(rpcs(db)).toEqual([
      ["rpc.parent_child_leaving_notices", { stu: CHILD }],
      ["rpc.take_back_child_leaving", { p_notice: NOTICE }],
    ]);
  });

  it("answers another child's notice, or a made-up one, with a 404 and sends nothing", async () => {
    const db = signedIn({ "rpc.parent_child_leaving_notices": { data: [] } });
    expect((await POST(post(), at())).status).toBe(404);
    expect((await POST(post(), at("nope"))).status).toBe(404);
    expect(rpcs(db).map((r) => r[0])).not.toContain("rpc.take_back_child_leaving");
  });

  it("says so once the office has recorded the leaving", async () => {
    signedIn({ "rpc.take_back_child_leaving": { data: null, error: { code: "23514", hint: "child_leaving_settled" } } });
    const res = await POST(post(), at());
    expect(res.status).toBe(409);
  });
});
