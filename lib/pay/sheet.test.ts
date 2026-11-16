import { describe, expect, it } from "vitest";
import {
  addsUp,
  columnProblems,
  findHeadings,
  guessRole,
  hasAmounts,
  hasPay,
  headingKey,
  layoutOf,
  readAmount,
  readColumns,
  readDay,
  readRows,
  type Column,
} from "./sheet";

/**
 * Reading the accounts office's month sheet (docs/pay.md, "Uploading the
 * month's sheet"; pull request 4): the headings, what each column holds,
 * amounts and days as registers write them, and each person's row, with no
 * figure worked out by Rahat.
 */

describe("the headings", () => {
  it("reads a heading without case, punctuation or a bracketed note", () => {
    expect(headingKey(" Basic Pay (₹) ")).toBe("basic pay");
    expect(headingKey("E-mail")).toBe("e mail");
    // A heading in Hindi keeps its own words, so it is remembered as itself.
    expect(headingKey("मूल वेतन (₹)")).toBe("मूल वेतन");
  });

  it("knows the words salary registers use, and leaves the rest out", () => {
    expect(guessRole("Employee Name")).toBe("name");
    expect(guessRole("Emp. Code")).toBe("code");
    expect(guessRole("Email ID")).toBe("email");
    expect(guessRole("Basic")).toBe("earning");
    expect(guessRole("HRA")).toBe("earning");
    expect(guessRole("Washing allowance")).toBe("earning");
    expect(guessRole("Income tax (TDS)")).toBe("deduction");
    expect(guessRole("EPF")).toBe("deduction");
    expect(guessRole("Advance recovery")).toBe("deduction");
    expect(guessRole("Gross Salary")).toBe("gross");
    expect(guessRole("Total Deductions")).toBe("deductions");
    expect(guessRole("Net Payable")).toBe("net");
    expect(guessRole("Payment date")).toBe("paidOn");
    expect(guessRole("S. No.")).toBe("skip");
    expect(guessRole("Bank account")).toBe("skip");
    expect(guessRole("")).toBe("skip");
    // A heading that is a plain object's property name is a heading like any other.
    expect(guessRole("Constructor")).toBe("skip");
    expect(guessRole("toString")).toBe("skip");
  });

  it("finds the headings row under a title, as the first with who and one more heading Rahat knows", () => {
    const rows = [["Sunrise School"], ["Salary register, October 2026"], [], ["S. No.", "Name", "Basic", "Net pay"], ["1", "Asha", "30000", "28000"]];
    expect(findHeadings(rows)).toBe(3);
    expect(findHeadings([["Basic", "Net pay"], ["1", "2"]])).toBeNull();
    expect(findHeadings([["Name", "Remarks"]])).toBeNull();
  });

  it("reads each column as the accounts office chose, else as the school's last sheet did, else as Rahat guesses", () => {
    const headings = ["S. No.", "Name", "Basic", "Spl. Pay", "", "Net pay"];
    expect(readColumns(headings, null, null)).toEqual([
      { index: 0, heading: "S. No.", role: "skip" },
      { index: 1, heading: "Name", role: "name" },
      { index: 2, heading: "Basic", role: "earning" },
      { index: 3, heading: "Spl. Pay", role: "skip" },
      { index: 5, heading: "Net pay", role: "net" },
    ]);
    const remembered = { sheet: "Sheet1", header_row: 1, columns: [{ heading: "spl pay", role: "earning" as const }] };
    expect(readColumns(headings, remembered, null)[3]!.role).toBe("earning");
    expect(readColumns(headings, remembered, ["skip", "name", "earning", "deduction", "net"])[3]!.role).toBe("deduction");
    // A choice that does not fit the columns is no choice.
    expect(readColumns(headings, null, ["name"])[1]!.role).toBe("name");
    // A heading longer than a layout keeps is still found by what it keeps.
    const longHeading = `Special allowance for ${"extra duty ".repeat(8)}`;
    const keptLong = layoutOf("Sheet1", 1, [{ index: 0, heading: "Name", role: "name" }, { index: 1, heading: longHeading, role: "deduction" }]);
    expect(readColumns(["Name", longHeading], keptLong, null).map((c) => c.role)).toEqual(["name", "deduction"]);
    // A remembered heading with no words of its own is no one's.
    const blank = { sheet: "Sheet1", header_row: 1, columns: [{ heading: "₹", role: "net" as const }] };
    expect(readColumns(["Name", "Basic", "मूल वेतन"], blank, null).map((c) => c.role)).toEqual(["name", "earning", "skip"]);
  });

  it("keeps the columns for next month by their headings' words, within what pay_batches takes", () => {
    const columns = readColumns(["S. No.", "Name", "Basic Pay (₹)", "Net pay"], null, null);
    expect(layoutOf("Sheet1", 4, columns)).toEqual({
      sheet: "Sheet1",
      header_row: 4,
      columns: [
        { heading: "s no", role: "skip" },
        { heading: "name", role: "name" },
        { heading: "basic pay", role: "earning" },
        { heading: "net pay", role: "net" },
      ],
    });
    const long = Array.from({ length: 60 }, (_, i) => ({ index: i, heading: `${"वेतन ".repeat(15)}${i}`, role: (i < 40 ? "earning" : "skip") as Column["role"] }));
    const kept = layoutOf("Sheet1", 1, long);
    expect(new TextEncoder().encode(JSON.stringify(kept)).length).toBeLessThanOrEqual(7000);
    expect(kept.columns.every((c) => c.role === "earning")).toBe(true);
    expect(kept.columns[0]!.heading).toBe(`${"वेतन ".repeat(12)}`.trim());
  });

  it("refuses two columns for one thing, no column for who, and more lines than a payslip holds", () => {
    const col = (role: Column["role"], index = 0): Column => ({ index, heading: role, role });
    expect(columnProblems([col("name"), col("net"), col("net", 1)])).toEqual([{ kind: "twoColumns", role: "net" }]);
    expect(columnProblems([col("earning"), col("net")])).toEqual([{ kind: "noOne" }]);
    expect(columnProblems([col("email"), ...Array.from({ length: 41 }, (_, i) => col("earning", i + 1))])).toEqual([{ kind: "tooManyLines" }]);
    expect(columnProblems([col("code"), col("earning"), col("earning", 1)])).toEqual([]);
  });
});

