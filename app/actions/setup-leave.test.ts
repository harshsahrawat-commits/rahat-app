import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * The Leave actions of School set-up with Supabase and the admin gate
 * mocked. The database's own rules (only the admin writes, Rahat's key and
 * the school are never set, Leave without pay stays unpaid and in use, a
 * sick day only from paid yearly kinds) are proven in the RLS suite ("staff
 * leave"); here: the checks that come first, what is written, the events
 * ledger, how each refusal is put into words, and that a failed read
 * answers "couldn't reach" (#142).
 */

const { mockGateAdmin, mockRevalidatePath, mockRecordEvent } = vi.hoisted(() => ({
  mockGateAdmin: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockRecordEvent: vi.fn(),
}));
vi.mock("@/app/[school]/admin/action-gate", () => ({ gateAdmin: mockGateAdmin }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/events", () => ({ recordEvent: mockRecordEvent }));

import {
  addLeaveType,
  restoreLeaveType,
  retireLeaveType,
  saveSickDayOrder,
  setLeaveHolidays,
  setLeaveYear,
  setPersonLeaveDays,
  updateLeaveType,
} from "./setup-leave";

const SCHOOL = "school-1";
const STAFF = "staff-admin";
const NOT_ADMIN = "Only your school's admin can change this.";
const COULDNT_REACH = "Couldn't reach Rahat just now. Try again.";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const CASUAL = id(1);
const MEDICAL = id(2);
const UNPAID = id(3);
const EARNED = id(4);
const PERSON = id(5);

const row = (over: Record<string, unknown>) => ({
  id: CASUAL,
  built_in_key: "casual",
  name: "Casual leave",
  paid: true,
  allowance: "year",
  days: 12,
  counts: "school_days",
  emergency_order: 1,
  sort_order: 10,
  retired_at: null,
  ...over,
});
const casual = row({});
const medical = row({ id: MEDICAL, built_in_key: "medical", name: "Medical leave", days: 10, emergency_order: 2, sort_order: 20 });
const unpaid = row({
  id: UNPAID,
  built_in_key: "without_pay",
  name: "Leave without pay",
  paid: false,
  allowance: "none",
  days: null,
  emergency_order: null,
  sort_order: 60,
});
const earned = row({ id: EARNED, built_in_key: null, name: "Earned leave", days: 15, emergency_order: null, sort_order: 70 });

function setup(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "admin-user" }, responses });
  mockGateAdmin.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: STAFF } });
  return supabase;
}

function callsOf(supabase: ReturnType<typeof setup>, table: string, method: string): CallRecord[] {
  return supabase.callsFor(table).filter((c) => c.method === method);
}

