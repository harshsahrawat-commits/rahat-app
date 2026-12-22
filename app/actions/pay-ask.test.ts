import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { PAY_WORDS } from "@/lib/pay/words";
import { REQUEST_WORDS } from "@/lib/requests/compose";

/**
 * "Not received" (docs/pay.md; the owner's 4a of 15 November 2026),
 * with Supabase and "who is asking" mocked. Whom pay_contact() names, when
 * pay_finance_route() offers Finance, and who send_request() lets a member
 * of staff write to, are the database's rules, proven in the
 * tenant-isolation suite ("salaries", "requests", "work reaches a
 * department", "a salary question goes to Finance"); here: only a month of the person's own, Finance while it is
 * on (D6) and one person otherwise, the name shown before Send, never a
 * recipient taken from the screen, the words sent, and the refusals in words.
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
const FINANCE = id(7);
/** The day Rahat sets for "Not received": the first school day on or after the day it is sent (salary_question_needed_by()). */
const NEEDED = "2026-12-22";
/** The clock stands still on that day: a day already past is refused, so on the real clock these tests failed from the day after. */
const NOW = new Date("2026-12-22T06:00:00Z");

const slip = { id: id(9), month: "2026-10-01", version: 2, paid_on: "2026-11-01", net: "42000.00", gross: null, deductions: null, lines: [], adds_up: null, sheet_code: "E-021", created_at: "2026-11-01T06:00:00Z" };

