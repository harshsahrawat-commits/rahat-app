import { beforeEach, describe, expect, it, vi } from "vitest";
import { BAR_WORDS } from "@/lib/agent/bar-words";
import { SCHEDULED_WORDS } from "@/lib/agent/scheduled-view";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockStaffForAction, server } = vi.hoisted(() => ({ mockStaffForAction: vi.fn(), server: { current: null as unknown } }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => server.current }));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
// Stop shares the cards' tap check; the cards' own records and changes are never reached.
vi.mock("@/lib/agent/card-records", () => ({ supabaseCardStore: () => ({}) }));
vi.mock("@/lib/agent/changes/carry-out", () => ({ changeRuntime: () => null }));

import { GET } from "./route";
import { POST } from "./stop/route";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const TASK = "dddddddd-0000-4000-8000-000000000001";
const req = (query: string) => new Request(`http://localhost/api/rahat/scheduled?${query}`);
const stop = (body: unknown) => new Request("http://localhost/api/rahat/scheduled/stop", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

function staff(responses: MockResponses, user: { id: string } | null = { id: "teacher-1" }) {
  const supabase = createMockSupabase({ user, responses });
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "dev-school", staffId: "staff-1", role: "teacher", fullName: null, codes: [] } });
  return supabase;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  // Rahat's server finds no skill that only waits for its rule, unless a test says so.
  server.current = createMockSupabase({ user: null, responses: { "rahat_skills.select": { data: [], error: null } } });
});

