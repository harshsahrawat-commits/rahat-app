import { describe, expect, it } from "vitest";
import { byMonth, owedMonths } from "./owed";
import type { FeeLine } from "./reads";

/**
 * Record payment on Kabir's fees page starts each amount at what is still
 * owed (the fees plan, part 4: "each amount starting at what is still owed").
 * What stands paid comes from the database (fee_child_months().paid); here,
 * only that the page takes it off.
 */

function line(month: string, head: string, due: number, paid: number, choice: string | null = null): FeeLine {
  return { month, headId: `head-${head}`, head, choice, amount: due, concession: 0, due, dueOn: `${month}-10`, paid };
}

describe("Record payment starts each amount at what is still owed", () => {
  it("Kabir's October Tuition of ₹7,000, of which ₹3,000 is paid, starts at ₹4,000", () => {
    const months = owedMonths([line("2026-10", "Tuition", 7000, 3000)]);
    expect(months).toEqual([{ month: "2026-10", label: expect.any(String), lines: [{ headId: "head-Tuition", head: "Tuition", owed: 4000 }] }]);
  });

  it("a head paid in full is left out, and a month with nothing left to pay is not offered", () => {
    const months = owedMonths([
      line("2026-10", "Tuition", 7000, 7000),
      line("2026-11", "Tuition", 7000, 7000),
      line("2026-11", "Transport", 1500, 0, "Band 2"),
    ]);
    expect(months.map((m) => m.month)).toEqual(["2026-11"]);
    expect(months[0].lines).toEqual([{ headId: "head-Transport", head: "Transport · Band 2", owed: 1500 }]);
  });

  it("an amount with paise is kept to the paisa: ₹1,500.50 due with ₹500.20 paid starts at ₹1,000.30", () => {
    expect(owedMonths([line("2026-12", "Lab", 1500.5, 500.2)])[0].lines[0].owed).toBe(1000.3);
  });

  it("nothing owed at all offers no month", () => {
    expect(owedMonths([line("2026-10", "Tuition", 7000, 7000)])).toEqual([]);
  });
});

describe("The month table adds up each month", () => {
  it("October's Tuition and Transport come to ₹8,500 due and ₹3,000 paid, months in order", () => {
    const months = byMonth([line("2026-11", "Tuition", 7000, 0), line("2026-10", "Tuition", 7000, 3000), line("2026-10", "Transport", 1500, 0)]);
    expect(months.map((m) => [m.month, m.total, m.paid])).toEqual([
      ["2026-10", 8500, 3000],
      ["2026-11", 7000, 0],
    ]);
  });
});
