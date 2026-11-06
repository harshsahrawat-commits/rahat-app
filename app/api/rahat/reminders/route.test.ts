import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BAR_WORDS } from "@/lib/agent/bar-words";
import { LATER_MS, REMINDER_WORDS } from "@/lib/reminders/view";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockStaffForAction } = vi.hoisted(() => ({ mockStaffForAction: vi.fn() }));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
// The presses share the cards' tap check; the cards' own records and changes are never reached.
vi.mock("@/lib/agent/card-records", () => ({ supabaseCardStore: () => ({}) }));
vi.mock("@/lib/agent/changes/carry-out", () => ({ changeRuntime: () => null }));

import { GET } from "./route";
import { POST } from "./act/route";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const REMINDER = "cccccccc-0000-4000-8000-000000000001";
const req = (query: string) => new Request(`http://localhost/api/rahat/reminders?${query}`);
const press = (body: unknown) => new Request("http://localhost/api/rahat/reminders/act", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

function staff(responses: MockResponses, user: { id: string } | null = { id: "teacher-1" }) {
  const supabase = createMockSupabase({ user, responses });
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "dev-school", staffId: "staff-1", role: "teacher", fullName: null, codes: [] } });
  return supabase;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-06T09:00:00Z"));
});
afterEach(() => vi.useRealTimers());

describe("GET /api/rahat/reminders", () => {
  it("lists the person's own reminders at the school, in words, never cached", async () => {
    const supabase = staff({
      "rahat_reminders.select": (chain) =>
        chain.some((c) => c.method === "not")
          ? { data: [{ id: REMINDER, words: "Call Aarav's mother", first_at: "2026-11-06T10:30:00Z", repeats: "weekly", due_at: "2026-11-06T10:30:00Z", done_at: null, stopped_at: null }], error: null }
          : { data: [], error: null },
    });
    const res = await GET(req("school=dev-school"));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toEqual({
      ok: true,
      reminders: [
        {
          id: REMINDER,
          words: "Call Aarav's mother",
          when: "Every Friday at 4 pm",
          next: "Friday, 6 November 2026 at 4 pm",
          due: false,
          doneOn: null,
          stoppedOn: null,
        },
      ],
    });
    expect(supabase.callsFor("rahat_reminders")).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }));
  });

  it("refuses no school, a signed-out person and someone not on the staff, and says when the read failed", async () => {
    expect((await GET(req(""))).status).toBe(400);
    mockStaffForAction.mockResolvedValueOnce({ ok: false, refusal: "sign_in" });
    expect((await GET(req("school=dev-school"))).status).toBe(401);
    mockStaffForAction.mockResolvedValueOnce({ ok: false, refusal: "not_staff" });
    expect((await GET(req("school=dev-school"))).status).toBe(403);
    staff({ "rahat_reminders.select": { data: null, error: { message: "timeout" } } });
    const failed = await GET(req("school=dev-school"));
    expect(failed.status).toBe(502);
    expect(await failed.json()).toEqual({ ok: false, error: BAR_WORDS.unreachable });
  });
});

describe("POST /api/rahat/reminders/act", () => {
  it("carries out Done, In an hour and Stop on the person's own reminder under their sign-in", async () => {
    const supabase = staff({
      "rpc.rahat_reminder_done": { data: null, error: null },
      "rpc.rahat_reminder_later": { data: null, error: null },
      "rpc.rahat_stop_reminder": { data: null, error: null },
    });
    for (const act of ["done", "later", "stop"]) {
      const res = await POST(press({ school: "dev-school", reminderId: REMINDER, act }));
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true });
    }
    expect(supabase.callsFor("rpc.rahat_reminder_done")).toEqual([expect.objectContaining({ args: [{ p_id: REMINDER }] })]);
    expect(supabase.callsFor("rpc.rahat_reminder_later")).toEqual([
      expect.objectContaining({ args: [{ p_id: REMINDER, p_until: new Date(Date.parse("2026-11-06T09:00:00Z") + LATER_MS).toISOString() }] }),
    ]);
    expect(LATER_MS).toBe(60 * 60_000);
    expect(supabase.callsFor("rpc.rahat_stop_reminder")).toEqual([expect.objectContaining({ args: [{ p_id: REMINDER }] })]);
  });

  it("says when the reminder is not theirs or has finished, and refuses what is not a press", async () => {
    staff({ "rpc.rahat_reminder_done": { data: null, error: { message: "no", hint: "reminder_not_yours" } } });
    const notMine = await POST(press({ school: "dev-school", reminderId: REMINDER, act: "done" }));
    expect(notMine.status).toBe(404);
    expect(await notMine.json()).toEqual({ ok: false, error: REMINDER_WORDS.notYours });
    staff({ "rpc.rahat_reminder_later": { data: null, error: { message: "no", hint: "reminder_finished" } } });
    const finished = await POST(press({ school: "dev-school", reminderId: REMINDER, act: "later" }));
    expect(finished.status).toBe(409);
    expect(await finished.json()).toEqual({ ok: false, error: REMINDER_WORDS.finished });
    staff({ "rpc.rahat_stop_reminder": { data: null, error: { message: "timeout" } } });
    expect((await POST(press({ school: "dev-school", reminderId: REMINDER, act: "stop" }))).status).toBe(502);
    expect((await POST(press({ school: "dev-school", reminderId: REMINDER, act: "snooze" }))).status).toBe(400);
    expect((await POST(press({ school: "dev-school", reminderId: "not-a-reminder", act: "done" }))).status).toBe(400);
    mockStaffForAction.mockResolvedValueOnce({ ok: false, refusal: "sign_in" });
    expect((await POST(press({ school: "dev-school", reminderId: REMINDER, act: "done" }))).status).toBe(401);
  });
});