describe("GET /api/rahat/scheduled", () => {
  it("lists the person's own scheduled tasks at the school, in words, never cached", async () => {
    const supabase = staff({
      "rahat_scheduled_tasks.select": {
        data: [
          {
            id: TASK,
            title: "Friday marks",
            words: "Tell me which of my tests still have missing marks",
            weekdays: [5],
            on_date: null,
            at_time: "15:00:00",
            next_run_at: "2026-11-06T09:30:00Z",
            last_run_at: "2026-10-30T09:31:00Z",
            last_run_id: "run-1",
            stopped_at: null,
            created_at: "2026-10-20T05:00:00Z",
          },
        ],
        error: null,
      },
      "rahat_runs.select": { data: [{ id: "run-1", chat_id: "chat-1" }], error: null },
    });
    const res = await GET(req("school=dev-school"));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toEqual({
      ok: true,
      tasks: [
        {
          id: TASK,
          title: "Friday marks",
          words: "Tell me which of my tests still have missing marks",
          when: "Every Friday at 3 pm",
          nextRun: "Friday, 6 November 2026 at 3 pm",
          lastRun: "Friday, 30 October 2026 at 3:01 pm",
          lastChatId: "chat-1",
          stoppedOn: null,
          skill: null,
          skillGone: false,
          skillWaits: false,
        },
      ],
    });
    // Tasks with no skill read no skills.
    expect(supabase.callsFor("rahat_skills")).toEqual([]);
    const asked = supabase.callsFor("rahat_scheduled_tasks");
    expect(asked).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }));
    expect(asked).toContainEqual(expect.objectContaining({ method: "eq", args: ["user_id", "teacher-1"] }));
    expect(asked).toContainEqual(expect.objectContaining({ method: "eq", args: ["side", "staff"] }));
  });

  const row = {
    title: "Friday absences",
    words: "Do my Friday absences",
    weekdays: [5],
    on_date: null,
    at_time: "15:00:00",
    next_run_at: "2026-11-06T09:30:00Z",
    last_run_at: null,
    last_run_id: null,
    stopped_at: null,
    created_at: "2026-10-20T05:00:00Z",
  };

  it("says a task waits, not that it is over, while its skill's rule is out of School rules for the person", async () => {
    const LATE_BUS = "eeeeeeee-0000-4000-8000-000000000003";
    staff({
      "rahat_scheduled_tasks.select": { data: [{ ...row, id: TASK, title: "Late bus", skill_id: LATE_BUS }], error: null },
      "rahat_skills.select": { data: [], error: null },
    });
    server.current = createMockSupabase({ user: null, responses: { "rahat_skills.select": { data: [{ id: LATE_BUS }], error: null } } });
    const { tasks } = await (await GET(req("school=dev-school"))).json();
    expect(tasks).toEqual([expect.objectContaining({ title: "Late bus", skill: null, skillGone: false, skillWaits: true, nextRun: null, stoppedOn: null })]);
    expect(SCHEDULED_WORDS.skillWaits).toBe("Its rule isn't in School rules for you now. Rahat will run it again once it is.");
  });

  it("names the skill a task follows while it is in use, and says when it no longer is", async () => {
    const IN_USE = "eeeeeeee-0000-4000-8000-000000000001";
    staff({
      "rahat_scheduled_tasks.select": {
        data: [
          { ...row, id: TASK, skill_id: IN_USE },
          { ...row, id: "dddddddd-0000-4000-8000-000000000002", title: "Old check", next_run_at: "2026-11-07T09:30:00Z", skill_id: "eeeeeeee-0000-4000-8000-000000000002" },
        ],
        error: null,
      },
      "rahat_skills.select": { data: [{ id: IN_USE, name: "Friday absences", scope: "personal", status: "active", origin: "asked", current_version: 1, proposed_by: null }], error: null },
      "rahat_skill_versions.select": { data: [{ id: "v1", skill_id: IN_USE, n: 1, steps: "List who was absent" }], error: null },
    });
    const body = await (await GET(req("school=dev-school"))).json();
    expect(body.tasks.map((t: Record<string, unknown>) => [t.title, t.skill, t.skillGone, t.nextRun])).toEqual([
      ["Friday absences", "Friday absences", false, "Friday, 6 November 2026 at 3 pm"],
      ["Old check", null, true, null],
    ]);
  });

  it("refuses no school, a signed-out person and someone not on the staff, and says when the read failed", async () => {
    expect((await GET(req(""))).status).toBe(400);
    mockStaffForAction.mockResolvedValueOnce({ ok: false, refusal: "sign_in" });
    expect((await GET(req("school=dev-school"))).status).toBe(401);
    mockStaffForAction.mockResolvedValueOnce({ ok: false, refusal: "not_staff" });
    expect((await GET(req("school=dev-school"))).status).toBe(403);
    staff({ "rahat_scheduled_tasks.select": { data: null, error: { message: "timeout" } } });
    const failed = await GET(req("school=dev-school"));
    expect(failed.status).toBe(502);
    expect(await failed.json()).toEqual({ ok: false, error: BAR_WORDS.unreachable });
  });
});

describe("POST /api/rahat/scheduled/stop", () => {
  it("stops the person's own task under their sign-in", async () => {
    const supabase = staff({ "rpc.rahat_stop_task": { data: null, error: null } });
    const res = await POST(stop({ school: "dev-school", taskId: TASK }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.rahat_stop_task")).toEqual([expect.objectContaining({ args: [{ p_task: TASK }] })]);
  });

  it("says when the task is not theirs, already stopped, or the press is not one", async () => {
    staff({ "rpc.rahat_stop_task": { data: null, error: { message: "no", hint: "rahat_not_yours" } } });
    const notMine = await POST(stop({ school: "dev-school", taskId: TASK }));
    expect(notMine.status).toBe(404);
    expect(await notMine.json()).toEqual({ ok: false, error: SCHEDULED_WORDS.notYours });
    staff({ "rpc.rahat_stop_task": { data: null, error: { message: "no", hint: "rahat_task_stopped" } } });
    expect((await POST(stop({ school: "dev-school", taskId: TASK }))).status).toBe(409);
    expect((await POST(stop({ school: "dev-school", taskId: "not-a-task" }))).status).toBe(400);
  });
});
