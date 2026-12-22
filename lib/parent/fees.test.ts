import { describe, expect, it } from "vitest";
import { amountPaise, claimLines, daysBefore, familyClaims, feeMonths, linesPaise, MAX_PAY_LINES, owedByNow, owedFor, payBreakdown, payLineCount, payWays } from "./fees";

const line = (month: string, head: string, due: number, paid = 0, waiting = 0, headId = head.toLowerCase()) => ({
  month, head_id: headId, head, choice: null as unknown as string, amount: due, concession: 0, due, due_on: `${month.slice(0, 8)}10`, paid, waiting,
});

// Kabir: tuition ₹5,000 and bus band 2 ₹2,000 a month, due on the 10th.
const kabir = [
  line("2026-10-01", "Tuition", 5000, 5000), line("2026-10-01", "Transport", 2000, 2000),
  line("2026-11-01", "Tuition", 5000, 0, 5000), line("2026-11-01", "Transport", 2000, 0, 2000),
  line("2026-12-01", "Tuition", 5000), line("2026-12-01", "Transport", 2000),
  line("2027-01-01", "Tuition", 5000), line("2027-01-01", "Transport", 2000),
  // June: no bus, a head with nothing due, which the family never sees.
  line("2026-06-01", "Tuition", 5000, 5000), line("2026-06-01", "Transport", 0),
];

describe("a child's fees as the family sees them (docs/fees.md, part 6)", () => {
  it("check 6: Kabir's months read paid, waiting for the school to confirm, or owed, head by head, oldest first", () => {
    const months = feeMonths(kabir);
    expect(months.map((m) => [m.month, m.state, m.owed])).toEqual([
      ["2026-06-01", "paid", 0],
      ["2026-10-01", "paid", 0],
      ["2026-11-01", "waiting", 0],
      ["2026-12-01", "owed", 7000],
      ["2027-01-01", "owed", 7000],
    ]);
    expect(months[0]!.lines.map((l) => l.head)).toEqual(["Tuition"]);
    expect(months[2]).toMatchObject({ due: 7000, paid: 0, waiting: 7000, dueOn: "2026-11-10" });
  });

  it("on 21 December, Pay starts with December alone, ₹7,000; January waits for its due day unless ticked", () => {
    const months = feeMonths(kabir);
    expect(owedByNow(months, "2026-12-21")).toEqual(["2026-12-01"]);
    expect(owedFor(months, ["2026-12-01"])).toBe(7000);
    expect(owedFor(months, ["2026-12-01", "2027-01-01"])).toBe(14000);
  });

  it("on 10 December, December's due day itself, Pay already starts with December; on 9 December it starts with nothing", () => {
    const months = feeMonths(kabir);
    expect(owedByNow(months, "2026-12-10")).toEqual(["2026-12-01"]);
    expect(owedByNow(months, "2026-12-09")).toEqual([]);
  });

  it("I've paid pays what is still owed of each head of the chosen months, and nothing for a month paid or waiting", () => {
    const part = [line("2026-12-01", "Tuition", 5000, 1500.1), line("2026-12-01", "Transport", 2000)];
    expect(claimLines(part, ["2026-12-01"])).toEqual([
      { head_id: "tuition", month: "2026-12-01", amount: "3499.90" },
      { head_id: "transport", month: "2026-12-01", amount: "2000.00" },
    ]);
    expect(claimLines(kabir, ["2026-11-01", "2026-10-01"])).toBeNull();
  });

  it("check 8: a way switched off, or not filled in, is not offered", () => {
    const row = {
      upi_on: false, upi_id: "nextgen@okaxis", upi_name: "NextGen", upi_merchant_code: null,
      bank_on: true, bank_holder: "NextGen Public School", bank_account: "50100123456789", bank_ifsc: "HDFC0001234", bank_name: null,
    };
    expect(payWays(row)).toEqual({ upi: null, bank: { holder: "NextGen Public School", account: "50100123456789", ifsc: "HDFC0001234", bankName: null } });
    expect(payWays({ ...row, bank_on: false })).toEqual({ upi: null, bank: null });
    expect(payWays(null)).toEqual({ upi: null, bank: null });
  });

  it("what the family said it paid, the newest first, with the school's note when not received", () => {
    const claims = familyClaims([
      { id: "a", way: "upi", reference: "412345678901", note: "NG4127-NOV", amount: "7000.00", paid_on: "2026-11-09", status: "not_received", status_note: "Not in our statement", claimed_at: "2026-11-09T10:00:00Z", fee_pay_claim_lines: [{ month: "2026-11-01" }, { month: "2026-11-01" }] },
      { id: "b", way: "bank_transfer", reference: "HDFCN5202", note: "NG4127-NOV", amount: 7000, paid_on: "2026-11-20", status: "waiting", status_note: null, claimed_at: "2026-11-20T10:00:00Z", fee_pay_claim_lines: [{ month: "2026-11-01" }] },
    ]);
    expect(claims.map((c) => [c.id, c.status, c.months, c.amount])).toEqual([
      ["b", "waiting", ["2026-11-01"], 7000],
      ["a", "not_received", ["2026-11-01"], 7000],
    ]);
    expect(claims[1]!.statusNote).toBe("Not in our statement");
  });
});