const kind = { name: " Earned  leave ", paid: true, allowance: "year", days: "15", counts: "school_days" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("addLeaveType", () => {
  it("checks the form before asking anything", async () => {
    setup();
    expect(await addLeaveType("sunrise", { ...kind, name: " " })).toMatchObject({ ok: false, field: "name" });
    expect(await addLeaveType("sunrise", { ...kind, days: "" })).toEqual({
      ok: false,
      error: "Give the number of days.",
      field: "value",
    });
    expect(await addLeaveType("sunrise", { ...kind, days: "7.25" })).toMatchObject({ ok: false, field: "value" });
    expect(await addLeaveType("sunrise", { ...kind, allowance: "month" })).toEqual({
      ok: false,
      error: "Choose one of the options.",
    });
    expect(mockGateAdmin).not.toHaveBeenCalled();
  });

  it("adds the kind last in this school's list, and records it", async () => {
    const supabase = setup({
      "leave_types.select": (chain) =>
        chain.some((c) => c.method === "insert") ? { data: { id: EARNED } } : { data: [{ sort_order: 60 }] },
      "leave_types.insert": { data: { id: EARNED } },
    });
    expect(await addLeaveType("sunrise", kind)).toEqual({ ok: true, id: EARNED });
    expect(callsOf(supabase, "leave_types", "insert")[0]!.args[0]).toEqual({
      school_id: SCHOOL,
      name: "Earned leave",
      paid: true,
      allowance: "year",
      days: 15,
      counts: "school_days",
      sort_order: 70,
    });
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "leave_type.added", entityId: EARNED });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("says a name in use is in use, and a refused write is the admin's", async () => {
    setup({ "leave_types.insert": { error: { code: "23505", message: "duplicate" } } });
    expect(await addLeaveType("sunrise", kind)).toEqual({
      ok: false,
      error: "Another kind of leave in use already has this name.",
      field: "name",
    });
    setup({ "leave_types.insert": { error: { code: "42501", message: "rls" } } });
    expect(await addLeaveType("sunrise", kind)).toEqual({ ok: false, error: NOT_ADMIN });
  });

  it("answers couldn't reach when the list cannot be read", async () => {
    setup({ "leave_types.select": { error: { message: "down" } } });
    expect(await addLeaveType("sunrise", kind)).toEqual({ ok: false, error: COULDNT_REACH });
  });

  it("passes the gate's refusal on", async () => {
    mockGateAdmin.mockResolvedValue({ ok: false, error: NOT_ADMIN });
    expect(await addLeaveType("sunrise", kind)).toEqual({ ok: false, error: NOT_ADMIN });
  });
});

describe("updateLeaveType", () => {
  it("changes the kind and keeps its place for a sick day while it still takes one", async () => {
    const supabase = setup({
      "leave_types.select": { data: casual },
      "leave_types.update": { data: { id: CASUAL } },
    });
    expect(await updateLeaveType("sunrise", CASUAL, { ...kind, name: "Casual leave", days: "8" })).toEqual({ ok: true });
    expect(callsOf(supabase, "leave_types", "update")[0]!.args[0]).toEqual({
      name: "Casual leave",
      paid: true,
      allowance: "year",
      days: 8,
      counts: "school_days",
      emergency_order: 1,
    });
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({
      action: "leave_type.changed",
      payload: { from: { days: 12 }, to: { days: 8 } },
    });
  });

  it("takes a kind that is now unpaid or per time out of the sick day's order", async () => {
    const supabase = setup({
      "leave_types.select": { data: casual },
      "leave_types.update": { data: { id: CASUAL } },
    });
    await updateLeaveType("sunrise", CASUAL, { ...kind, allowance: "each_time" });
    expect(callsOf(supabase, "leave_types", "update")[0]!.args[0]).toMatchObject({ emergency_order: null });
  });

  it("keeps Leave without pay unpaid and counting against nothing", async () => {
    const supabase = setup({ "leave_types.select": { data: unpaid }, "leave_types.update": { data: { id: UNPAID } } });
    expect(await updateLeaveType("sunrise", UNPAID, { ...kind, name: "Unpaid leave" })).toEqual({
      ok: false,
      error: "Leave without pay stays unpaid and is always there. Only its name and the days it counts change.",
    });
    expect(callsOf(supabase, "leave_types", "update")).toHaveLength(0);
    expect(
      await updateLeaveType("sunrise", UNPAID, { name: "Unpaid leave", paid: false, allowance: "none", days: "", counts: "all_days" }),
    ).toEqual({ ok: true });
  });

  it("says a kind that is gone is gone, and a failed read could not reach", async () => {
    setup({ "leave_types.select": { data: null } });
    expect(await updateLeaveType("sunrise", CASUAL, kind)).toEqual({
      ok: false,
      error: "That kind of leave is no longer here. Reload the page.",
    });
    expect(await updateLeaveType("sunrise", "not-an-id", kind)).toMatchObject({ ok: false });
    setup({ "leave_types.select": { error: { message: "down" } } });
    expect(await updateLeaveType("sunrise", CASUAL, kind)).toEqual({ ok: false, error: COULDNT_REACH });
  });
});

describe("retireLeaveType and restoreLeaveType", () => {
  it("stops using a kind, taking it out of the sick day's order, and records it", async () => {
    const supabase = setup({ "leave_types.select": { data: medical }, "leave_types.update": { data: { id: MEDICAL } } });
    expect(await retireLeaveType("sunrise", MEDICAL)).toEqual({ ok: true });
    const set = callsOf(supabase, "leave_types", "update")[0]!.args[0] as Record<string, unknown>;
    expect(set.emergency_order).toBeNull();
    expect(typeof set.retired_at).toBe("string");
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "leave_type.retired", entityId: MEDICAL });
  });

  it("never stops Leave without pay", async () => {
    const supabase = setup({ "leave_types.select": { data: unpaid } });
    expect(await retireLeaveType("sunrise", UNPAID)).toMatchObject({ ok: false });
    expect(callsOf(supabase, "leave_types", "update")).toHaveLength(0);
  });

  it("uses a kind again, unless its name is now in use", async () => {
    const retired = { ...earned, retired_at: "2026-11-01T00:00:00Z" };
    let supabase = setup({ "leave_types.select": { data: retired }, "leave_types.update": { data: { id: EARNED } } });
    expect(await restoreLeaveType("sunrise", EARNED)).toEqual({ ok: true });
    expect(callsOf(supabase, "leave_types", "update")[0]!.args[0]).toEqual({ retired_at: null });
    supabase = setup({ "leave_types.select": { data: retired }, "leave_types.update": { error: { code: "23505" } } });
    expect(await restoreLeaveType("sunrise", EARNED)).toMatchObject({
      ok: false,
      error: "Another kind of leave in use already has this name.",
    });
  });
});

