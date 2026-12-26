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
const DIWALI = "cccccccc-0000-4000-8000-000000000001";
const SPORTS = "cccccccc-0000-4000-8000-000000000002";

// Thursday 29 October 2026, 2 pm in India.
const NOW = new Date("2026-10-29T08:30:00Z");
const TODAY = "2026-10-29";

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
const diwali = row({ kind: "closed", name: "Diwali break", starts_on: "2026-11-06", ends_on: "2026-11-10", day_id: DIWALI, whole_school: true, created_at: "2026-10-01T00:00:00Z" });

/** The calendar of whichever child the call names. */
const byChild = (rows: Record<string, unknown[]>) => (chain: CallRecord[]) => {
  const stu = (chain[0]?.args[0] as { stu: string }).stu;
  return { data: rows[stu] ?? [] };
};

function signedIn(responses: MockResponses = {}, userId = `p-${Math.random()}`) {
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}

const req = () => new Request("http://localhost/api/parent/calendar");

const family = {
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
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("GET /api/parent/calendar", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    const res = await GET(req());
    expect(res.status).toBe(401);
  });

  it("answers an empty calendar for a parent with no confirmed child", async () => {
    signedIn({ "rpc.parent_children_display": { data: [] } });
    const res = await GET(req());
    expect(await res.json()).toEqual({ ok: true, today: TODAY, children: [], days: [] });
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("gives each child's Saturdays and every day of their Classes once, naming the children it is for, read through the gated function", async () => {
    const supabase = signedIn({
      ...family,
      "rpc.parent_child_calendar": byChild({
        [RIYA]: [row({}), row({ kind: "week", saturdays: "none" }), diwali],
        [ARJUN]: [
          row({}),
          row({ kind: "week", saturdays: "second_fourth_off" }),
          diwali,
          row({ kind: "event", name: "Annual Sports Day", starts_on: "2026-12-02", ends_on: "2026-12-02", day_id: SPORTS, whole_school: false, created_at: "2026-10-01T00:00:00Z" }),
        ],
      }),
    });
    const body = await (await GET(req())).json();
    expect(supabase.callsFor("rpc.parent_child_calendar").map((c) => c.args[0])).toEqual([{ stu: ARJUN }, { stu: RIYA }]);
    expect(supabase.callsFor("students")).toContainEqual(expect.objectContaining({ method: "is", args: ["archived_at", null] }));
    expect(body).toEqual({
      ok: true,
      today: TODAY,
      children: [
        { studentId: ARJUN, fullName: "Arjun Sharma", saturdays: "second_fourth_off" },
        { studentId: RIYA, fullName: "Riya Sharma", saturdays: "none" },
      ],
      days: [
        { id: DIWALI, kind: "closed", name: "Diwali break", startsOn: "2026-11-06", endsOn: "2026-11-10", studentIds: [ARJUN, RIYA] },
        { id: SPORTS, kind: "event", name: "Annual Sports Day", startsOn: "2026-12-02", endsOn: "2026-12-02", studentIds: [ARJUN] },
      ],
    });
  });

  it("names each child's time on a parent-teacher meeting day from the school's times and the child's roll number, read through the gated function", async () => {
    const PTM = "cccccccc-0000-4000-8000-000000000003";
    const meeting = row({ kind: "ptm", name: "Parent-teacher meeting", starts_on: "2026-11-14", ends_on: "2026-11-14", day_id: PTM, whole_school: true, created_at: "2026-10-01T00:00:00Z" });
    const times = { from: "09:00", per_slot: 15, minutes: 60 };
    const supabase = signedIn({
      ...family,
      "rpc.parent_child_calendar": byChild({ [RIYA]: [row({}), meeting], [ARJUN]: [row({}), meeting] }),
      "rpc.parent_child_ptm_times": byChild({
        [ARJUN]: [{ place_from: "2026-04-01", place_to: null, session_starts: "2026-04-01", roll_no: "16", ptm_times: times }],
        [RIYA]: [{ place_from: "2026-04-01", place_to: null, session_starts: "2026-04-01", roll_no: "12A", ptm_times: times }],
      }),
    });
    const body = await (await GET(req())).json();
    expect(supabase.callsFor("rpc.parent_child_ptm_times").map((c) => c.args[0])).toEqual([{ stu: ARJUN }, { stu: RIYA }]);
    expect(body.days).toEqual([
      {
        id: PTM,
        kind: "ptm",
        name: "Parent-teacher meeting",
        startsOn: "2026-11-14",
        endsOn: "2026-11-14",
        studentIds: [ARJUN, RIYA],
        ptmTimes: [
          { studentId: ARJUN, slot: { from: "10:00", to: "11:00", firstRoll: 16, lastRoll: 30 } },
          { studentId: RIYA, slot: null },
        ],
      },
    ]);
  });

  it("is a 502, never an empty calendar, when any read fails", async () => {
    for (const broken of ["rpc.parent_children_display", "students.select", "rpc.parent_child_calendar", "rpc.parent_child_ptm_times"]) {
      signedIn({ ...family, [broken]: { error: { message: "boom" } } });
      const res = await GET(req());
      expect(res.status, broken).toBe(502);
      expect(await res.json()).toEqual({ ok: false, error: "Couldn't load right now. Try again in a moment." });
    }
  });
});
