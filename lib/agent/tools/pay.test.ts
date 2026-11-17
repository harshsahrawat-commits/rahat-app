import { describe, expect, it, vi } from "vitest";
import type { PayslipRow } from "@/lib/pay/payslip";
import type { MonthRow } from "@/lib/pay/reads";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import type { ServerSupabase, StaffToolContext } from "./context";
import { PAY_MONTHS_SHOWN, payTools, REAL_PAY_READS, type PayReads } from "./pay";

/** The person's own pay in the Rahat bar (docs/pay.md, "From the Rahat bar"; the salary flow's pull request 6). */

const ctx: StaffToolContext = { db: {} as ServerSupabase, userId: "user-tarun", schoolId: "school-dev", slug: "dev-school", today: "2026-11-03", sections: async () => [], who: { admin: false, codes: [] } };
const ME = "staff-tarun";

const slip = (over: Partial<PayslipRow> = {}): PayslipRow => ({
  id: "slip-oct",
  month: "2026-10-01",
  version: 1,
  paid_on: "2026-11-01",
  net: "42000",
  gross: "44000",
  deductions: "2000",
  lines: [
    { label: "Basic pay", amount: 30000, side: "earning" },
    { label: "House rent allowance", amount: 14000, side: "earning" },
    { label: "Provident fund", amount: 1800, side: "deduction" },
    { label: "Professional tax", amount: 200, side: "deduction" },
  ],
  adds_up: true,
  sheet_code: "E-014",
  created_at: "2026-10-29T06:00:00Z",
  ...over,
});

const monthRow = (month: string, over: Partial<MonthRow> = {}): MonthRow => ({ id: `slip-${month}`, month, version: 1, paid_on: null, net: "42000", adds_up: true, ...over });

function reads(over: Partial<PayReads> = {}): PayReads {
  return {
    me: vi.fn(async () => ME),
    months: vi.fn(async () => []),
    month: vi.fn(async () => null),
    ...over,
  };
}

const myPay = (r: PayReads) => payTools(ctx, r).find((t) => t.name === "my_pay")!;

