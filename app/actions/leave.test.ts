import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * The leave actions with Supabase mocked: the checks that come before the
 * database, what each sends to apply_leave(), withdraw_leave(),
 * decide_leave(), cancel_leave() and leave_back_today(), and how a refusal is
 * put into words. The rules themselves are the database's (migration
 * 20261117060000) and are tested in the RLS suite.
 */

const { mockStaffForAction, mockRevalidatePath } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

import { LEAVE_COPY } from "@/app/[school]/leave/copy";
import { applyLeave, cancelLeave, correctEmergencyPay, decideEmergencyPay, decideLeave, leaveBackToday, withdrawLeave } from "./leave";

const SCHOOL = "11111111-1111-4111-8111-111111111111";
const SHARMA = "22222222-2222-4222-8222-222222222222";
const MEHTA = "33333333-3333-4333-8333-333333333333";
const CASUAL = "44444444-4444-4444-8444-444444444444";
const LEAVE = "55555555-5555-4555-8555-555555555555";
const KEY = "66666666-6666-4666-8666-666666666666";

function setup(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "u1" }, responses });
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: SHARMA, role: "teacher" } });
  return supabase;
}

const MINE = { staffId: null, typeId: CASUAL, startsOn: "2026-11-20", endsOn: "2026-11-21", half: null, note: null, key: KEY };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("applyLeave", () => {
  it("checks the form before asking anyone", async () => {
    setup();
    expect(await applyLeave("sunrise", { ...MINE, typeId: "" })).toEqual({ ok: false, error: "Choose a kind of leave." });
    expect(await applyLeave("sunrise", { ...MINE, staffId: "someone" })).toEqual({ ok: false, error: "Choose who the leave is for." });
    expect(await applyLeave("sunrise", { ...MINE, endsOn: "2026-11-19" })).toEqual({ ok: false, error: "Choose the first and last days." });
    expect(await applyLeave("sunrise", { ...MINE, half: "first" })).toEqual({
      ok: false,
      error: "Half a day is the first or the second half of one day.",
    });
    expect(await applyLeave("sunrise", { ...MINE, note: "x".repeat(301) })).toEqual({ ok: false, error: "A note is at most 300 characters." });
    expect(await applyLeave("sunrise", { ...MINE, key: "again" })).toMatchObject({ ok: false });
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });

  it("applies for herself by her own staff row, never one the page sent, then redraws", async () => {
    const supabase = setup({ "rpc.apply_leave": { data: LEAVE }, "staff_leaves.select": { data: { state: "applied" } } });
    expect(await applyLeave("sunrise", { ...MINE, note: "  Sister's wedding  " })).toEqual({ ok: true, approved: false, leaveId: LEAVE });
    expect(supabase.callsFor("rpc.apply_leave")[0]!.args[0]).toEqual({
      p_school: SCHOOL,
      p_staff: SHARMA,
      p_type: CASUAL,
      p_starts: "2026-11-20",
      p_ends: "2026-11-21",
      p_half: null,
      p_note: "Sister's wedding",
      p_key: KEY,
    });
    // Whether it was approved as she applied is read from her own row.
    expect(supabase.callsFor("staff_leaves")).toContainEqual(expect.objectContaining({ method: "eq", args: ["staff_id", SHARMA] }));
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("says when the principal's own leave, with nobody to approve it, is approved at once", async () => {
    setup({ "rpc.apply_leave": { data: LEAVE }, "staff_leaves.select": { data: { state: "approved" } } });
    expect(await applyLeave("sunrise", { ...MINE, startsOn: "2026-11-20", endsOn: "2026-11-20", half: "second" })).toEqual({
      ok: true,
      approved: true,
      leaveId: LEAVE,
    });
  });

  it("promises neither sent nor approved when where it stands cannot be read back", async () => {
    setup({ "rpc.apply_leave": { data: LEAVE }, "staff_leaves.select": { error: { message: "down" } } });
    expect(await applyLeave("sunrise", MINE)).toEqual({ ok: true, leaveId: LEAVE });
  });

  it("records leave for the person an approver chose", async () => {
    const supabase = setup({ "rpc.apply_leave": { data: LEAVE } });
    expect(await applyLeave("sunrise", { ...MINE, staffId: MEHTA })).toEqual({ ok: true, approved: true, leaveId: LEAVE });
    expect(supabase.callsFor("rpc.apply_leave")[0]!.args[0]).toMatchObject({ p_staff: MEHTA });
    expect(supabase.callsFor("staff_leaves")).toEqual([]);
  });

  it("puts the database's refusal into words for applying and for recording", async () => {
    setup({ "rpc.apply_leave": { error: { code: "23514", hint: "leave_overlap" } } });
    expect(await applyLeave("sunrise", MINE)).toEqual({
      ok: false,
      error: "You're already on leave, or waiting for leave, on some of those days.",
    });
    expect(await applyLeave("sunrise", { ...MINE, staffId: MEHTA })).toEqual({
      ok: false,
      error: "This person is already on leave, or waiting for leave, on some of those days.",
    });
    setup({ "rpc.apply_leave": { error: { code: "42501", hint: "leave_not_yours" } } });
    expect(await applyLeave("sunrise", { ...MINE, staffId: MEHTA })).toEqual({
      ok: false,
      error: "You don't approve this person's leave, so you can't record it.",
    });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("asks the person to sign in again when the session has gone, and says leave is for staff", async () => {
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "sign_in" });
    expect(await applyLeave("sunrise", MINE)).toEqual({ ok: false, error: "Sign in again to do that." });
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "not_staff" });
    expect(await applyLeave("sunrise", MINE)).toMatchObject({ ok: false, error: expect.stringContaining("Leave is for the school's staff") });
  });
});

