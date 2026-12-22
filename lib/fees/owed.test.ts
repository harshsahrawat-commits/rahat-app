import { describe, expect, it } from "vitest";
import { byMonth, leaverOwedDay, owedMonths, stillOwed } from "./owed";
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

/**
 * What Accounts sees on a leaving child's page: what the family still owes,
 * all months together, to follow up during the notice period (Harsh,
 * 2 December 2026, option a; audit F-021, item d55).
 */
describe("what a leaving child's family still owes", () => {
  it("Kabir owes December's ₹7,000: ₹7,000 for December", () => {
    expect(stillOwed([line("2026-11", "Tuition", 7000, 7000), line("2026-12", "Tuition", 7000, 0)], "2027-01-15")).toEqual({ amount: 7000, months: ["2026-12"] });
  });

  it("half of December paid and all of January owed comes to ₹10,500 for December and January", () => {
    expect(stillOwed([line("2026-12", "Tuition", 7000, 3500), line("2027-01", "Tuition", 7000, 0)], "2027-01-15")).toEqual({ amount: 10500, months: ["2026-12", "2027-01"] });
  });

  it("a family that owes nothing owes ₹0 for no month", () => {
    expect(stillOwed([line("2026-12", "Tuition", 7000, 7000)], "2027-01-15")).toEqual({ amount: 0, months: [] });
    expect(stillOwed([], "2027-01-15")).toEqual({ amount: 0, months: [] });
  });

  it("a month after the month of the last day is never counted: leaving on 15 January, February's ₹7,000 is left out", () => {
    expect(stillOwed([line("2027-01", "Tuition", 7000, 0), line("2027-02", "Tuition", 7000, 0)], "2027-01-15")).toEqual({ amount: 7000, months: ["2027-01"] });
  });

  it("paise add up to the paisa: ₹1,000.30 and ₹0.40 come to ₹1,000.70", () => {
    expect(stillOwed([line("2026-12", "Tuition", 1500.5, 500.2), line("2026-12", "Transport", 0.4, 0)], "2027-01-15").amount).toBe(1000.7);
  });
});

// Part 46's first review of #1577, finding 4: the child's page counted fees only to a recorded last day, and nothing
// showed while the family's notice ran.
describe("the last day Kabir's fees are counted to on his page", () => {
  it("once the office records 15 January 2027, that day, even when the family told another", () => {
    expect(leaverOwedDay({ takenBack: false, leftOn: "2027-01-15", toldLastDay: "2027-01-31" })).toBe("2027-01-15");
  });

  it("while his family has only told the school 31 January 2027, that day, so his fees show during the notice period", () => {
    expect(leaverOwedDay({ takenBack: false, leftOn: null, toldLastDay: "2027-01-31" })).toBe("2027-01-31");
  });

  it("with no last day recorded or told, none, and no fees are read", () => {
    expect(leaverOwedDay({ takenBack: false, leftOn: null, toldLastDay: null })).toBeNull();
  });

  it("once his admission is taken back as a mistake, none", () => {
    expect(leaverOwedDay({ takenBack: true, leftOn: "2027-01-15", toldLastDay: "2027-01-31" })).toBeNull();
  });
});
