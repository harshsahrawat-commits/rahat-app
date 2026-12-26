import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession } = vi.hoisted(() => ({ mockResolveApiSession: vi.fn() }));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));

import { GET } from "./route";

/** Who a parent may write to about one of their children; the address book itself is proven in the tenant-isolation suite. */

const SCHOOL = "00000000-0000-4000-8000-000000000001";
const CHILD = "11111111-2222-4333-8444-555555555555";
const FAMILY: MockResponses = {
  "rpc.my_own_children": { data: [{ student_id: CHILD, school_id: SCHOOL, on_parent_side: true }] },
};

function signedIn(responses: MockResponses = {}) {
  const userId = `p-${Math.random()}`;
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}

const get = (child: string) => new Request(`http://localhost/api/parent/requests/people?child=${child}`);

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("GET /api/parent/requests/people", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await GET(get(CHILD))).status).toBe(401);
  });

  it("asks the address book for the child at the child's school", async () => {
    const supabase = signedIn({
      ...FAMILY,
      "rpc.request_people": {
        data: [{ kind: "staff", staff_id: "t1", student_id: null, name: "Ritu Sharma", label: "Class teacher of 3-A", via: "class_teacher", via_section_id: "sec", via_teaching_group_id: null, sort_order: 1 }],
      },
    });
    const res = await GET(get(CHILD));
    expect(res.status).toBe(200);
    expect((await res.json()).people).toEqual([{ kind: "staff", staffId: "t1", studentId: null, name: "Ritu Sharma", label: "Class teacher of 3-A", via: "class_teacher", sortOrder: 1, departmentId: null }]);
    expect(supabase.callsFor("rpc.request_people")[0]?.args[0]).toEqual({ s: SCHOOL, p_side: "parent", p_student: CHILD });
  });

  it("answers a child who isn't theirs, and a malformed id, with the same 404", async () => {
    const supabase = signedIn(FAMILY);
    expect((await GET(get("99999999-2222-4333-8444-555555555555"))).status).toBe(404);
    expect((await GET(get("nope"))).status).toBe(404);
    expect(supabase.callsFor("rpc.request_people")).toEqual([]);
  });

  it("offers nobody to write to about a child whose record was taken back as entered in error (#1593)", async () => {
    const supabase = signedIn({ "rpc.my_own_children": { data: [{ student_id: CHILD, school_id: SCHOOL, on_parent_side: false }] } });
    expect((await GET(get(CHILD))).status).toBe(404);
    expect(supabase.callsFor("rpc.request_people")).toEqual([]);
  });

  it("502s on a failed read", async () => {
    signedIn({ ...FAMILY, "rpc.request_people": { data: null, error: { message: "down" } } });
    expect((await GET(get(CHILD))).status).toBe(502);
  });
});
