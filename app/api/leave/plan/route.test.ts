import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LEAVE_COPY } from "@/app/[school]/leave/copy";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * Rahat writing its plan for a long leave, as the page asks for it, with "who is
 * asking", the plan's reads and the model stood in for: who may have it
 * written, one writing at a time, and what is kept. The limits themselves are
 * the database's (long_leave_plan_begin(), migration 20261224150000, the
 * tenant-isolation suite).
 */

const { mockStaffForAction, mockLeaves, mockFacts, mockWrite, server } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockLeaves: vi.fn(),
  mockFacts: vi.fn(),
  mockWrite: vi.fn(),
  server: { client: null as unknown },
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("@/lib/attendance/register", () => ({ todayInIndia: () => "2026-12-22" }));
vi.mock("@/app/[school]/calendar-reads", () => ({ schoolCalendars: async () => [] }));
vi.mock("@/app/[school]/leave/plan-read", () => ({ readLongLeavesIPlan: mockLeaves, readLongLeaveFacts: mockFacts }));
vi.mock("@/lib/leave/rahat-plan-writer", () => ({ writeRahatPlan: mockWrite }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => server.client }));

import { LONG_LEAVE_PLAN_MODEL } from "@/lib/ai-models";
import { POST } from "./route";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [SCHOOL, SHARMA, WRITING] = [id(1), id(2), id(3)];
const E = LEAVE_COPY.errors;
/** What the page is told, as it asks: whose leave and its first day. */
async function writeLongLeavePlan(school: string, input: { staffId: string; startsOn: string }) {
  const res = await POST(new Request("http://localhost/api/leave/plan", { method: "POST", body: JSON.stringify({ school, ...input }) }));
  const body = (await res.json()) as { ok: boolean; error?: string };
  expect(res.ok).toBe(body.ok);
  return body;
}
const INPUT = { staffId: SHARMA, startsOn: "2027-01-04" };
const FROM = { v: 1, dates: "a", classes: "b", free: "c", away: "d", rules: "e", duties: "f", events: "g" };
const PLAN = { summary: "x", groups: [], posts: [], papers: [], duties: [], events: [] };

function setup(responses: MockResponses = {}) {
  const db = createMockSupabase({ responses: { "rpc.long_leave_plan_begin": { data: WRITING }, "rpc.long_leave_plan_save": { data: true }, ...responses } });
  server.client = db;
  return () => db.calls.filter((c) => c.method === "rpc").map((c) => [c.table, c.args[0]]);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("LONG_LEAVE_PLAN", "on");
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase: {}, schoolId: SCHOOL, staffId: id(4) } });
  mockLeaves.mockResolvedValue([{ staffId: SHARMA, name: "Asha Sharma", startsOn: "2027-01-04", endsOn: "2027-03-31", waiting: false, arranges: true }]);
  mockFacts.mockResolvedValue({ facts: { the: "facts" }, from: FROM });
  mockWrite.mockResolvedValue({ plan: PLAN, failed: null, problems: [], usage: { inputTokens: 1, outputTokens: 1 } });
});
afterEach(() => vi.unstubAllEnvs());

