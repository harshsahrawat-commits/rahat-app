import { describe, expect, it } from "vitest";
import {
  dayWords,
  formatRupees,
  indianDay,
  monthFromSlug,
  monthSlug,
  monthsInForce,
  monthWords,
  paidWords,
  payLines,
  payslipView,
  rupees,
  type PayslipRow,
} from "./payslip";

/**
 * An employee's own pay as My pay and the payslip show it (docs/pay.md):
 * the version in force, the lines and totals as the sheet gave them, and
 * rupees and dates in words.
 */

const ROW: PayslipRow = {
  id: "aaaaaaaa-0000-4000-8000-0000000000a1",
  month: "2026-10-01",
  version: 1,
  paid_on: "2026-11-01",
  net: 42000,
  gross: 50000,
  deductions: 8000,
  lines: [
    { label: "Basic pay", amount: 30000, side: "earning" },
    { label: "HRA", amount: 20000, side: "earning" },
    { label: "PF", amount: 3600, side: "deduction" },
    { label: "TDS", amount: 4400, side: "deduction" },
  ],
  adds_up: true,
  sheet_code: "EMP-014",
  created_at: "2026-11-01T20:00:00Z",
};

describe("which version of each month is in force", () => {
  it("keeps the highest version of each month, newest month first, whatever order the rows came in", () => {
    const rows = [
      { month: "2026-08-01", version: 1, id: "aug" },
      { month: "2026-10-01", version: 1, id: "oct-1" },
      { month: "2026-10-01", version: 3, id: "oct-3" },
      { month: "2026-09-01", version: 2, id: "sep-2" },
      { month: "2026-10-01", version: 2, id: "oct-2" },
      { month: "2026-09-01", version: 1, id: "sep-1" },
    ];
    expect(monthsInForce(rows).map((r) => r.id)).toEqual(["oct-3", "sep-2", "aug"]);
    expect(monthsInForce([])).toEqual([]);
  });

  it("counts across a year's turn by the date, not by the month's name", () => {
    const rows = [
      { month: "2026-12-01", version: 1 },
      { month: "2027-01-01", version: 1 },
    ];
    expect(monthsInForce(rows).map((r) => r.month)).toEqual(["2027-01-01", "2026-12-01"]);
  });
});

describe("a payslip's lines and totals", () => {
  it("splits the lines into earnings and deductions in the sheet's order, and takes the sheet's own totals", () => {
    const v = payslipView(ROW);
    expect(v.earnings.map((l) => l.label)).toEqual(["Basic pay", "HRA"]);
    expect(v.deductions.map((l) => l.label)).toEqual(["PF", "TDS"]);
    expect(v.gross).toBe(50000);
    expect(v.totalDeductions).toBe(8000);
    expect(v.net).toBe(42000);
    expect(v.addsUp).toBe(true);
    expect(v.code).toBe("EMP-014");
  });

  it("shows a total the sheet gave as it gave it, even when the lines say otherwise, and leaves the warning to the database", () => {
    const v = payslipView({ ...ROW, gross: 51000, adds_up: false });
    expect(v.gross).toBe(51000);
    expect(v.addsUp).toBe(false);
  });

  it("sums the lines, in paise, only where the sheet gave no total", () => {
    const v = payslipView({
      ...ROW,
      gross: null,
      deductions: null,
      lines: [
        { label: "Basic pay", amount: 0.1, side: "earning" },
        { label: "DA", amount: 0.2, side: "earning" },
        { label: "PF", amount: 0.05, side: "deduction" },
      ],
    });
    expect(v.gross).toBe(0.3);
    expect(v.totalDeductions).toBe(0.05);
  });

  it("gives no total at all where there is neither a total nor a line, as for a month only ticked paid", () => {
    const v = payslipView({ ...ROW, gross: null, deductions: null, net: null, lines: [], adds_up: null });
    expect(v.gross).toBeNull();
    expect(v.totalDeductions).toBeNull();
    expect(v.net).toBeNull();
    // Nothing to check is not "does not add up".
    expect(v.addsUp).toBe(true);
  });

  it("reads numeric amounts that arrive as strings", () => {
    const v = payslipView({ ...ROW, net: "42000.50", gross: "50000", deductions: "7999.50" });
    expect(v.net).toBe(42000.5);
    expect(v.gross).toBe(50000);
    expect(v.totalDeductions).toBe(7999.5);
    expect(rupees("")).toBeNull();
    expect(rupees("abc")).toBeNull();
  });

  it("leaves out anything that is not a line rather than show it wrong", () => {
    expect(payLines(null)).toEqual([]);
    expect(payLines({ label: "Basic" })).toEqual([]);
    expect(
      payLines([
        { label: "Basic pay", amount: 100, side: "earning" },
        { label: "Bonus", amount: 50, side: "gift" },
        { label: "", amount: 5, side: "earning" },
        { label: "PF", amount: "x", side: "deduction" },
        "PF 300",
        null,
      ]),
    ).toEqual([{ label: "Basic pay", amount: 100, side: "earning" }]);
  });
});

describe("rupees, months and days in words", () => {
  it("writes rupees in Indian grouping, with paise only when there are some", () => {
    expect(formatRupees(42000)).toBe("₹42,000");
    expect(formatRupees(125000)).toBe("₹1,25,000");
    expect(formatRupees(1250.5)).toBe("₹1,250.50");
    expect(formatRupees(99.99)).toBe("₹99.99");
    expect(formatRupees(0)).toBe("₹0");
  });

  it("names the month and the day in full, with the year", () => {
    expect(monthWords("2026-10-01")).toBe("October 2026");
    expect(dayWords("2026-11-01")).toBe("1 November 2026");
    expect(paidWords("2026-11-01", "Not paid yet")).toBe("Paid on 1 November 2026");
    expect(paidWords(null, "Not paid yet")).toBe("Not paid yet");
  });

  it("takes the day a payslip was recorded in India, not in UTC", () => {
    // 20:00 UTC on 1 November is 1:30 am on 2 November in India.
    expect(indianDay("2026-11-01T20:00:00Z")).toBe("2026-11-02");
    expect(indianDay("2026-11-01T10:00:00+00:00")).toBe("2026-11-01");
  });
});

describe("the month in a payslip's address", () => {
  it("is the month's year and number, and only that", () => {
    expect(monthSlug("2026-10-01")).toBe("2026-10");
    expect(monthFromSlug("2026-10")).toBe("2026-10-01");
    expect(monthFromSlug("2027-01")).toBe("2027-01-01");
    for (const bad of ["2026-13", "2026-00", "2026-1", "2026-10-01", "1999-12", "october", "", "../2026-10"]) {
      expect(monthFromSlug(bad), bad).toBeNull();
    }
  });
});
