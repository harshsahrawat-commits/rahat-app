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
const CHILD = "1f0c2a4e-5b6d-4e7f-8a9b-0c1d2e3f4a5b";

function signedIn(responses: MockResponses = {}, userId = `t-${Math.random()}`) {
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}

const req = (body: unknown) =>
  new Request("http://localhost/api/habits/visit", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("POST /api/habits/visit", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await POST(req({ schoolId: SCHOOL, screen: "/students" }))).status).toBe(401);
  });

  it("records the screen, what it was about and where the person came from", async () => {
    const supabase = signedIn({ "rpc.record_visit": { data: true, error: null } });
    const res = await POST(
      req({ schoolId: SCHOOL, screen: "/students/[studentId]", subjectKind: "child", subjectId: CHILD, fromScreen: "/students" }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, recorded: true });
    expect(supabase.callsFor("rpc.record_visit")).toEqual([
      {
        table: "rpc.record_visit",
        method: "rpc",
        args: [
          {
            p_school_id: SCHOOL,
            p_screen: "/students/[studentId]",
            p_subject_kind: "child",
            p_subject_id: CHILD,
            p_from_screen: "/students",
          },
        ],
      },
    ]);
  });

  it("sends nothing for what the screen was about, or where from, when there is none", async () => {
    const supabase = signedIn({ "rpc.record_visit": { data: false, error: null } });
    const res = await POST(req({ schoolId: SCHOOL, screen: "/", subjectKind: null, subjectId: null, fromScreen: null }));
    expect(await res.json()).toEqual({ ok: true, recorded: false });
    expect(supabase.callsFor("rpc.record_visit")[0]!.args).toEqual([{ p_school_id: SCHOOL, p_screen: "/" }]);
  });

  it("refuses an address in place of a pattern, so an id never reaches the record", async () => {
    const supabase = signedIn();
    for (const body of [
      { schoolId: SCHOOL, screen: `/students/${CHILD}` },
      { schoolId: SCHOOL, screen: "/students", fromScreen: `/students/${CHILD}` },
      { schoolId: SCHOOL, screen: "/sunrise/students?x=1" },
      { schoolId: "sunrise", screen: "/students" },
      { schoolId: SCHOOL, screen: "/students/[studentId]", subjectKind: "child" },
      { schoolId: SCHOOL, screen: "/students/[studentId]", subjectKind: "parent", subjectId: CHILD },
      "not json",
    ]) {
      expect((await POST(req(body))).status, JSON.stringify(body)).toBe(400);
    }
    expect(supabase.callsFor("rpc.record_visit")).toEqual([]);
  });

  it("answers 403 for a school the person is not current staff of", async () => {
    signedIn({ "rpc.record_visit": { data: null, error: { code: "42501", message: "habits_not_staff" } } });
    expect((await POST(req({ schoolId: SCHOOL, screen: "/students" }))).status).toBe(403);
    expect(console.error).not.toHaveBeenCalled();
  });

  it("answers 400 for a record that is not the school's", async () => {
    signedIn({ "rpc.record_visit": { data: null, error: { code: "23514", message: "habits_subject" } } });
    const res = await POST(req({ schoolId: SCHOOL, screen: "/students/[studentId]", subjectKind: "child", subjectId: CHILD }));
    expect(res.status).toBe(400);
  });

  it("answers 502 and logs when the database fails", async () => {
    signedIn({ "rpc.record_visit": { data: null, error: { code: "XX000", message: "boom" } } });
    expect((await POST(req({ schoolId: SCHOOL, screen: "/students" }))).status).toBe(502);
    expect(console.error).toHaveBeenCalled();
  });

  it("limits one person to sixty a minute", async () => {
    signedIn({ "rpc.record_visit": { data: true, error: null } }, "the-same-person");
    for (let i = 0; i < 60; i++) await POST(req({ schoolId: SCHOOL, screen: "/students" }));
    const res = await POST(req({ schoolId: SCHOOL, screen: "/students" }));
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBeTruthy();
  });
});
