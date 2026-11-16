import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { PAY_WORDS } from "@/lib/pay/words";
import { REQUEST_WORDS } from "@/lib/requests/compose";

/**
 * "I have not received it" (docs/pay.md; the owner's 4a of 15 November 2026),
 * with Supabase and "who is asking" mocked. Whom pay_contact() names, and who
 * send_request() lets a member of staff write to, are the database's rules,
 * proven in the tenant-isolation suite ("salaries", "requests"); here: only a
 * month of the person's own, the name shown before Send, never a recipient
 * taken from the screen, the words sent, and the refusals in words.
 */

const { mockStaffForAction, mockRevalidatePath } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

import { sayPayNotReceived, whomToAskAboutPay } from "./pay-ask";

const W = PAY_WORDS.notReceived;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const ME = id(2);
const ARUN = id(3);
const MEENA = id(4);
const KEY = id(5);
const REQUEST = id(6);

const slip = { id: id(9), month: "2026-10-01", version: 2, paid_on: "2026-11-01", net: "42000.00", gross: null, deductions: null, lines: [], adds_up: null, sheet_code: "E-021", created_at: "2026-11-01T06:00:00Z" };

function setup(extra: MockResponses = {}) {
  const supabase = createMockSupabase({
    user: { id: "user-1" },
    responses: {
      "payslips.select": { data: slip },
      "rpc.pay_contact": { data: [{ staff_id: ARUN, full_name: "Arun Mehta" }] },
      "rpc.send_request": { data: [{ request_id: REQUEST, recipient_name: "Arun Mehta", recipient_label: "Accounts" }] },
      ...extra,
    },
  });
  mockStaffForAction.mockResolvedValue({
    ok: true,
    actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: ME, role: "teacher", fullName: "Sunita Sharma", codes: [] },
  });
  return supabase;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("whomToAskAboutPay", () => {
  it("names whom pay_contact() gives for the month, reading only the person's own payslip", async () => {
    const supabase = setup();
    expect(await whomToAskAboutPay("sunrise", "2026-10")).toEqual({ ok: true, contact: { staffId: ARUN, name: "Arun Mehta" } });
    const read = supabase.callsFor("payslips");
    expect(read).toContainEqual(expect.objectContaining({ method: "eq", args: ["staff_id", ME] }));
    expect(read).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }));
    expect(supabase.callsFor("rpc.pay_contact")[0]!.args[0]).toEqual({ p_school: SCHOOL, p_month: "2026-10-01" });
  });

  it("says nobody when no one on Rahat looks after salaries, and a name-less person in words", async () => {
    setup({ "rpc.pay_contact": { data: [] } });
    expect(await whomToAskAboutPay("sunrise", "2026-10")).toEqual({ ok: true, contact: null });
    setup({ "rpc.pay_contact": { data: [{ staff_id: ARUN, full_name: "" }] } });
    expect(await whomToAskAboutPay("sunrise", "2026-10")).toEqual({ ok: true, contact: { staffId: ARUN, name: W.someone } });
  });

  it("refuses a month with no payslip of the person's, one still to come or not a month, and says a failed read", async () => {
    setup({ "payslips.select": { data: null } });
    expect(await whomToAskAboutPay("sunrise", "2026-10")).toEqual({ ok: false, error: W.gone });
    setup();
    expect(await whomToAskAboutPay("sunrise", "2099-01")).toEqual({ ok: false, error: W.gone });
    expect(await whomToAskAboutPay("sunrise", "october")).toEqual({ ok: false, error: W.gone });
    setup({ "payslips.select": { error: { message: "down" } } });
    expect(await whomToAskAboutPay("sunrise", "2026-10")).toEqual({ ok: false, error: W.tryAgain });
    setup({ "rpc.pay_contact": { error: { message: "down" } } });
    expect(await whomToAskAboutPay("sunrise", "2026-10")).toEqual({ ok: false, error: W.loadFailed });
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "sign_in" });
    expect(await whomToAskAboutPay("sunrise", "2026-10")).toEqual({ ok: false, error: W.signIn });
  });
});