describe("amounts and days as registers write them", () => {
  it("reads rupees with the symbol, Indian commas and /-, to the paisa; anything else is not an amount", () => {
    expect(readAmount("₹42,000")).toBe(42000);
    expect(readAmount("1,23,456.50")).toBe(123456.5);
    expect(readAmount("Rs. 900/-")).toBe(900);
    expect(readAmount("3333.3333")).toBe(3333.33);
    expect(readAmount("")).toBeNull();
    expect(readAmount("-")).toBeNull();
    expect(readAmount("-500")).toBe("bad");
    expect(readAmount("abc")).toBe("bad");
    expect(readAmount("10000000")).toBe("bad");
  });

  it("reads a day first, as Indian schools write it, and only a real day", () => {
    expect(readDay("01/11/2026")).toBe("2026-11-01");
    expect(readDay("1-11-2026")).toBe("2026-11-01");
    expect(readDay("1.11.2026")).toBe("2026-11-01");
    expect(readDay("2026-11-01")).toBe("2026-11-01");
    expect(readDay("1 Nov 2026")).toBe("2026-11-01");
    expect(readDay("1st November, 2026")).toBe("2026-11-01");
    expect(readDay("01/11/2026 10:30")).toBe("2026-11-01");
    expect(readDay("")).toBeNull();
    expect(readDay("31/11/2026")).toBe("bad");
    expect(readDay("Nov 1")).toBe("bad");
  });
});

