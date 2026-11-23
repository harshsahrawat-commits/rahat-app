// Tests the family's read of their child's tests from today on.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession } = vi.hoisted(() => ({
  mockResolveApiSession: vi.fn(),
}));
vi.mock("@/lib/supabase/api-session", () => ({
  resolveApiSession: mockResolveApiSession,
}));

import { GET } from "./route";

const STUDENT = "11111111-2222-3333-4444-555555555555";
// Monday 23 November 2026, 10 am in India.
const NOW = new Date("2026-11-23T04:30:00Z");

function signedIn(responses: MockResponses = {}, userId = `p-${Math.random()}`) {
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}
const req = () => new Request(`http://localhost/api/parent/children/${STUDENT}/tests`);
const params = (studentId: string) => ({ params: Promise.resolve({ studentId }) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
});

describe("GET /api/parent/children/[studentId]/tests", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await GET(req(), params(STUDENT))).status).toBe(401);
  });

  it("gives the child's tests from today on, read through the gated function, never a mark", async () => {
    const supabase = signedIn({
      "students.select": { data: { id: STUDENT } },
      "rpc.parent_child_tests": {
        data: [
          { conducted_on: "2026-11-27", test_name: "Unit test 2", subject_name: "Mathematics" },
          { conducted_on: "2026-12-10", test_name: "Half-yearly", subject_name: "Science" },
        ],
      },
    });
    const res = await GET(req(), params(STUDENT));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toEqual({
      ok: true,
      tests: {
        today: "2026-11-23",
        tests: [
          { day: "2026-11-27", name: "Unit test 2", subject: "Mathematics" },
          { day: "2026-12-10", name: "Half-yearly", subject: "Science" },
        ],
      },
    });
    expect(supabase.callsFor("rpc.parent_child_tests").map((c) => c.args[0])).toEqual([{ stu: STUDENT, p_from: "2026-11-23" }]);
  });

  it("404s for a child who is not the caller's, and for a made-up id, in the same words", async () => {
    signedIn({ "students.select": { data: null } });
    const theirs = await GET(req(), params(STUDENT));
    expect(theirs.status).toBe(404);
    const madeUp = await GET(req(), params("not-a-uuid"));
    expect(madeUp.status).toBe(404);
    expect(await madeUp.json()).toEqual(await theirs.json());
  });

  it("is a 502 when a read fails", async () => {
    for (const broken of ["students.select", "rpc.parent_child_tests"]) {
      signedIn({ "students.select": { data: { id: STUDENT } }, [broken]: { data: null, error: { message: "down" } } });
      expect((await GET(req(), params(STUDENT))).status, broken).toBe(502);
    }
  });
});