describe("writing Rahat's plan for a long leave", () => {
  it("says it begins, asks the model with her facts, and keeps the plan with its model", async () => {
    const rpcs = setup();
    expect(await writeLongLeavePlan("sunrise", INPUT)).toEqual({ ok: true });
    expect(mockWrite.mock.calls).toEqual([[{ the: "facts" }]]);
    expect(rpcs()).toEqual([
      ["rpc.long_leave_plan_begin", { p_school: SCHOOL, p_staff: SHARMA, p_starts_on: "2027-01-04", p_from: JSON.stringify(FROM) }],
      ["rpc.long_leave_plan_save", { p_writing: WRITING, p_plan: PLAN, p_model: LONG_LEAVE_PLAN_MODEL }],
    ]);
  });

  it("check 7: someone who sees no plan for her leave, as Mr Verma before it is approved, has nothing read, sent or written", async () => {
    const rpcs = setup();
    mockLeaves.mockResolvedValue([]);
    expect(await writeLongLeavePlan("sunrise", INPUT)).toEqual({ ok: false, error: E.planNotSeen });
    expect(mockFacts).not.toHaveBeenCalled();
    expect(mockWrite).not.toHaveBeenCalled();
    expect(rpcs()).toEqual([]);
  });

  it("of Mrs Sharma's two long leaves, the plan is written for the one asked about", async () => {
    setup();
    const second = { staffId: SHARMA, name: "Asha Sharma", startsOn: "2027-07-01", endsOn: "2027-08-31", waiting: false, arranges: true };
    mockLeaves.mockResolvedValue([{ ...second, startsOn: "2027-01-04", endsOn: "2027-03-31" }, second]);
    expect(await writeLongLeavePlan("sunrise", { ...INPUT, startsOn: "2027-07-01" })).toEqual({ ok: true });
    expect(mockFacts.mock.calls[0]![1]).toEqual(second);
    expect(await writeLongLeavePlan("sunrise", { ...INPUT, startsOn: "2027-05-01" })).toEqual({ ok: false, error: E.planNotSeen });
  });

  it("while one is being written, or after six in a day, the model is not asked", async () => {
    setup({ "rpc.long_leave_plan_begin": { data: null } });
    expect(await writeLongLeavePlan("sunrise", INPUT)).toEqual({ ok: false, error: E.planWriting });
    expect(mockWrite).not.toHaveBeenCalled();
  });

  it("check 9: a writing that failed is recorded with no plan, so the page can say so", async () => {
    const rpcs = setup();
    mockWrite.mockResolvedValue({ plan: null, failed: "check", problems: [["x"], ["y"]], usage: { inputTokens: 1, outputTokens: 1 } });
    expect(await writeLongLeavePlan("sunrise", INPUT)).toEqual({ ok: false, error: E.planNotWritten });
    expect(rpcs()[1]).toEqual(["rpc.long_leave_plan_save", { p_writing: WRITING, p_plan: null, p_model: null }]);
  });

  it("a plan the database no longer keeps, as when the leave was cancelled meanwhile, is told as not written", async () => {
    setup({ "rpc.long_leave_plan_save": { data: false } });
    expect(await writeLongLeavePlan("sunrise", INPUT)).toEqual({ ok: false, error: E.planNotWritten });
  });

  it("switched off, or with an address that names no leave, it does nothing at all", async () => {
    const rpcs = setup();
    expect(await writeLongLeavePlan("sunrise", { staffId: "x", startsOn: "2027-01-04" })).toEqual({ ok: false, error: E.tryAgain });
    vi.stubEnv("LONG_LEAVE_PLAN", "off");
    expect(await writeLongLeavePlan("sunrise", INPUT)).toEqual({ ok: false, error: E.tryAgain });
    expect(mockStaffForAction).not.toHaveBeenCalled();
    expect(rpcs()).toEqual([]);
  });

  it("someone signed out, not on this school's staff, or sending something else gets words and a refusal, and nothing is read", async () => {
    const rpcs = setup();
    const status = async (body: unknown) => (await POST(new Request("http://localhost/api/leave/plan", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }))).status;
    for (const body of ["not json", "null", {}, { school: "sunrise" }, { school: 7, ...INPUT }, { school: "", ...INPUT }, { school: "sunrise", staffId: SHARMA, startsOn: 4 }]) expect(await status(body), JSON.stringify(body)).toBe(400);
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "sign_in" });
    expect(await writeLongLeavePlan("sunrise", INPUT)).toEqual({ ok: false, error: E.signIn });
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "not_staff" });
    expect(await writeLongLeavePlan("sunrise", INPUT)).toEqual({ ok: false, error: E.notStaff });
    expect(mockLeaves).not.toHaveBeenCalled();
    expect(rpcs()).toEqual([]);
  });

  it("a database that will not begin or keep the plan ends in words, never a crash", async () => {
    setup({ "rpc.long_leave_plan_begin": { error: { message: "x" } } });
    expect(await writeLongLeavePlan("sunrise", INPUT)).toEqual({ ok: false, error: E.tryAgain });
    setup({ "rpc.long_leave_plan_save": { error: { message: "x" } } });
    expect(await writeLongLeavePlan("sunrise", INPUT)).toEqual({ ok: false, error: E.tryAgain });
  });
});