describe("each person's row", () => {
  const headings = ["S. No.", "Name", "Emp code", "Email", "Basic", "HRA", "PF", "TDS", "Gross", "Total deductions", "Net pay", "Paid on"];
  const columns = readColumns(headings, null, null);

  it("reads who it is, the amounts as given, a line for each earning and deduction above zero, and the day paid", () => {
    const rows = [headings, ["1", " Asha  Verma ", "E-014", "Asha@School.in", "30,000", "12000", "1800", "0", "42000", "1800", "40200", "01/11/2026"]];
    const read = readRows(rows, 0, columns);
    expect(read.problems).toEqual([]);
    expect(read.rows).toEqual([
      {
        row: 2,
        name: "Asha Verma",
        code: "E-014",
        email: "asha@school.in",
        paidOn: "2026-11-01",
        gross: 42000,
        deductions: 1800,
        net: 40200,
        lines: [
          { label: "Basic", amount: 30000, side: "earning" },
          { label: "HRA", amount: 12000, side: "earning" },
          { label: "PF", amount: 1800, side: "deduction" },
        ],
      },
    ]);
  });

  it("leaves out empty rows and the total row, and names every row it cannot read", () => {
    const rows = [
      headings,
      ["", "", "", "", "", "", "", "", "", "", "", ""],
      ["1", "Ravi", "", "", "abc", "", "", "", "", "", "100", "32/13/2026"],
      ["2", "", "", "", "5000", "", "", "", "", "", "5000", ""],
      ["", "Total", "", "", "35000", "", "", "", "", "", "45200", ""],
      ["", "", "", "", "35000", "", "", "", "", "", "45200", "Grand Total"],
    ];
    const read = readRows(rows, 0, columns);
    expect(read.rows.map((r) => r.row)).toEqual([3]);
    expect(read.problems).toEqual([
      { row: 3, kind: "amount", heading: "Basic", words: "abc" },
      { row: 3, kind: "day", words: "32/13/2026" },
      { row: 4, kind: "noOne" },
    ]);
  });

  it("counts a row as having pay only with an amount, a line or a day paid", () => {
    expect(hasPay({ paidOn: null, gross: null, deductions: null, net: null, lines: [] })).toBe(false);
    expect(hasPay({ paidOn: "2026-11-01", gross: null, deductions: null, net: null, lines: [] })).toBe(true);
    expect(hasPay({ paidOn: null, gross: null, deductions: null, net: 500, lines: [] })).toBe(true);
    // A register's formulas read 0, 0 and 0 for someone whose pay is not in yet: no amount.
    expect(hasPay({ paidOn: null, gross: 0, deductions: 0, net: 0, lines: [] })).toBe(false);
    expect(hasAmounts({ gross: 0, deductions: 0, net: 0, lines: [] })).toBe(false);
    expect(hasAmounts({ gross: 0, deductions: 0, net: 0, lines: [{ label: "Basic", amount: 100, side: "earning" }] })).toBe(true);
  });
});

describe("whether a row adds up, as pay_adds_up() decides", () => {
  const lines = [
    { label: "Basic", amount: 30000, side: "earning" as const },
    { label: "HRA", amount: 20000, side: "earning" as const },
    { label: "PF", amount: 8000, side: "deduction" as const },
  ];

  it("checks the net against the lines, and the gross and total deductions where given, to the rupee", () => {
    expect(addsUp(lines, null, null, 42000)).toBe(true);
    expect(addsUp(lines, 50000, 8000, 42000.5)).toBe(true);
    expect(addsUp(lines, null, null, 41000)).toBe(false);
    // The net is right but the gross is 1,000 off: it does not add up either.
    expect(addsUp(lines, 51000, null, 42000)).toBe(false);
    expect(addsUp(lines, null, 9000, 42000)).toBe(false);
  });

  it("has nothing to check with no net or no earning line", () => {
    expect(addsUp(lines, null, null, null)).toBeNull();
    expect(addsUp([lines[2]!], null, null, 0)).toBeNull();
  });
});
