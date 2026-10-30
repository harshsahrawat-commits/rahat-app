import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession } = vi.hoisted(() => ({
  mockResolveApiSession: vi.fn(),
}));
vi.mock("@/lib/supabase/api-session", () => ({
  resolveApiSession: mockResolveApiSession,
}));

import { GET } from "./route";

const STUDENT = "11111111-2222-3333-4444-555555555555";
const OTHER_STUDENT = "99999999-8888-7777-6666-555555555555";
const RPC = "rpc.parent_child_results";
const OWN = { "rpc.parent_children_display": { data: [{ student_id: STUDENT, school_id: "s1", school_name: "Dev School", class_label: "4-A" }] } };

function row(over: Record<string, unknown> = {}) {
  return {
    test_id: "t1",
    test_name: "Unit test 1",
    subject: "Mathematics",
    component: "Periodic test",
    conducted_on: "2026-11-12",
    max_marks: "25.00",
    obtained_marks: "21.00",
    status: "submitted",
    class_average: "17.4",
    first_shared_at: "2026-11-13T10:00:00+00:00",
    corrected_at: null,
    session_name: "2026-27",
    term_name: "Term 1",
    ...over,
  };
}

function signedIn(responses: MockResponses = {}, userId = `p-${Math.random()}`) {
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "bearer" });
  return supabase;
}

function req(): Request {
  return new Request(`http://localhost/api/parent/children/${STUDENT}/results`);
}

function params(studentId: string) {
  return { params: Promise.resolve({ studentId }) };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("GET /api/parent/children/[studentId]/results", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    const res = await GET(req(), params(STUDENT));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ ok: false, error: "Sign in again." });
  });

  it("returns every shared test as numbers, with the sessions newest first", async () => {
    signedIn({
      ...OWN,
      [RPC]: {
        data: [
          row(),
          row({ test_id: "t2", status: "absent", obtained_marks: null, class_average: null, term_name: null }),
          row({ test_id: "t3", session_name: "2025-26", corrected_at: "2026-02-03T05:00:00+00:00" }),
        ],
      },
    });

    const res = await GET(req(), params(STUDENT));

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    const body = (await res.json()) as { ok: true; results: { sessions: string[]; tests: Record<string, unknown>[] } };
    expect(body.results.sessions).toEqual(["2026-27", "2025-26"]);
    expect(body.results.tests[0]).toEqual({
      testId: "t1",
      name: "Unit test 1",
      subject: "Mathematics",
      component: "Periodic test",
      conductedOn: "2026-11-12",
      maxMarks: 25,
      obtainedMarks: 21,
      absent: false,
      classAverage: 17.4,
      firstSharedAt: "2026-11-13T10:00:00+00:00",
      correctedAt: null,
      session: "2026-27",
      term: "Term 1",
    });
    expect(body.results.tests[1]).toMatchObject({ testId: "t2", absent: true, obtainedMarks: null, classAverage: null, term: null });
    expect(body.results.tests[2]).toMatchObject({ testId: "t3", correctedAt: "2026-02-03T05:00:00+00:00" });
  });

  it("hands on only the named fields, whatever the function returns", async () => {
    signedIn({ ...OWN, [RPC]: { data: [row({ notes: "teacher's note", student_id: STUDENT })] } });

    const res = await GET(req(), params(STUDENT));
    const body = (await res.json()) as { results: { tests: Record<string, unknown>[] } };

    expect(Object.keys(body.results.tests[0]!).sort()).toEqual(
      [
        "absent",
        "classAverage",
        "component",
        "conductedOn",
        "correctedAt",
        "firstSharedAt",
        "maxMarks",
        "name",
        "obtainedMarks",
        "session",
        "subject",
        "term",
        "testId",
      ].sort(),
    );
  });

  it("answers 200 with nothing for the caller's own child with nothing shared yet", async () => {
    signedIn({ ...OWN, [RPC]: { data: [] } });

    const res = await GET(req(), params(STUDENT));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, results: { sessions: [], tests: [] } });
  });

  it("404s — never 403, never an empty list — for a child not on the caller's list, staff included", async () => {
    // A member of staff reads every child's row of their school, so only the
    // caller's own list tells a family's child from anyone else's (#202).
    signedIn({ ...OWN, [RPC]: { data: [] } });

    const res = await GET(req(), params(OTHER_STUDENT));

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ ok: false, error: "That child isn't on your list." });
  });

  it("answers a malformed id exactly as it answers a stranger's, and never queries", async () => {
    const supabase = signedIn();

    const res = await GET(req(), params("not-a-uuid"));

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ ok: false, error: "That child isn't on your list." });
    expect(supabase.callsFor(RPC)).toHaveLength(0);
    expect(supabase.callsFor("rpc.parent_children_display")).toHaveLength(0);
  });

  it("asks the function about the requested child", async () => {
    const supabase = signedIn({ ...OWN, [RPC]: { data: [] } });

    await GET(req(), params(STUDENT));

    expect(supabase.callsFor(RPC)).toEqual([
      expect.objectContaining({ method: "rpc", args: [{ stu: STUDENT }] }),
    ]);
  });

  it("says a failed read is a failure, never an empty list", async () => {
    signedIn({ ...OWN, [RPC]: { data: null, error: { message: "boom" } } });

    const res = await GET(req(), params(STUDENT));

    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ ok: false, error: "Couldn't load right now. Try again in a moment." });
  });
});