function setup(extra: MockResponses = {}) {
  const supabase = createMockSupabase({
    user: { id: "user-1" },
    responses: {
      "payslips.select": { data: slip },
      // Finance is off, as every school starts: pay_finance_route() offers nothing.
      "rpc.pay_finance_route": { data: [] },
      "rpc.pay_contact": { data: [{ staff_id: ARUN, full_name: "Arun Mehta" }] },
      "rpc.send_request": { data: [{ request_id: REQUEST, recipient_name: "Arun Mehta", recipient_label: "Accounts" }] },
      "rpc.salary_question_needed_by": { data: NEEDED },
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
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
});

describe("whomToAskAboutPay", () => {
  it("names whom pay_contact() gives for the month, reading only the person's own payslip", async () => {
    const supabase = setup();
    expect(await whomToAskAboutPay("sunrise", "2026-10")).toEqual({ ok: true, contact: { kind: "staff", id: ARUN, name: "Arun Mehta" }, neededBy: NEEDED });
    const read = supabase.callsFor("payslips");
    expect(read).toContainEqual(expect.objectContaining({ method: "eq", args: ["staff_id", ME] }));
    expect(read).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }));
    expect(supabase.callsFor("rpc.pay_contact")[0]!.args[0]).toEqual({ p_school: SCHOOL, p_month: "2026-10-01" });
  });

  it("says nobody when no one on Rahat looks after salaries, and a name-less person in words", async () => {
    setup({ "rpc.pay_contact": { data: [] } });
    expect(await whomToAskAboutPay("sunrise", "2026-10")).toEqual({ ok: true, contact: null, neededBy: null });
    setup({ "rpc.pay_contact": { data: [{ staff_id: ARUN, full_name: "" }] } });
    expect(await whomToAskAboutPay("sunrise", "2026-10")).toEqual({ ok: true, contact: { kind: "staff", id: ARUN, name: W.someone }, neededBy: NEEDED });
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
  it("check 1: Mrs Sharma's Not received is needed by the day Rahat works out when she presses Send, the first school day on or after that day, never a day the screen sends (audit F-034 b)", async () => {
    const supabase = setup({ "rpc.salary_question_needed_by": { data: "2026-12-28" } });
    expect(await sayPayNotReceived("sunrise", "2026-10", KEY, ARUN, "")).toEqual({ ok: true, requestId: REQUEST });
    expect(supabase.callsFor("rpc.salary_question_needed_by")[0]!.args[0]).toEqual({ s: SCHOOL });
    expect(supabase.callsFor("rpc.send_request")[0]!.args[0]).toMatchObject({ p_needed_by: "2026-12-28" });
  });

  it("sends nothing, and says try again, when Rahat can't work out the day it is needed by", async () => {
    let supabase = setup({ "rpc.salary_question_needed_by": { error: { message: "down" } } });
    expect(await whomToAskAboutPay("sunrise", "2026-10")).toEqual({ ok: false, error: W.loadFailed });
    expect(await sayPayNotReceived("sunrise", "2026-10", KEY, ARUN, "")).toEqual({ ok: false, error: W.tryAgain });
    expect(supabase.callsFor("rpc.send_request")).toHaveLength(0);
    // Empty for someone who may not send a request at the school.
    supabase = setup({ "rpc.salary_question_needed_by": { data: null } });
    expect(await sayPayNotReceived("sunrise", "2026-10", KEY, ARUN, "")).toEqual({ ok: false, error: W.tryAgain });
    expect(supabase.callsFor("rpc.send_request")).toHaveLength(0);
  });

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
      // Needed by the day Rahat sets, so it turns late and climbs, as far as the principal (audit F-034 b, 20261222220000).
      p_needed_by: NEEDED,
      p_drafted: false,
      // For the Payslips job, as to Finance, so it is a salary question and climbs only to those who may see it
      // (audit F-129; the second sensitive review of #1540, 20261222220000).
      p_to_job: "payslips",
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
      contact: { kind: "staff", id: MEENA, name: "Meena Joshi" },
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

describe("while Finance is on (D6)", () => {
  // Finance on, with someone in it today besides the person who looks after salaries: pay_finance_route() gives it,
  // by the school's name, and its one Payslips holder can see payslips.
  const route = (toPayslips = true) => ({ data: [{ department_id: FINANCE, name: "Accounts office", to_payslips: toPayslips }] });
  const on = { "rpc.pay_finance_route": route() };

  it("names Finance by the school's name for it, and never asks pay_contact()", async () => {
    const supabase = setup(on);
    expect(await whomToAskAboutPay("sunrise", "2026-10")).toEqual({ ok: true, contact: { kind: "department", id: FINANCE, name: "Accounts office" }, neededBy: NEEDED });
    expect(supabase.callsFor("rpc.pay_finance_route")[0]!.args[0]).toEqual({ p_school: SCHOOL });
    expect(supabase.callsFor("rpc.pay_contact")).toHaveLength(0);
    // A Finance with no name of its own is "Finance".
    setup({ "rpc.pay_finance_route": { data: [{ department_id: FINANCE, name: " ", to_payslips: true }] } });
    expect(await whomToAskAboutPay("sunrise", "2026-10")).toEqual({ ok: true, contact: { kind: "department", id: FINANCE, name: W.finance }, neededBy: NEEDED });
  });

  it("goes to one person while Finance has nobody besides the person who can see payslips, and says a failed read", async () => {
    // Off, or on with nobody else who looks after salaries (a place unticked, or salaries taken away): one person, as before.
    setup({ "rpc.pay_finance_route": { data: [] } });
    expect(await whomToAskAboutPay("sunrise", "2026-10")).toEqual({ ok: true, contact: { kind: "staff", id: ARUN, name: "Arun Mehta" }, neededBy: NEEDED });
    setup({ "rpc.pay_finance_route": { data: [{ department_id: "nope", name: "Accounts office", to_payslips: true }] } });
    expect(await whomToAskAboutPay("sunrise", "2026-10")).toEqual({ ok: true, contact: { kind: "staff", id: ARUN, name: "Arun Mehta" }, neededBy: NEEDED });
    // A failed read is said, never taken for "Finance is off".
    const supabase = setup({ "rpc.pay_finance_route": { error: { message: "down" } } });
    expect(await whomToAskAboutPay("sunrise", "2026-10")).toEqual({ ok: false, error: W.loadFailed });
    expect(supabase.callsFor("rpc.pay_contact")).toHaveLength(0);
  });

  it("sends it to Finance, its Payslips holder first, in the same words", async () => {
    const supabase = setup(on);
    expect(await sayPayNotReceived("sunrise", "2026-10", KEY, `department:${FINANCE}`, "My bank account changed.")).toEqual({
      ok: true,
      requestId: REQUEST,
    });
    expect(supabase.callsFor("rpc.send_request")[0]!.args[0]).toEqual({
      p_school_id: SCHOOL,
      p_request_key: KEY,
      p_side: "staff",
      p_to_kind: "department",
      p_to_staff_id: null,
      p_to_department_id: FINANCE,
      p_to_job: "payslips",
      p_kind: "task",
      p_title: "October 2026 salary not received",
      p_body: "My payslip for October 2026 on Rahat says it was paid on 1 November 2026, but I have not received it.\n\nMy bank account changed.",
      p_needed_by: NEEDED,
      p_drafted: false,
    });
  });

  it("still sends it for the Payslips job when its holder cannot see payslips, so it stays a salary question (audit F-129)", async () => {
    // Harsh's pick (b) of 5 December 2026: only Finance members who can see payslips get a salary question. Sent with
    // no job it was everyone's in Finance; the database now keeps it from the holder who cannot see payslips instead.
    const supabase = setup({ "rpc.pay_finance_route": route(false) });
    expect(await sayPayNotReceived("sunrise", "2026-10", KEY, `department:${FINANCE}`, "")).toEqual({ ok: true, requestId: REQUEST });
    const sent = supabase.callsFor("rpc.send_request")[0]!.args[0] as Record<string, unknown>;
    expect(sent).toMatchObject({ p_to_kind: "department", p_to_department_id: FINANCE, p_to_staff_id: null, p_to_job: "payslips" });
  });

  it("sends nothing where the screen no longer says: Finance switched on or off since, or a route it can't read", async () => {
    // The screen showed Arun; Finance has been switched on since.
    let supabase = setup(on);
    expect(await sayPayNotReceived("sunrise", "2026-10", KEY, `staff:${ARUN}`, "")).toEqual({
      ok: false,
      error: W.changed("Accounts office"),
      contact: { kind: "department", id: FINANCE, name: "Accounts office" },
    });
    // The screen showed Finance; it has been switched off since.
    supabase = setup();
    expect(await sayPayNotReceived("sunrise", "2026-10", KEY, `department:${FINANCE}`, "")).toEqual({
      ok: false,
      error: W.changed("Arun Mehta"),
      contact: { kind: "staff", id: ARUN, name: "Arun Mehta" },
    });
    for (const shown of [`office:${FINANCE}`, `department:${FINANCE}:x`, "department:nope", ""]) {
      expect(await sayPayNotReceived("sunrise", "2026-10", KEY, shown, "")).toEqual({ ok: false, error: W.tryAgain });
    }
    expect(supabase.callsFor("rpc.send_request")).toHaveLength(0);
  });

  it("shows where it goes now when Finance's last other member left between the screen and Send", async () => {
    // pay_finance_route() gave Finance for Send's own check, then send_request() found nobody; asked once more,
    // it no longer gives it, so it goes to Arun.
    let asked = 0;
    const lastLeft = (chain: unknown) => {
      void chain;
      asked += 1;
      return asked <= 1 ? on["rpc.pay_finance_route"] : { data: [] };
    };
    setup({ "rpc.pay_finance_route": lastLeft, "rpc.send_request": { error: { hint: "request_nobody", code: "23514", message: "refused" } } });
    expect(await sayPayNotReceived("sunrise", "2026-10", KEY, `department:${FINANCE}`, "")).toEqual({
      ok: false,
      error: W.changed("Arun Mehta"),
      contact: { kind: "staff", id: ARUN, name: "Arun Mehta" },
    });
    // And nobody at all who looks after salaries: said as such.
    asked = 0;
    setup({
      "rpc.pay_finance_route": lastLeft,
      "rpc.pay_contact": { data: [] },
      "rpc.send_request": { error: { hint: "request_nobody", code: "23514", message: "refused" } },
    });
    expect(await sayPayNotReceived("sunrise", "2026-10", KEY, `department:${FINANCE}`, "")).toEqual({ ok: false, error: W.nobody });
  });
});
