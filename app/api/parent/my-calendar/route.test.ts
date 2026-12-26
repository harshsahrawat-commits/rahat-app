/**
 * GET /api/parent/my-calendar, the family's own week or month: each child's
 * time on a parent-teacher meeting day (audit F-286), read through the gated
 * parent_child_ptm_times() beside the child's calendar, and a 502, never an
 * empty calendar, when any read fails. Who reads which child is the
 * database's (supabase/rls.integration.test.ts).
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession } = vi.hoisted(() => ({
  mockResolveApiSession: vi.fn(),
}));
vi.mock("@/lib/supabase/api-session", () => ({
  resolveApiSession: mockResolveApiSession,
}));

import { GET } from "./route";

const RIYA = "11111111-2222-3333-4444-555555555555";
const ARJUN = "99999999-8888-7777-6666-555555555555";
const SCHOOL_A = "aaaaaaaa-0000-4000-8000-000000000001";
const PTM = "cccccccc-0000-4000-8000-000000000003";

// Thursday 29 October 2026, 2 pm in India.
const NOW = new Date("2026-10-29T08:30:00Z");

const place = { place_from: "2026-04-01", place_to: null, session_starts: "2026-04-01", session_ends: "2027-03-31" };
const row = (over: Record<string, unknown>) => ({
  ...place,
  kind: "place",
  name: null,
  starts_on: null,
  ends_on: null,
  saturdays: null,
  day_id: null,
  whole_school: null,
  created_at: null,
  ...over,
});
// Friday 13 November 2026.
const meeting = row({ kind: "ptm", name: "PTM", starts_on: "2026-11-13", ends_on: "2026-11-13", day_id: PTM, whole_school: true, created_at: "2026-10-01T00:00:00Z" });
const times = { from: "09:00", per_slot: 15, minutes: 60 };

/** The rows of whichever child the call names. */
const byChild = (rows: Record<string, unknown[]>) => (chain: CallRecord[]) => {
  const stu = (chain[0]?.args[0] as { stu: string }).stu;
  return { data: rows[stu] ?? [] };
};

function signedIn(responses: MockResponses = {}, userId = `p-${Math.random()}`) {
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}

const req = () => new Request("http://localhost/api/parent/my-calendar?view=week&on=2026-11-13");

const family: MockResponses = {
  "rpc.parent_children_display": {
    data: [
      { student_id: RIYA, school_id: SCHOOL_A, school_name: "Dev School", class_label: "4-A" },
      { student_id: ARJUN, school_id: SCHOOL_A, school_name: "Dev School", class_label: "8-B" },
    ],
  },
  "students.select": {
    data: [
      { id: ARJUN, full_name: "Arjun Sharma" },
      { id: RIYA, full_name: "Riya Sharma" },
    ],
  },
  "rpc.parent_child_calendar": byChild({ [RIYA]: [row({}), meeting], [ARJUN]: [row({}), meeting] }),
  "rpc.parent_child_ptm_times": byChild({
    [ARJUN]: [{ place_from: "2026-04-01", place_to: null, session_starts: "2026-04-01", roll_no: "16", ptm_times: times }],
    [RIYA]: [{ place_from: "2026-04-01", place_to: null, session_starts: "2026-04-01", roll_no: "12A", ptm_times: times }],
  }),
  "rpc.parent_notices": { data: [] },
  "rpc.parent_meetings": { data: [] },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("GET /api/parent/my-calendar", () => {
  it("gives Arjun (roll number 16) 10 am to 11 am on the PTM of 13 November and tells Riya's family (roll number 12A) to ask the Class teacher, read through the gated function", async () => {
    const supabase = signedIn(family);
    const res = await GET(req());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(supabase.callsFor("rpc.parent_child_ptm_times").map((c) => c.args[0])).toEqual([{ stu: ARJUN }, { stu: RIYA }]);
    const friday = (body.days as { day: string; allDay: { what: string; whose: string | null; detail: string }[] }[]).find((d) => d.day === "2026-11-13")!;
    expect(friday.allDay.map((e) => [e.what, e.whose, e.detail])).toEqual([
      ["PTM", "For Arjun Sharma", "10 am to 11 am (roll numbers 16 to 30)"],
      ["PTM", "For Riya Sharma", "No time by roll number. Ask the Class teacher."],
    ]);
  });

  it("is a 502, never an empty calendar, when any read fails, the meeting times' included", async () => {
    for (const broken of ["rpc.parent_children_display", "students.select", "rpc.parent_child_calendar", "rpc.parent_child_ptm_times", "rpc.parent_notices", "rpc.parent_meetings"]) {
      signedIn({ ...family, [broken]: { error: { message: "boom" } } });
      const res = await GET(req());
      expect(res.status, broken).toBe(502);
      expect(await res.json(), broken).toEqual({ ok: false, error: "Couldn't load right now. Try again in a moment." });
    }
  });
});
