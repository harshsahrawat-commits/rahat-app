import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * Tick paid on Salaries, with Supabase and "who is asking" mocked. Who may
 * record pay, the month, the pay day, who was on the staff and the repeated
 * key are mark_pay()'s rules, proven in the tenant-isolation suite
 * (supabase/rls.integration.test.ts, "salaries"); here: the checks that
 * come first, what is sent, the refusals in words, and "try again" when the
 * person can't be read.
 */

const { mockStaffForAction, mockRevalidatePath, mockEmailPayslips, mockKeyUsed } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockEmailPayslips: vi.fn(),
  mockKeyUsed: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
// Who gets a payslip by email is lib/leaving/after-days.test.ts's (L13).
vi.mock("@/lib/leaving/after-days", () => ({ emailPayslipsNote: mockEmailPayslips, payKeyUsed: mockKeyUsed }));

import { tickPay } from "./pay";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const KEY = id(2);
const ASHA = id(3);
const RAVI = id(4);
const NOTE = "Emailed to Imran Khan, who no longer signs in to Rahat, with the payslip attached.";

function setup(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "user-1" }, responses });
  mockStaffForAction.mockResolvedValue({
    ok: true,
    actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: id(9), role: "custom", fullName: "Arun Mehta", codes: ["pay.manage"] },
  });
  return supabase;
}

const input = { month: "2026-10", key: KEY, staffIds: [ASHA, RAVI, ASHA], paidOn: "2026-11-01" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockEmailPayslips.mockResolvedValue(null);
  mockKeyUsed.mockResolvedValue(false);
});

describe("Mr Khan's payslip ticked paid after his days in Rahat (L13)", () => {
  it("check 5: after ticking Mr Khan paid, the accounts office is told the payslip was emailed to him", async () => {
    const supabase = setup({ "rpc.mark_pay": { data: [{ batch_id: id(50), saved: 1, unchanged: 0 }] } });
    mockEmailPayslips.mockResolvedValue(NOTE);
    expect(await tickPay("sunrise", input)).toEqual({ ok: true, changed: 1, already: 0, emailNote: NOTE });
    expect(mockKeyUsed).toHaveBeenCalledWith(supabase, { schoolId: SCHOOL, key: KEY });
    expect(mockEmailPayslips).toHaveBeenCalledWith(supabase, {
      schoolId: SCHOOL,
      batchId: id(50),
      today: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      onlyPaid: true,
      keyUsed: false,
    });
  });

  it("ticking him back to not paid yet, a mistake put right, emails nothing", async () => {
    setup({ "rpc.mark_pay": { data: [{ batch_id: id(50), saved: 1, unchanged: 0 }] } });
    expect(await tickPay("sunrise", { ...input, paidOn: null })).toEqual({ ok: true, changed: 1, already: 0 });
    expect(mockEmailPayslips).not.toHaveBeenCalled();
  });

  it("a second press of the same tick, which the database answers with the first tick's counts again, is told the key was used, so emails nothing again", async () => {
    setup({ "rpc.mark_pay": { data: [{ batch_id: KEY, saved: 1, unchanged: 0 }] } });
    mockKeyUsed.mockResolvedValue(true);
    expect(await tickPay("sunrise", input)).toEqual({ ok: true, changed: 1, already: 0 });
    expect(mockEmailPayslips.mock.calls[0]![1]).toMatchObject({ keyUsed: true });
  });
});

describe("tickPay", () => {
  it("ticks each chosen person once, paid on the day, for the month, with the screen's key, and says what changed", async () => {
    const supabase = setup({ "rpc.mark_pay": { data: [{ batch_id: KEY, saved: 1, unchanged: 1 }] } });
    expect(await tickPay("sunrise", input)).toEqual({ ok: true, changed: 1, already: 1 });
    expect(supabase.callsFor("rpc.mark_pay")[0]!.args[0]).toEqual({
      p_school: SCHOOL,
      p_month: "2026-10-01",
      p_key: KEY,
      p_items: [
        { staff_id: ASHA, paid_on: "2026-11-01" },
        { staff_id: RAVI, paid_on: "2026-11-01" },
      ],
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("puts people back to not paid yet with no day", async () => {
    const supabase = setup({ "rpc.mark_pay": { data: [{ batch_id: KEY, saved: 2, unchanged: 0 }] } });
    expect(await tickPay("sunrise", { ...input, paidOn: null })).toEqual({ ok: true, changed: 2, already: 0 });
    expect((supabase.callsFor("rpc.mark_pay")[0]!.args[0] as { p_items: unknown }).p_items).toEqual([
      { staff_id: ASHA, paid_on: null },
      { staff_id: RAVI, paid_on: null },
    ]);
  });

  it("refuses what is plainly wrong before asking the database", async () => {
    const supabase = setup();
    expect(await tickPay("sunrise", { ...input, staffIds: [] })).toEqual({ ok: false, error: "Choose at least one person first." });
    expect(await tickPay("sunrise", { ...input, month: "2026-13" })).toEqual({
      ok: false,
      error: "This month can't be recorded yet: a month is recorded once it has come.",
    });
    expect(await tickPay("sunrise", { ...input, key: "not-a-key" })).toEqual({ ok: false, error: "Couldn't save just now. Try again." });
    expect(await tickPay("sunrise", { ...input, staffIds: ["nope"] })).toEqual({
      ok: false,
      error: "Someone chosen was not on the staff in this month. Reload the page and try again.",
    });
    expect(await tickPay("sunrise", { ...input, paidOn: "1 Nov" })).toEqual({ ok: false, error: "That pay day is too far from the month. Check the day." });
    expect(await tickPay("sunrise", { ...input, staffIds: Array.from({ length: 2001 }, (_, i) => id(100 + i)) })).toEqual({
      ok: false,
      error: "Tick up to 2,000 people at a time.",
    });
    expect(supabase.callsFor("rpc.mark_pay")).toHaveLength(0);
  });

  it("puts the database's refusals into words", async () => {
    const cases: [string | null, string | undefined, string][] = [
      ["pay_not_yours", "42501", "Only whoever looks after salaries at this school records them."],
      ["pay_month", "23514", "This month can't be recorded yet: a month is recorded once it has come."],
      ["pay_paid_later", "23514", "A pay day can't be after today. Tick people paid on the day the money goes."],
      ["pay_paid_on", "23514", "That pay day is too far from the month. Check the day."],
      ["pay_staff_unknown", "23514", "Someone chosen was not on the staff in this month. Reload the page and try again."],
      [null, "42501", "Only whoever looks after salaries at this school records them."],
      [null, "57014", "Couldn't save just now. Try again."],
    ];
    for (const [hint, code, words] of cases) {
      setup({ "rpc.mark_pay": { data: null, error: { hint, code, message: "x" } } });
      expect(await tickPay("sunrise", input), String(hint)).toEqual({ ok: false, error: words });
    }
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("asks to sign in again, says it is not theirs, or says try again, when the person can't be read", async () => {
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "sign_in" });
    expect(await tickPay("sunrise", input)).toEqual({ ok: false, error: "Sign in again to record salaries." });
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "not_staff" });
    expect(await tickPay("sunrise", input)).toEqual({ ok: false, error: "Only whoever looks after salaries at this school records them." });
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "try_again" });
    expect(await tickPay("sunrise", input)).toEqual({ ok: false, error: "Couldn't save just now. Try again." });
  });
});