describe("decideLeave", () => {
  it("approves with no reason, and declines with the reason trimmed", async () => {
    const supabase = setup();
    expect(await decideLeave("sunrise", LEAVE, true, "ignored")).toEqual({ ok: true });
    expect(await decideLeave("sunrise", LEAVE, false, "  Exams that week  ")).toEqual({ ok: true });
    expect(await decideLeave("sunrise", LEAVE, false, "   ")).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.decide_leave").map((c) => c.args[0])).toEqual([
      { p_leave: LEAVE, p_approve: true, p_reason: null },
      { p_leave: LEAVE, p_approve: false, p_reason: "Exams that week" },
      { p_leave: LEAVE, p_approve: false, p_reason: null },
    ]);
  });

  it("refuses a long reason or a bad id before asking anyone, and words a later press", async () => {
    setup({ "rpc.decide_leave": { error: { code: "23514", hint: "leave_decided" } } });
    expect(await decideLeave("sunrise", LEAVE, false, "x".repeat(301))).toEqual({ ok: false, error: "A reason is at most 300 characters." });
    expect(await decideLeave("sunrise", "nope", true, null)).toEqual({ ok: false, error: "This page is out of date. Reload it and try again." });
    expect(mockStaffForAction).not.toHaveBeenCalled();
    expect(await decideLeave("sunrise", LEAVE, true, null)).toEqual({ ok: false, error: "It has already been decided or taken back. Reload the page." });
  });
});

describe("a training she chose (D-3, audit F-178)", () => {
  it("Mrs Sharma marks a workshop she chose as a training, and only her own application carries it", async () => {
    const supabase = setup({ "rpc.apply_leave": { data: LEAVE }, "staff_leaves.select": { data: { state: "applied" } } });
    expect(await applyLeave("sunrise", { ...MINE, training: true })).toEqual({ ok: true, approved: false, leaveId: LEAVE });
    expect(supabase.callsFor("rpc.apply_leave")[0]!.args[0]).toMatchObject({ p_staff: SHARMA, p_type: CASUAL, p_reason: "training" });
    // Leave recorded for someone is never a training to decide.
    expect(await applyLeave("sunrise", { ...MINE, staffId: MEHTA, training: true })).toEqual({ ok: false, error: LEAVE_COPY.errors.training });
    expect(supabase.callsFor("rpc.apply_leave")).toHaveLength(1);
  });

  it("Mrs Kapoor approves it as Paid leave or as Unpaid leave; Unpaid leave is only ever an approval", async () => {
    const supabase = setup();
    expect(await decideLeave("sunrise", LEAVE, true, null)).toEqual({ ok: true });
    expect(await decideLeave("sunrise", LEAVE, true, null, true)).toEqual({ ok: true });
    expect(await decideLeave("sunrise", LEAVE, false, null, true)).toEqual({ ok: false, error: LEAVE_COPY.errors.trainingDecide });
    expect(supabase.callsFor("rpc.decide_leave").map((c) => c.args[0])).toEqual([
      { p_leave: LEAVE, p_approve: true, p_reason: null },
      { p_leave: LEAVE, p_approve: true, p_reason: null, p_unpaid: true },
    ]);
  });

  it("words the database's refusal of a training", async () => {
    setup({ "rpc.apply_leave": { error: { code: "23514", hint: "leave_training" } }, "rpc.decide_leave": { error: { code: "23514", hint: "leave_training" } } });
    expect(await applyLeave("sunrise", { ...MINE, training: true })).toEqual({ ok: false, error: LEAVE_COPY.errors.training });
    expect(await decideLeave("sunrise", LEAVE, true, null, true)).toEqual({ ok: false, error: LEAVE_COPY.errors.trainingDecide });
  });
});