describe("saveSickDayOrder", () => {
  it("clears the places, then sets them in the order chosen, and records it", async () => {
    const supabase = setup({
      "leave_types.select": (chain) =>
        chain.some((c) => c.method === "update") ? { data: { id: "x" } } : { data: [casual, medical, unpaid, earned] },
      "leave_types.update": { data: { id: "x" } },
    });
    expect(await saveSickDayOrder("sunrise", { [MEDICAL]: 1, [CASUAL]: 2, [EARNED]: 3 })).toEqual({ ok: true });
    const updates = callsOf(supabase, "leave_types", "update").map((c) => c.args[0]);
    expect(updates).toEqual([{ emergency_order: null }, { emergency_order: 1 }, { emergency_order: 2 }, { emergency_order: 3 }]);
    const ids = supabase
      .callsFor("leave_types")
      .filter((c) => c.method === "eq" && c.args[0] === "id")
      .map((c) => c.args[1]);
    expect(ids).toEqual([MEDICAL, CASUAL, EARNED]);
    expect(callsOf(supabase, "leave_types", "in").map((c) => c.args)).toEqual([["id", [CASUAL, MEDICAL, EARNED]]]);
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({
      action: "leave_type.sick_day_order",
      payload: { from: [CASUAL, MEDICAL], to: [MEDICAL, CASUAL, EARNED] },
    });
  });

  it("touches only the kinds whose place changes", async () => {
    const supabase = setup({
      "leave_types.select": { data: [casual, medical, unpaid, earned] },
      "leave_types.update": { data: { id: "x" } },
    });
    // Casual stays first; Medical leaves the order and Earned takes second.
    expect(await saveSickDayOrder("sunrise", { [CASUAL]: 1, [MEDICAL]: null, [EARNED]: 2 })).toEqual({ ok: true });
    expect(callsOf(supabase, "leave_types", "in").map((c) => c.args)).toEqual([["id", [MEDICAL, EARNED]]]);
    expect(callsOf(supabase, "leave_types", "update").map((c) => c.args[0])).toEqual([
      { emergency_order: null },
      { emergency_order: 2 },
    ]);
    const ids = supabase
      .callsFor("leave_types")
      .filter((c) => c.method === "eq" && c.args[0] === "id")
      .map((c) => c.args[1]);
    expect(ids).toEqual([EARNED]);
  });

  it("puts the order back when a write fails part way, and says two saves met at the same moment", async () => {
    let refused = false;
    const supabase = setup({
      "leave_types.select": { data: [casual, medical, unpaid, earned] },
      "leave_types.update": (chain) => {
        const placing = chain.find((c) => c.method === "update")!.args[0] as { emergency_order: number | null };
        const kind = chain.find((c) => c.method === "eq" && c.args[0] === "id")?.args[1];
        if (!refused && kind === CASUAL && placing.emergency_order === 2) {
          refused = true;
          return { error: { code: "23505", message: "duplicate key value violates unique constraint" } };
        }
        return { data: { id: "x" } };
      },
    });
    expect(await saveSickDayOrder("sunrise", { [MEDICAL]: 1, [CASUAL]: 2 })).toEqual({
      ok: false,
      error: "Someone else saved the order at the same moment. Reload the page and choose again.",
    });
    // Medical first went in; Casual's place was refused; then both went back: Casual 1, Medical 2.
    expect(callsOf(supabase, "leave_types", "update").map((c) => c.args[0])).toEqual([
      { emergency_order: null },
      { emergency_order: 1 },
      { emergency_order: 2 },
      { emergency_order: null },
      { emergency_order: 1 },
      { emergency_order: 2 },
    ]);
    const ids = supabase
      .callsFor("leave_types")
      .filter((c) => c.method === "eq" && c.args[0] === "id")
      .map((c) => c.args[1]);
    expect(ids).toEqual([MEDICAL, CASUAL, CASUAL, MEDICAL]);
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  it("writes nothing when the order is unchanged, and leaves out kinds a sick day never takes", async () => {
    const supabase = setup({ "leave_types.select": { data: [casual, medical, unpaid] } });
    expect(await saveSickDayOrder("sunrise", { [CASUAL]: 1, [MEDICAL]: 2, [UNPAID]: 3 })).toEqual({ ok: true });
    expect(callsOf(supabase, "leave_types", "update")).toHaveLength(0);
  });

  it("refuses a kind that is not the school's, and answers couldn't reach on a failed read", async () => {
    setup({ "leave_types.select": { data: [casual] } });
    expect(await saveSickDayOrder("sunrise", { [id(99)]: 1 })).toEqual({
      ok: false,
      error: "A kind of leave has changed. Reload the page.",
    });
    setup({ "leave_types.select": { error: { message: "down" } } });
    expect(await saveSickDayOrder("sunrise", {})).toEqual({ ok: false, error: COULDNT_REACH });
  });
});

describe("setPersonLeaveDays", () => {
  const YEAR = "2026-04-01";

  it("checks the days before asking anything", async () => {
    setup();
    expect(await setPersonLeaveDays("sunrise", PERSON, CASUAL, YEAR, { days: "7.3", before: "" })).toEqual({
      ok: false,
      error: "Days are whole or half, from 0 to 366, such as 12 or 7.5.",
      field: "value",
    });
    expect(await setPersonLeaveDays("sunrise", "nope", CASUAL, YEAR, { days: "", before: "" })).toMatchObject({ ok: false });
    expect(mockGateAdmin).not.toHaveBeenCalled();
  });

  it("sets their own days, empty keeping the kind's, and records it", async () => {
    const supabase = setup({ "rpc.set_leave_staff_days": { data: null } });
    expect(await setPersonLeaveDays("sunrise", PERSON, CASUAL, YEAR, { days: "", before: "3" })).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.set_leave_staff_days")[0]!.args[0]).toEqual({
      p_school: SCHOOL,
      p_staff: PERSON,
      p_type: CASUAL,
      p_year_starts_on: YEAR,
      p_days: null,
      p_taken_before: 3,
    });
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "leave_staff_days.set", entityId: PERSON });
  });

  it("puts the database's refusals into words", async () => {
    setup({ "rpc.set_leave_staff_days": { error: { hint: "leave_not_yours" } } });
    expect(await setPersonLeaveDays("sunrise", PERSON, CASUAL, YEAR, { days: "8", before: "" })).toEqual({
      ok: false,
      error: NOT_ADMIN,
    });
    setup({ "rpc.set_leave_staff_days": { error: { hint: "leave_type" } } });
    expect(await setPersonLeaveDays("sunrise", PERSON, CASUAL, YEAR, { days: "8", before: "" })).toEqual({
      ok: false,
      error: "That person or kind of leave is no longer here. Reload the page.",
    });
    // The leave year the page sent was refused (#875): the person and the
    // kind are still there, so the words must not say they are gone.
    setup({ "rpc.set_leave_staff_days": { error: { hint: "leave_year" } } });
    expect(await setPersonLeaveDays("sunrise", PERSON, CASUAL, YEAR, { days: "8", before: "" })).toEqual({
      ok: false,
      error:
        "These days couldn't be saved for this leave year. Reload the page. If today falls between two academic sessions, set them once the next session has begun.",
    });
    setup({ "rpc.set_leave_staff_days": { error: { message: "down" } } });
    expect(await setPersonLeaveDays("sunrise", PERSON, CASUAL, YEAR, { days: "8", before: "" })).toEqual({
      ok: false,
      error: "Couldn't save. Try again in a moment.",
    });
  });
});