describe("sayPayNotReceived", () => {
  it("sends something to do to whoever looks after salaries, in Rahat's words with the person's line beneath, under the screen's key", async () => {
    const supabase = setup();
    expect(await sayPayNotReceived("sunrise", "2026-10", KEY, ARUN, "  My bank account changed in October.  ")).toEqual({
      ok: true,
      requestId: REQUEST,
    });
    expect(supabase.callsFor("rpc.send_request")[0]!.args[0]).toEqual({
      p_school_id: SCHOOL,
      p_request_key: KEY,
      p_side: "staff",
      p_to_kind: "staff",
      p_to_staff_id: ARUN,
      p_kind: "task",
      p_title: "October 2026 salary not received",
      p_body: "My payslip for October 2026 on Rahat says it was paid on 1 November 2026, but I have not received it.\n\nMy bank account changed in October.",
      p_drafted: false,
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("says not paid yet when the payslip does, and sends Rahat's words alone when nothing is added", async () => {
    const supabase = setup({ "payslips.select": { data: { ...slip, paid_on: null } } });
    await sayPayNotReceived("sunrise", "2026-10", KEY, ARUN, "");
    expect((supabase.callsFor("rpc.send_request")[0]!.args[0] as { p_body: string }).p_body).toBe(
      "My payslip for October 2026 on Rahat says it is not paid yet, and I have not received it.",
    );
  });

  it("never sends to the person the screen names when whoever looks after salaries has changed: it shows the new name", async () => {
    const supabase = setup({ "rpc.pay_contact": { data: [{ staff_id: MEENA, full_name: "Meena Joshi" }] } });
    expect(await sayPayNotReceived("sunrise", "2026-10", KEY, ARUN, "")).toEqual({
      ok: false,
      error: W.changed("Meena Joshi"),
      contact: { staffId: MEENA, name: "Meena Joshi" },
    });
    expect(supabase.callsFor("rpc.send_request")).toHaveLength(0);
  });

  it("sends nothing when nobody looks after salaries, for a month not the person's, or with a line too long", async () => {
    let supabase = setup({ "rpc.pay_contact": { data: [] } });
    expect(await sayPayNotReceived("sunrise", "2026-10", KEY, ARUN, "")).toEqual({ ok: false, error: W.nobody });
    expect(supabase.callsFor("rpc.send_request")).toHaveLength(0);

    supabase = setup({ "payslips.select": { data: null } });
    expect(await sayPayNotReceived("sunrise", "2026-10", KEY, ARUN, "")).toEqual({ ok: false, error: W.gone });
    expect(await sayPayNotReceived("sunrise", "2026-10", KEY, ARUN, "x".repeat(1501))).toEqual({ ok: false, error: W.noteLong(1500) });
    expect(await sayPayNotReceived("sunrise", "2026-10", "not-a-key", ARUN, "")).toEqual({ ok: false, error: W.tryAgain });
    expect(await sayPayNotReceived("sunrise", "2026-10", KEY, "not-an-id", "")).toEqual({ ok: false, error: W.tryAgain });
    expect(supabase.callsFor("rpc.send_request")).toHaveLength(0);
  });

  it("puts the database's refusals into words", async () => {
    const cases: [string | null, string | undefined, string][] = [
      ["request_out_of_reach", "42501", W.outOfReach("Arun Mehta")],
      ["request_not_staff", "42501", W.notStaff],
      ["request_key_taken", "23514", REQUEST_WORDS.errors.tryAgain],
      [null, "42501", W.notStaff],
      [null, "XX000", W.tryAgain],
    ];
    for (const [hint, code, error] of cases) {
      setup({ "rpc.send_request": { error: { hint, code, message: "refused" } } });
      expect(await sayPayNotReceived("sunrise", "2026-10", KEY, ARUN, "")).toEqual({ ok: false, error });
    }
  });
});
