import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { FAMILY_NOTICE_WORDS } from "@/lib/leaving/family-notice";

const { mockResolveApiSession } = vi.hoisted(() => ({ mockResolveApiSession: vi.fn() }));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));

import { GET, POST } from "./route";

/**
 * A parent telling the school their child is leaving, and reading what they
 * told (docs/leaving-plan.md, Part 1), with the session and the database
 * mocked: what is checked first, what tell_school_child_leave() is asked,
 * and the refusals in words. Who may tell and read is proven in the
 * tenant-isolation suite.
 */

const SCHOOL = "00000000-0000-4000-8000-000000000001";
const CHILD = "11111111-2222-4333-8444-555555555555";
const KEY = "00000000-0000-4000-8000-0000000000aa";
const NOTICE = "00000000-0000-4000-8000-0000000000cc";
// Tuesday 10 November 2026, 10 am in India.
const NOW = new Date("2026-11-10T04:30:00Z");
const w = FAMILY_NOTICE_WORDS.errors;

const ROW = {
  id: NOTICE,
  last_day: "2026-12-15",
  reason: "We are moving to Pune.",
  new_school: "Pune Public School",
  told_by_name: "Priya Mehta",
  told_at: "2026-11-10T04:30:00Z",
  taken_back_at: null,
  settled_at: null,
  settled_last_day: null,
};

function signedIn(over: MockResponses = {}) {
  const userId = `p-${Math.random()}`;
  const supabase = createMockSupabase({
    user: { id: userId },
    responses: {
      "students.select": { data: { id: CHILD, school_id: SCHOOL, full_name: "Aarav Mehta" } },
      "rpc.parent_child_leaving_notices": { data: [ROW] },
      "rpc.tell_school_child_leaving": { data: NOTICE },
      ...over,
    },
  });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}

const at = (studentId = CHILD) => ({ params: Promise.resolve({ studentId }) });
const get = () => new Request(`http://localhost/api/parent/children/${CHILD}/leaving`);
const post = (body: unknown) =>
  new Request(`http://localhost/api/parent/children/${CHILD}/leaving`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const telling = { requestKey: KEY, lastDay: "2026-12-15", reason: "  We are moving   to Pune. ", newSchool: " Pune Public School " };
const rpcs = (db: ReturnType<typeof createMockSupabase>) => db.calls.filter((c) => c.method === "rpc").map((c) => [c.table, c.args[0]]);

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("check 6, its first part: Aarav's parents tell the school on Tuesday 10 November that his last day is Tuesday 15 December", () => {
  it("tells the school his last day, the tidied reason and the new school, as the parent, with the press's key", async () => {
    const db = signedIn();
    const res = await POST(post(telling), at());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, id: NOTICE });
    expect(rpcs(db)).toEqual([
      [
        "rpc.tell_school_child_leaving",
        { p_school: SCHOOL, p_student: CHILD, p_last_day: "2026-12-15", p_reason: "We are moving to Pune.", p_new_school: "Pune Public School", p_key: KEY },
      ],
    ]);
  });

  it("reads back what they told, as the school holds it", async () => {
    signedIn();
    const res = await GET(get(), at());
    expect(await res.json()).toEqual({
      ok: true,
      today: "2026-11-10",
      notices: [
        {
          id: NOTICE,
          lastDay: "2026-12-15",
          reason: "We are moving to Pune.",
          newSchool: "Pune Public School",
          toldByName: "Priya Mehta",
          toldAt: "2026-11-10T04:30:00Z",
          takenBackAt: null,
          settledAt: null,
          settledLastDay: null,
        },
      ],
    });
  });
});

describe("telling the school a child is leaving", () => {
  it("checks the day and the reason before anything is sent, with the child's name", async () => {
    const db = signedIn();
    const before = await POST(post({ ...telling, lastDay: "2026-11-09" }), at());
    expect(before.status).toBe(400);
    expect(await before.json()).toEqual({ ok: false, error: w.day("Aarav"), field: "lastDay" });
    const noReason = await POST(post({ ...telling, reason: " " }), at());
    expect(await noReason.json()).toEqual({ ok: false, error: w.reason, field: "reason" });
    expect(rpcs(db)).toEqual([]);
  });

  it("keeps a last day far ahead: a notice is never turned away", async () => {
    signedIn();
    const res = await POST(post({ ...telling, lastDay: "2027-06-30" }), at());
    expect(res.status).toBe(200);
  });

  it("answers a stranger's child, and a made-up one, with the same 404", async () => {
    signedIn({ "students.select": { data: null } });
    expect((await POST(post(telling), at())).status).toBe(404);
    expect((await POST(post(telling), at("nope"))).status).toBe(404);
    expect((await GET(get(), at())).status).toBe(404);
  });

  it("puts the database's refusals into words", async () => {
    signedIn({ "rpc.tell_school_child_leaving": { data: null, error: { code: "23514", hint: "child_leaving_open" } } });
    const open = await POST(post(telling), at());
    expect(open.status).toBe(409);
    // The other parent told the school first: the page reads the section again to show that notice.
    expect(await open.json()).toEqual({ ok: false, error: w.open("Aarav"), field: null, stale: true });
    signedIn({ "rpc.tell_school_child_leaving": { data: null, error: { code: "42501", hint: "child_leaving_not_yours" } } });
    expect((await POST(post(telling), at())).status).toBe(404);
  });

  it("asks for a fresh key", async () => {
    signedIn();
    expect((await POST(post({ ...telling, requestKey: "x" }), at())).status).toBe(400);
  });
});