describe("setLeaveYear: Mrs Rao (admin) chooses when the school's leave year begins", () => {
  const CHOOSE = "Choose a month, or Academic session.";

  it("refuses a month that is not one of the twelve before asking anything", async () => {
    setup();
    for (const bad of ["13", "0", "x", "", "01"]) {
      expect(await setLeaveYear("sunrise", bad)).toEqual({ ok: false, error: CHOOSE, field: "value" });
    }
    expect(mockGateAdmin).not.toHaveBeenCalled();
  });

  it("sends 1 for January, and nothing for the academic session", async () => {
    const supabase = setup({ "rpc.set_leave_year": { data: "2027-01-01" } });
    expect(await setLeaveYear("sunrise", "1")).toEqual({ ok: true });
    expect(await setLeaveYear("sunrise", "session")).toEqual({ ok: true });
    expect(await setLeaveYear("sunrise", "12")).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.set_leave_year").map((c) => c.args[0])).toEqual([
      { p_school: SCHOOL, p_month: 1 },
      { p_school: SCHOOL, p_month: null },
      { p_school: SCHOOL, p_month: 12 },
    ]);
  });

  it("puts the database's refusals into words", async () => {
    setup({ "rpc.set_leave_year": { error: { hint: "leave_not_yours" } } });
    expect(await setLeaveYear("sunrise", "1")).toEqual({ ok: false, error: NOT_ADMIN });
    setup({ "rpc.set_leave_year": { error: { hint: "leave_year_month" } } });
    expect(await setLeaveYear("sunrise", "1")).toEqual({ ok: false, error: CHOOSE, field: "value" });
    setup({ "rpc.set_leave_year": { error: { message: "down" } } });
    expect(await setLeaveYear("sunrise", "1")).toEqual({ ok: false, error: "Couldn't save. Try again in a moment." });
  });

  it("only the admin may change it", async () => {
    setup();
    mockGateAdmin.mockResolvedValue({ ok: false, error: NOT_ADMIN });
    expect(await setLeaveYear("sunrise", "1")).toEqual({ ok: false, error: NOT_ADMIN });
  });
});

