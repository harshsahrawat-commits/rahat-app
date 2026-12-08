// Tests the family's read of their child's attendance rules: the count, the 404s and the failed reads.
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

const ruleRow = {
  rule_id: "r-board",
  session_id: "s-2026",
  session_starts: "2026-04-01",
  session_ends: "2027-03-31",
  class_name: "Class X",
  set_by: "board",
  min_percent: 75,
  counted_until: "2026-11-28",
  close_days: 2,
  source: "CBSE circular of 4 August 2025",
};
const attendance = (day: string, status: string) => ({ day, status, academic_year: "2026-27" });
const place = {
  place_from: "2026-04-01",
  place_to: null,
  session_starts: "2026-04-01",
  session_ends: "2027-03-31",
  kind: "place",
  name: null,
  starts_on: null,
  ends_on: null,
  saturdays: null,
  day_id: null,
  whole_school: null,
  created_at: null,
};

function signedIn(responses: MockResponses = {}, userId = `p-${Math.random()}`) {
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}
const req = () => new Request(`http://localhost/api/parent/children/${STUDENT}/attendance-rules`);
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

describe("GET /api/parent/children/[studentId]/attendance-rules", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    const res = await GET(req(), params(STUDENT));
    expect(res.status).toBe(401);
  });

  it("gives this year's rules with the child's standing, counted from the parent's own reads", async () => {
    const supabase = signedIn({
      "students.select": { data: { id: STUDENT } },
      "rpc.parent_child_attendance_rules": { data: [ruleRow] },
      "rpc.parent_child_attendance": {
        data: [
          ...Array.from({ length: 10 }, (_, i) => attendance(`2026-11-${String(i + 5).padStart(2, "0")}`, "present")),
          attendance("2026-11-16", "absent"),
          attendance("2026-11-17", "medical_leave"),
        ],
      },
      "rpc.parent_child_calendar": { data: [place] },
      // Wednesday 25 November, told ahead: one school day away already.
      "rpc.parent_child_leaves": { data: [{ id: "l1", starts_on: "2026-11-25", ends_on: "2026-11-25", withdrawn_at: null }] },
    });
    const res = await GET(req(), params(STUDENT));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    const body = await res.json();
    expect(body.rules.today).toBe("2026-11-23");
    expect(body.rules.markedToday).toBe(false);
    expect(body.rules.openDays).toEqual(["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28"]);
    expect(body.rules.rules).toHaveLength(1);
    expect(body.rules.rules[0]).toMatchObject({
      id: "r-board",
      setBy: "board",
      className: "Class X",
      minPercent: 75,
      countedUntil: "2026-11-28",
      source: "CBSE circular of 4 August 2025",
      standing: { band: "close", percent: 83.3, marked: 12, medicalLeave: 1, toCome: 6, canMiss: 1 },
      toldAhead: 1,
    });
    expect(body.rules.toldDays).toEqual(["2026-11-25"]);
    // Each read goes through the gated function, for this child.
    for (const fn of ["parent_child_attendance_rules", "parent_child_attendance", "parent_child_calendar", "parent_child_leaves"]) {
      expect(supabase.callsFor(`rpc.${fn}`).map((c) => c.args[0])).toEqual([{ stu: STUDENT }]);
    }
  });

  it("is a 200 with no rules for a child whose Class has none", async () => {
    signedIn({ "students.select": { data: { id: STUDENT } } });
    const res = await GET(req(), params(STUDENT));
    expect(await res.json()).toEqual({ ok: true, rules: { today: "2026-11-23", markedToday: false, openDays: [], toldDays: [], rules: [] } });
  });

  it("404s for a child who is not the caller's, and for a made-up id, in the same words", async () => {
    signedIn({ "students.select": { data: null } });
    const theirs = await GET(req(), params(STUDENT));
    expect(theirs.status).toBe(404);
    const madeUp = await GET(req(), params("not-a-uuid"));
    expect(madeUp.status).toBe(404);
    expect(await madeUp.json()).toEqual(await theirs.json());
  });

  it("is a 502, never an empty answer, when any read fails", async () => {
    for (const broken of ["students.select", "rpc.parent_child_attendance_rules", "rpc.parent_child_attendance", "rpc.parent_child_calendar", "rpc.parent_child_leaves"]) {
      signedIn({ "students.select": { data: { id: STUDENT } }, [broken]: { data: null, error: { message: "down" } } });
      const res = await GET(req(), params(STUDENT));
      expect(res.status, broken).toBe(502);
      expect(await res.json()).toEqual({ ok: false, error: "Couldn't load right now. Try again in a moment." });
    }
  });
});