describe("the earliest day a family may say it paid", () => {
  it("is 30 days back, across a month and a year", () => {
    expect(daysBefore("2026-12-21", 30)).toBe("2026-11-21");
    expect(daysBefore("2027-01-10", 30)).toBe("2026-12-11");
  });
});

describe("what a family's I've paid carries", () => {
  it("reads the amount the panel showed exactly, in paise, and refuses anything else", () => {
    expect(amountPaise("7000.00")).toBe(700000);
    expect(amountPaise(7000.1)).toBe(700010);
    expect(amountPaise("7,000")).toBeNull();
    expect(amountPaise(undefined)).toBeNull();
    expect(linesPaise([{ amount: "5000.00" }, { amount: "2000.10" }])).toBe(700010);
  });

  it("counts the heads still owed of the months ticked, the lines one payment carries", () => {
    const months = feeMonths(kabir);
    expect(payLineCount(months, ["2026-10-01", "2026-12-01"])).toBe(2);
    expect(MAX_PAY_LINES).toBe(60);
  });
});

describe("the Pay box's breakdown of the charges, before a family pays (Harsh, 22 December 2026)", () => {
  // Meera: tuition ₹5,000 less her 50% staff-child concession, and bus band 2 ₹2,000, due on the 10th.
  // Sunita has paid ₹1,000 of November's tuition; October is paid in full.
  const withConcession = (month: string, head: string, amount: number, concession: number, paid = 0, waiting = 0) => ({
    ...line(month, head, amount - concession, paid, waiting),
    amount,
    concession,
  });
  const meera = [
    withConcession("2026-10-01", "Tuition", 5000, 2500, 2500), withConcession("2026-10-01", "Transport", 2000, 0, 2000),
    withConcession("2026-11-01", "Tuition", 5000, 2500, 1000), withConcession("2026-11-01", "Transport", 2000, 0),
    withConcession("2026-12-01", "Tuition", 5000, 2500), withConcession("2026-12-01", "Transport", 2000, 0, 0, 500),
  ];

  it("Sunita ticks November and December for Meera and sees each head's charge, the concession, what is already paid, and what she pays, adding up to the total", () => {
    const months = feeMonths(meera);
    const rows = payBreakdown(months, ["2026-11-01", "2026-12-01"]);
    expect(rows).toEqual([
      { headId: "tuition", head: "Tuition", charge: 10000, concession: 5000, paid: 1000, toPay: 4000 },
      { headId: "transport", head: "Transport", charge: 4000, concession: 0, paid: 500, toPay: 3500 },
    ]);
    expect(rows.reduce((t, r) => t + r.toPay, 0)).toBe(owedFor(months, ["2026-11-01", "2026-12-01"]));
    expect(rows.reduce((t, r) => t + r.toPay, 0)).toBe(7500);
  });

  it("each row's charge less its concession and what is paid is what it pays, the same as I've paid sends", () => {
    const months = feeMonths(meera);
    const chosen = ["2026-11-01", "2026-12-01"];
    for (const r of payBreakdown(months, chosen)) expect(r.charge - r.concession - r.paid).toBe(r.toPay);
    const sent = claimLines(meera, chosen)!;
    expect(linesPaise(sent) / 100).toBe(7500);
  });

  it("a month paid in full, or one not ticked, adds no row and nothing to pay", () => {
    const months = feeMonths(meera);
    expect(payBreakdown(months, ["2026-10-01"])).toEqual([]);
    expect(payBreakdown(months, [])).toEqual([]);
    expect(payBreakdown(months, ["2026-12-01"]).map((r) => r.toPay)).toEqual([2500, 1500]);
  });

  it("the month rows carry each head's charge and concession too", () => {
    const nov = feeMonths(meera).find((m) => m.month === "2026-11-01")!;
    expect(nov.lines[0]).toMatchObject({ head: "Tuition", charge: 5000, concession: 2500, due: 2500, paid: 1000, owed: 1500 });
  });
});