describe("take back, cancel and Back today", () => {
  it("send the leave to its own function", async () => {
    const supabase = setup();
    expect(await withdrawLeave("sunrise", LEAVE)).toEqual({ ok: true });
    expect(await cancelLeave("sunrise", LEAVE)).toEqual({ ok: true });
    expect(await leaveBackToday("sunrise", LEAVE)).toEqual({ ok: true });
    for (const fn of ["withdraw_leave", "cancel_leave", "leave_back_today"]) {
      expect(supabase.callsFor(`rpc.${fn}`)[0]!.args[0]).toEqual({ p_leave: LEAVE });
    }
    expect(mockRevalidatePath).toHaveBeenCalledTimes(3);
  });

  it("put each refusal into words", async () => {
    setup({
      "rpc.cancel_leave": { error: { code: "23514", hint: "leave_started" } },
      "rpc.leave_back_today": { error: { code: "23514", hint: "leave_sick_day" } },
      "rpc.withdraw_leave": { error: { code: "40P01" } },
    });
    expect(await cancelLeave("sunrise", LEAVE)).toEqual({ ok: false, error: "It has started, so it can't be cancelled. Reload the page and use the back-today button instead." });
    expect(await leaveBackToday("sunrise", LEAVE)).toEqual({
      ok: false,
      error: "An absence at short notice ends when you press Cancel absence on your home page.",
    });
    expect(await withdrawLeave("sunrise", LEAVE)).toEqual({ ok: false, error: "Someone else was saving at the same moment. Press again." });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });
});

describe("her own leave from today", () => {
  it("is an emergency, sent with its reason, never an application", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-20T04:30:00Z"));
    try {
      const supabase = setup();
      expect(await applyLeave("sunrise", MINE)).toEqual({
        ok: false,
        error: "Today is an emergency, sent with its reason. Choose today on the Leave page or use \"Can't come\".",
      });
      expect(supabase.callsFor("rpc.apply_leave")).toEqual([]);
      // Whoever approves leave records it for someone from today as before.
      setup({ "rpc.apply_leave": { data: LEAVE } });
      expect(await applyLeave("sunrise", { ...MINE, staffId: MEHTA })).toMatchObject({ ok: true, approved: true });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("decideEmergencyPay", () => {
  it("sends the one decision to decide_emergency_pay(), then redraws", async () => {
    const supabase = setup();
    expect(await decideEmergencyPay("sunrise", LEAVE, false)).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.decide_emergency_pay")[0]!.args[0]).toEqual({ p_absence: LEAVE, p_paid: false });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("refuses a malformed press before asking anyone, and words the database's refusals", async () => {
    setup();
    expect(await decideEmergencyPay("sunrise", "x", true)).toEqual({ ok: false, error: "This page is out of date. Reload it and try again." });
    expect(mockStaffForAction).not.toHaveBeenCalled();
    setup({ "rpc.decide_emergency_pay": { error: { code: "23514", hint: "emergency_decided" } } });
    expect(await decideEmergencyPay("sunrise", LEAVE, true)).toEqual({ ok: false, error: "It has already been decided. Only the admin can correct it now. Reload the page." });
    setup({ "rpc.decide_emergency_pay": { error: { code: "23514", hint: "emergency_when" } } });
    expect(await decideEmergencyPay("sunrise", LEAVE, false)).toEqual({ ok: false, error: "The 14 days to decide have passed, so it stays paid leave." });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });
});

describe("correctEmergencyPay", () => {
  it("Mrs Rao's Correct sends the corrected answer to correct_emergency_pay(), then redraws", async () => {
    const supabase = setup();
    expect(await correctEmergencyPay("sunrise", LEAVE, true)).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.correct_emergency_pay")[0]!.args[0]).toEqual({ p_absence: LEAVE, p_paid: true });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("refuses a malformed press before asking anyone, and words the database's refusals: only the admin corrects, and only a decided answer", async () => {
    setup();
    expect(await correctEmergencyPay("sunrise", "x", true)).toEqual({ ok: false, error: "This page is out of date. Reload it and try again." });
    expect(mockStaffForAction).not.toHaveBeenCalled();
    setup({ "rpc.correct_emergency_pay": { error: { code: "42501", hint: "emergency_not_admin" } } });
    expect(await correctEmergencyPay("sunrise", LEAVE, true)).toEqual({ ok: false, error: "Only the admin corrects a decision. Reload the page." });
    setup({ "rpc.correct_emergency_pay": { error: { code: "23514", hint: "emergency_undecided" } } });
    expect(await correctEmergencyPay("sunrise", LEAVE, false)).toEqual({ ok: false, error: "Nobody has decided it yet, so there is nothing to correct. Reload the page." });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });
});
