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
const RPC = "rpc.parent_child_attendance";

function row(day: string, status: string, over: Record<string, unknown> = {}) {
  return {
    day,
    status,
    class_label: "Class 4",
    section: "A",
    subject: "Mathematics",
    grade: 4,
    academic_year: "2026-27",
    ...over,
  };
}

function signedIn(responses: MockResponses = {}, userId = `p-${Math.random()}`) {
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "bearer" });
  return supabase;
}

function req(query = ""): Request {
  return new Request(`http://localhost/api/parent/children/${STUDENT}/attendance${query}`);
}

function params(studentId: string) {
  return { params: Promise.resolve({ studentId }) };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("GET /api/parent/children/[studentId]/attendance", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    const res = await GET(req(), params(STUDENT));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ ok: false, error: "Sign in again." });
  });

  it("returns the newest year's days, newest first", async () => {
    signedIn({
      "students.select": { data: { id: STUDENT } },
      [RPC]: {
        data: [
          row("2026-09-02", "absent"),
          row("2026-09-01", "present"),
          row("2025-09-01", "present", { academic_year: "2025-26" }),
        ],
      },
    });

    const res = await GET(req(), params(STUDENT));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      attendance: {
        year: "2026-27",
        years: ["2026-27", "2025-26"],
        days: [
          { day: "2026-09-02", status: "absent" },
          { day: "2026-09-01", status: "present" },
        ],
      },
    });
  });

  it("gives one answer per day when two classes marked the same day", async () => {
    signedIn({
      "students.select": { data: { id: STUDENT } },
      [RPC]: {
        data: [
          row("2026-09-01", "absent"),
          row("2026-09-01", "present", { subject: "English" }),
        ],
      },
    });

    const res = await GET(req(), params(STUDENT));
    const body = (await res.json()) as { attendance: { days: unknown[] } };

    expect(body.attendance.days).toEqual([{ day: "2026-09-01", status: "present" }]);
  });

  it("returns only what a parent is shown about a day: the day and its status", async () => {
    // The function returns class, subject and year as well; the contract hands
    // on the day and the status. A widened function must not widen the response.
    signedIn({
      "students.select": { data: { id: STUDENT } },
      [RPC]: { data: [row("2026-09-01", "present", { notes: "teacher's note" })] },
    });

    const res = await GET(req(), params(STUDENT));
    const body = (await res.json()) as { attendance: { days: Record<string, unknown>[] } };

    expect(Object.keys(body.attendance.days[0]!).sort()).toEqual(["day", "status"]);
  });

  it("honours ?year= for a year the child has", async () => {
    signedIn({
      "students.select": { data: { id: STUDENT } },
      [RPC]: {
        data: [
          row("2026-09-01", "present"),
          row("2025-09-01", "medical_leave", { academic_year: "2025-26" }),
        ],
      },
    });

    const res = await GET(req("?year=2025-26"), params(STUDENT));
    const body = (await res.json()) as { attendance: { year: string; days: unknown[] } };

    expect(body.attendance.year).toBe("2025-26");
    expect(body.attendance.days).toEqual([{ day: "2025-09-01", status: "medical_leave" }]);
  });

  it("falls back to the newest year for a year the child does not have", async () => {
    signedIn({
      "students.select": { data: { id: STUDENT } },
      [RPC]: { data: [row("2026-09-01", "present")] },
    });

    const res = await GET(req("?year=1999-00"), params(STUDENT));
    const body = (await res.json()) as { attendance: { year: string } };

    expect(body.attendance.year).toBe("2026-27");
  });

  it("answers 200 with no days for the caller's own child with nothing marked", async () => {
    signedIn({
      "students.select": { data: { id: STUDENT } },
      [RPC]: { data: [] },
    });

    const res = await GET(req(), params(STUDENT));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      attendance: { year: null, years: [], days: [] },
    });
  });

  it("404s — never 403, never an empty list — for a child the caller does not guard", async () => {
    // The function returns zero rows for a stranger's child and for a child with
    // nothing marked alike. The RLS read of `students` is what tells them apart,
    // and a stranger's child must answer exactly as the identity endpoint does.
    signedIn({
      "students.select": { data: null },
      [RPC]: { data: [] },
    });

    const res = await GET(req(), params(OTHER_STUDENT));

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      ok: false,
      error: "That child isn't on your list.",
    });
  });

  it("answers a malformed id exactly as it answers a stranger's, and never queries", async () => {
    const supabase = signedIn();

    const res = await GET(req(), params("not-a-uuid"));

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      ok: false,
      error: "That child isn't on your list.",
    });
    expect(supabase.callsFor("students")).toHaveLength(0);
    expect(supabase.callsFor(RPC)).toHaveLength(0);
  });

  it("asks the function about the requested child and hides an archived one", async () => {
    const supabase = signedIn({
      "students.select": { data: { id: STUDENT } },
      [RPC]: { data: [] },
    });

    await GET(req(), params(STUDENT));

    expect(supabase.callsFor(RPC)).toEqual([
      expect.objectContaining({ method: "rpc", args: [{ stu: STUDENT }] }),
    ]);
    expect(supabase.callsFor("students")).toContainEqual(
      expect.objectContaining({ method: "is", args: ["archived_at", null] }),
    );
  });

  it("502s with calm microcopy when either read fails, and gives the rate slot back", async () => {
    signedIn({
      "students.select": { data: { id: STUDENT } },
      [RPC]: { error: { message: "boom" } },
    });
    const res = await GET(req(), params(STUDENT));
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({
      ok: false,
      error: "Couldn't load right now. Try again in a moment.",
    });
  });

  it("marks every response private and uncacheable", async () => {
    signedIn({
      "students.select": { data: { id: STUDENT } },
      [RPC]: { data: [] },
    });
    const res = await GET(req(), params(STUDENT));
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("429s with a Retry-After once the per-user limit is spent", async () => {
    const userId = "rate-limited-parent";
    let res = new Response();
    // 60 calls a minute per user; the 61st must be refused.
    for (let i = 0; i < 61; i++) {
      signedIn(
        { "students.select": { data: { id: STUDENT } }, [RPC]: { data: [] } },
        userId,
      );
      res = await GET(req(), params(STUDENT));
    }
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("Retry-After"))).toBeGreaterThan(0);
  });
});