describe("my_pay", () => {
  it("reads one month of the person's own pay: paid on, the net, the totals and the lines, with a button to its payslip", async () => {
    const month = vi.fn(async () => slip());
    const r = reads({ month });
    const done = await myPay(r).run({ month: "2026-10" }, undefined);
    expect(month).toHaveBeenCalledWith(ctx, ME, "2026-10-01");
    expect(done.output).toMatchObject({
      month: "October 2026",
      paid: "Paid on 1 November 2026",
      netPay: "₹42,000",
      grossPay: "₹44,000",
      totalDeductions: "₹2,000",
      earnings: [
        { label: "Basic pay", amount: "₹30,000" },
        { label: "House rent allowance", amount: "₹14,000" },
      ],
      deductions: [
        { label: "Provident fund", amount: "₹1,800" },
        { label: "Professional tax", amount: "₹200" },
      ],
    });
    const out = done.output as Record<string, string>;
    // "Paid" is the office's record, and the payslip's own button is the way to say it has not come.
    expect(out.note).toMatch(/does not see the bank/);
    expect(out.ifNotReceived).toMatch(/"I have not received it"/);
    expect(out.ifNotReceived).toMatch(/does not send it from here/);
    expect(out).not.toHaveProperty("doesNotAddUp");
    expect(out).not.toHaveProperty("noLines");
    expect(done.line).toBe("Paid");
    expect(done.links).toEqual([{ href: "/dev-school/pay/2026-10", title: "Open your payslip for October 2026" }]);
    // The month alone is read: never the list, never anyone else's.
    expect(r.months).not.toHaveBeenCalled();
  });

  it("says a month not paid yet as the page does, and the payslip's button is there for it too", async () => {
    const done = await myPay(reads({ month: vi.fn(async () => slip({ paid_on: null })) })).run({ month: "2026-10" }, undefined);
    expect(done.output).toMatchObject({ month: "October 2026", paid: "Not paid yet", netPay: "₹42,000" });
    expect((done.output as Record<string, string>).ifNotReceived).toMatch(/not paid yet, "I have not received it" on that month's payslip/);
    expect(done.line).toBe("Not paid yet");
    expect(done.links).toEqual([{ href: "/dev-school/pay/2026-10", title: "Open your payslip for October 2026" }]);
  });

  it("says when the figures don't add up, and when the month was only ticked paid with no lines", async () => {
    const off = await myPay(reads({ month: vi.fn(async () => slip({ adds_up: false })) })).run({ month: "2026-10" }, undefined);
    expect((off.output as Record<string, string>).doesNotAddUp).toMatch(/don't add up/);
    const ticked = await myPay(reads({ month: vi.fn(async () => slip({ lines: [], gross: null, deductions: null, net: null })) })).run({ month: "2026-10" }, undefined);
    expect(ticked.output).toMatchObject({ month: "October 2026", paid: "Paid on 1 November 2026" });
    expect(ticked.output).not.toHaveProperty("netPay");
    expect(ticked.output).not.toHaveProperty("grossPay");
    expect(ticked.output).not.toHaveProperty("earnings");
    expect((ticked.output as Record<string, string>).noLines).toMatch(/without a payslip's lines/);
  });

  it("says a month with nothing recorded as nothing recorded, never as not paid, with a button to My pay", async () => {
    const done = await myPay(reads()).run({ month: "2026-11" }, undefined);
    expect(done.output).toEqual({ month: "November 2026", nothing: expect.stringMatching(/^Nothing is recorded for November 2026 on Rahat yet\. .*does not see the bank\.$/) });
    expect(done.line).toBe("Nothing recorded");
    expect(done.links).toEqual([{ href: "/dev-school/pay", title: "Open My pay" }]);
  });

  it("lists the most recent months, newest first, with older ones counted, when no month is named", async () => {
    const rows = [
      monthRow("2026-10-01", { paid_on: null, net: "41500", adds_up: false }),
      monthRow("2026-09-01", { paid_on: "2026-10-01" }),
      monthRow("2026-08-01", { paid_on: "2026-09-01", net: null }),
      ...["2026-07-01", "2026-06-01", "2026-05-01", "2026-04-01", "2026-03-01"].map((m) => monthRow(m, { paid_on: "2026-01-01" })),
    ];
    const r = reads({ months: vi.fn(async () => rows) });
    const done = await myPay(r).run({ month: null }, undefined);
    expect(r.months).toHaveBeenCalledWith(ctx, ME);
    const out = done.output as { months: Record<string, string>[]; olderNotListed: number; note: string; ifNotReceived: string };
    expect(out.months).toHaveLength(PAY_MONTHS_SHOWN);
    expect(out.months.slice(0, 3)).toEqual([
      { month: "October 2026", paid: "Not paid yet", netPay: "₹41,500", doesNotAddUp: "Does not add up" },
      { month: "September 2026", paid: "Paid on 1 October 2026", netPay: "₹42,000" },
      { month: "August 2026", paid: "Paid on 1 September 2026" },
    ]);
    expect(out.olderNotListed).toBe(2);
    expect(out.note).toMatch(/does not see the bank/);
    expect(out.ifNotReceived).toMatch(/"I have not received it"/);
    expect(done.line).toBe("8 months recorded");
    expect(done.links).toEqual([
      { href: "/dev-school/pay/2026-10", title: "Open your payslip for October 2026" },
      { href: "/dev-school/pay", title: "Open My pay" },
    ]);
    expect(r.month).not.toHaveBeenCalled();
  });

  it("says when nothing is recorded at all, as My pay does", async () => {
    const done = await myPay(reads()).run({ month: null }, undefined);
    expect(done.output).toEqual({ none: "Nothing here yet. When your school's accounts office records a month's salary on Rahat, it appears here." });
    expect(done.line).toBe("No months recorded");
    const unpaid = await myPay(reads({ months: vi.fn(async () => [monthRow("2026-10-01")]) })).run({ month: null }, undefined);
    expect((unpaid.output as Record<string, string>).ifNotReceived).toMatch(/"I have not received it"/);
    expect(unpaid.output).not.toHaveProperty("olderNotListed");
  });

  it("reads nothing for a person with no staff record at the school", async () => {
    const r = reads({ me: vi.fn(async () => null) });
    const done = await myPay(r).run({ month: "2026-10" }, undefined);
    expect(done.output).toEqual({ notFound: expect.stringMatching(/no staff record at this school/) });
    expect(r.month).not.toHaveBeenCalled();
    expect(r.months).not.toHaveBeenCalled();
  });

  it("takes a month as YYYY-MM or null, and nothing else", () => {
    const input = myPay(reads()).input;
    expect(input.safeParse({ month: "2026-10" }).success).toBe(true);
    expect(input.safeParse({ month: null }).success).toBe(true);
    // A year before 2000 is turned away as the payslip's address turns it away (monthFromSlug).
    for (const bad of ["October", "2026-13", "2026-1", "2026-10-01", "1999-10", ""]) expect(input.safeParse({ month: bad }).success, bad).toBe(false);
    expect(input.safeParse({}).success).toBe(false);
  });
});

describe("my_pay's reads", () => {
  it("ask for the person's own staff row in this school, and their own payslips by it, never the database's rule alone", async () => {
    const db = createMockSupabase({
      responses: {
        "staff.select": { data: { id: ME } },
        "payslips.select": { data: [] },
      },
    });
    const real = { ...ctx, db: db as unknown as ServerSupabase };
    expect(await REAL_PAY_READS.me(real)).toBe(ME);
    const staff = db.callsFor("staff");
    expect(staff).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", "school-dev"] }));
    expect(staff).toContainEqual(expect.objectContaining({ method: "eq", args: ["user_id", "user-tarun"] }));

    await REAL_PAY_READS.months(real, ME);
    await REAL_PAY_READS.month(real, ME, "2026-10-01");
    const slips = db.callsFor("payslips");
    expect(slips.filter((c) => c.method === "eq" && c.args[0] === "staff_id").map((c) => c.args[1])).toEqual([ME, ME]);
    expect(slips.filter((c) => c.method === "eq" && c.args[0] === "school_id").map((c) => c.args[1])).toEqual(["school-dev", "school-dev"]);
    expect(slips).toContainEqual(expect.objectContaining({ method: "eq", args: ["month", "2026-10-01"] }));
  });
});
