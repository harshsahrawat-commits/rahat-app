import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * The Timetable actions of School set-up with Supabase and the admin gate
 * mocked. The database's own rules (only the admin writes, no two periods of
 * a session overlap, a period keeps its session) are proven in the RLS suite
 * ("the timetable and cover"); here: the checks that come first, what is
 * written, the events ledger, how each refusal is put into words, and that a
 * failed read answers "couldn't reach" (#142).
 */

const { mockGateAdmin, mockRevalidatePath, mockRecordEvent } = vi.hoisted(() => ({
  mockGateAdmin: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockRecordEvent: vi.fn(),
}));
vi.mock("@/app/[school]/admin/action-gate", () => ({ gateAdmin: mockGateAdmin }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/events", () => ({ recordEvent: mockRecordEvent }));

import { addPeriod, addRoom, removePeriod, removeRoom, renameRoom, updatePeriod } from "./setup-timetable";

const SCHOOL = "school-1";
const STAFF = "staff-admin";
const NOT_ADMIN = "Only your school's admin can change this.";
const COULDNT_REACH = "Couldn't reach Rahat just now. Try again.";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SESSION = id(1);
const PERIOD = id(2);
const OTHER = id(3);
const ROOM = id(4);

function setup(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "admin-user" }, responses });
  mockGateAdmin.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: STAFF } });
  return supabase;
}

function callsOf(supabase: ReturnType<typeof setup>, table: string, method: string): CallRecord[] {
  return supabase.callsFor(table).filter((c) => c.method === method);
}

const period = { name: " Period 1 ", startsAt: "8:00", endsAt: "08:40" };
const periodTwo = { id: OTHER, name: "Period 2", starts_at: "08:40:00", ends_at: "09:20:00" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("addPeriod", () => {
  it("checks the form before asking anything", async () => {
    setup();
    expect(await addPeriod("sunrise", SESSION, { ...period, name: "  " })).toMatchObject({ ok: false, field: "name" });
    expect(await addPeriod("sunrise", SESSION, { ...period, name: "x".repeat(31) })).toMatchObject({ ok: false, field: "name" });
    expect(await addPeriod("sunrise", SESSION, { ...period, startsAt: "" })).toEqual({
      ok: false,
      error: "Give the time the period starts and the time it ends.",
      field: "times",
    });
    expect(await addPeriod("sunrise", SESSION, { ...period, endsAt: "08:00" })).toEqual({
      ok: false,
      error: "A period ends after it starts.",
      field: "times",
    });
    expect(await addPeriod("sunrise", "not-an-id", period)).toMatchObject({ ok: false });
    expect(mockGateAdmin).not.toHaveBeenCalled();
  });

  it("adds the period to this school's session, and records it", async () => {
    const supabase = setup({
      "academic_sessions.select": { data: { id: SESSION } },
      "timetable_periods.select": { data: [periodTwo] },
      "timetable_periods.insert": { data: { id: PERIOD } },
    });
    expect(await addPeriod("sunrise", SESSION, period)).toEqual({ ok: true, id: PERIOD });
    expect(callsOf(supabase, "timetable_periods", "insert")[0]!.args[0]).toEqual({
      school_id: SCHOOL,
      session_id: SESSION,
      name: "Period 1",
      starts_at: "08:00",
      ends_at: "08:40",
    });
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "timetable_period.added", entityId: PERIOD });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("names the period a new one would overlap, and writes nothing", async () => {
    const supabase = setup({
      "academic_sessions.select": { data: { id: SESSION } },
      "timetable_periods.select": { data: [periodTwo] },
    });
    expect(await addPeriod("sunrise", SESSION, { ...period, endsAt: "08:50" })).toEqual({
      ok: false,
      error:
        "This overlaps Period 2 (8:40 am to 9:20 am). One period can end as the next begins; change the other period's times first if they move.",
      field: "times",
    });
    expect(callsOf(supabase, "timetable_periods", "insert")).toHaveLength(0);
  });

  it("answers a session that has gone, and a failed read", async () => {
    setup({ "academic_sessions.select": { data: null } });
    expect(await addPeriod("sunrise", SESSION, period)).toEqual({
      ok: false,
      error: "This session is no longer there. The page has been brought up to date.",
    });
    setup({ "academic_sessions.select": { error: { code: "08006", message: "connection failure" } } });
    expect(await addPeriod("sunrise", SESSION, period)).toEqual({ ok: false, error: COULDNT_REACH });
    setup({ "academic_sessions.select": { data: { id: SESSION } }, "timetable_periods.select": { error: { code: "08006" } } });
    expect(await addPeriod("sunrise", SESSION, period)).toEqual({ ok: false, error: COULDNT_REACH });
  });

  it("puts the database's refusals into words", async () => {
    const ready = { "academic_sessions.select": { data: { id: SESSION } }, "timetable_periods.select": { data: [] } };
    setup({ ...ready, "timetable_periods.insert": { error: { code: "23505", message: "duplicate key" } } });
    expect(await addPeriod("sunrise", SESSION, period)).toEqual({
      ok: false,
      error: "This session already has a period with that name.",
      field: "name",
    });
    setup({ ...ready, "timetable_periods.insert": { error: { code: "23514", hint: "period_overlap" } } });
    expect(await addPeriod("sunrise", SESSION, period)).toMatchObject({ ok: false, field: "times" });
    setup({ ...ready, "timetable_periods.insert": { error: { code: "42501" } } });
    expect(await addPeriod("sunrise", SESSION, period)).toEqual({ ok: false, error: NOT_ADMIN });
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });
});

describe("updatePeriod and removePeriod", () => {
  it("changes a period's name and times in place, never counting the period against itself", async () => {
    // The period itself is read with maybeSingle(); the session's periods as a list.
    const supabase = setup({
      "timetable_periods.select": (chain) =>
        chain.some((c) => c.method === "maybeSingle")
          ? { data: { id: PERIOD, session_id: SESSION, name: "Period 1", starts_at: "08:00:00", ends_at: "08:40:00" } }
          : { data: [{ id: PERIOD, name: "Period 1", starts_at: "08:00:00", ends_at: "08:40:00" }, periodTwo] },
      "timetable_periods.update": { data: { id: PERIOD } },
    });
    expect(await updatePeriod("sunrise", PERIOD, { name: "Period 1", startsAt: "07:50", endsAt: "08:40" })).toEqual({
      ok: true,
      id: PERIOD,
    });
    expect(callsOf(supabase, "timetable_periods", "update")[0]!.args[0]).toEqual({
      name: "Period 1",
      starts_at: "07:50",
      ends_at: "08:40",
    });
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "timetable_period.changed", entityId: PERIOD });
  });

  it("answers a period that has gone", async () => {
    setup({ "timetable_periods.select": { data: null } });
    expect(await updatePeriod("sunrise", PERIOD, period)).toEqual({
      ok: false,
      error: "This period is no longer there. The page has been brought up to date.",
    });
    setup({ "timetable_periods.delete": { data: null } });
    expect(await removePeriod("sunrise", PERIOD)).toMatchObject({ ok: false });
  });

  it("removes a period no lesson uses, and keeps one a lesson uses", async () => {
    setup({ "timetable_periods.delete": { data: { id: PERIOD, session_id: SESSION, name: "Period 1" } } });
    expect(await removePeriod("sunrise", PERIOD)).toEqual({ ok: true, id: PERIOD });
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "timetable_period.removed" });
    setup({ "timetable_periods.delete": { error: { code: "23503", message: "violates foreign key constraint" } } });
    expect(await removePeriod("sunrise", PERIOD)).toEqual({
      ok: false,
      error: "Lessons are timetabled in this period, so it stays.",
    });
  });
});