describe("setLeaveHolidays: Mrs Rao (admin) chooses whether the holidays inside one leave count", () => {
  const CHOOSE = "Choose Counted or Not counted.";

  it("refuses anything but Counted or Not counted before asking anything", async () => {
    setup();
    for (const bad of ["", "yes", "true", "1", "ON"]) {
      expect(await setLeaveHolidays("sunrise", bad)).toEqual({ ok: false, error: CHOOSE, field: "value" });
    }
    expect(mockGateAdmin).not.toHaveBeenCalled();
  });

  it("sends true for Counted and false for Not counted", async () => {
    const supabase = setup({ "rpc.set_leave_holidays": { data: "2027-04-01" } });
    expect(await setLeaveHolidays("sunrise", "on")).toEqual({ ok: true });
    expect(await setLeaveHolidays("sunrise", "off")).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.set_leave_holidays").map((c) => c.args[0])).toEqual([
      { p_school: SCHOOL, p_counts: true },
      { p_school: SCHOOL, p_counts: false },
    ]);
  });

  it("puts the database's refusals into words", async () => {
    setup({ "rpc.set_leave_holidays": { error: { hint: "leave_not_yours" } } });
    expect(await setLeaveHolidays("sunrise", "on")).toEqual({ ok: false, error: NOT_ADMIN });
    setup({ "rpc.set_leave_holidays": { error: { hint: "leave_holidays_choice" } } });
    expect(await setLeaveHolidays("sunrise", "on")).toEqual({ ok: false, error: CHOOSE, field: "value" });
    setup({ "rpc.set_leave_holidays": { error: { message: "down" } } });
    expect(await setLeaveHolidays("sunrise", "on")).toMatchObject({ ok: false });
  });

  it("someone who is not the admin is refused before anything is sent", async () => {
    setup();
    mockGateAdmin.mockResolvedValue({ ok: false, error: NOT_ADMIN });
    expect(await setLeaveHolidays("sunrise", "on")).toEqual({ ok: false, error: NOT_ADMIN });
  });
});