describe("rooms", () => {
  it("adds, renames and removes a room of this school, and records each", async () => {
    let supabase = setup({ "rooms.insert": { data: { id: ROOM } } });
    expect(await addRoom("sunrise", { name: "  Physics lab " })).toEqual({ ok: true, id: ROOM });
    expect(callsOf(supabase, "rooms", "insert")[0]!.args[0]).toEqual({ school_id: SCHOOL, name: "Physics lab" });
    supabase = setup({ "rooms.update": { data: { id: ROOM } } });
    expect(await renameRoom("sunrise", ROOM, { name: "Chemistry lab" })).toEqual({ ok: true, id: ROOM });
    expect(callsOf(supabase, "rooms", "update")[0]!.args[0]).toEqual({ name: "Chemistry lab" });
    setup({ "rooms.delete": { data: { id: ROOM, name: "Chemistry lab" } } });
    expect(await removeRoom("sunrise", ROOM)).toEqual({ ok: true, id: ROOM });
    expect(mockRecordEvent.mock.calls.map((c) => c[1].action)).toEqual(["room.added", "room.renamed", "room.removed"]);
  });

  it("checks the name first and puts refusals into words", async () => {
    setup();
    expect(await addRoom("sunrise", { name: " " })).toMatchObject({ ok: false, field: "name" });
    expect(await addRoom("sunrise", { name: "x".repeat(41) })).toMatchObject({ ok: false, field: "name" });
    expect(mockGateAdmin).not.toHaveBeenCalled();
    setup({ "rooms.insert": { error: { code: "23505" } } });
    expect(await addRoom("sunrise", { name: "Room 12" })).toEqual({
      ok: false,
      error: "Your school already has a room with that name.",
      field: "name",
    });
    setup({ "rooms.delete": { error: { code: "23503" } } });
    expect(await removeRoom("sunrise", ROOM)).toEqual({ ok: false, error: "Lessons are timetabled in this room, so it stays." });
    setup({ "rooms.update": { data: null } });
    expect(await renameRoom("sunrise", ROOM, { name: "Room 12" })).toEqual({
      ok: false,
      error: "This room is no longer there. The page has been brought up to date.",
    });
  });
});
