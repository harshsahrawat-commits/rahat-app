import { describe, expect, it } from "vitest";
import { columnName } from "./address";
import { calculate, workingOrder } from "./calc";
import { criteriaTest } from "./functions";
import type { Cell, Sheet } from "./model";
import { displayText, type Value } from "./values";

/** A one-tab sheet from cells written as typed ("=SUM(A1:A3)" is a formula). */
function sheetOf(cells: Record<string, string | number | boolean>, more: Sheet["tabs"] = []): Sheet {
  const c: Record<string, Cell> = {};
  for (const [k, v] of Object.entries(cells)) c[k] = typeof v === "string" && v.startsWith("=") ? { f: v } : { v };
  return { type: "sheet", version: 1, tabs: [{ id: "t1", name: "Marks", rows: 100, cols: 26, cells: c }, ...more] };
}

/** The value of one formula, worked out over some cells. */
function value(formula: string, cells: Record<string, string | number | boolean> = {}): Value {
  return calculate(sheetOf({ ...cells, Z100: formula })).get("t1")!.get("Z100")!;
}

const shown = (formula: string, cells: Record<string, string | number | boolean> = {}) => displayText(value(formula, cells));

const marks = { A1: "Name", A2: "Aarav", A3: "Diya", A4: "Kabir", A5: "Myra", B1: "Maths", B2: 82, B3: 91, B4: 45, B5: "Absent" };

describe("arithmetic, as Excel works it out", () => {
  it("adds, multiplies and divides, with Excel's order and 15 digits", () => {
    expect(value("=1+2*3")).toBe(7);
    expect(value("=(1+2)*3")).toBe(9);
    expect(value("=2^3^2")).toBe(64);
    expect(value("=-2^2")).toBe(4);
    expect(value("=50%*80")).toBe(40);
    expect(shown("=0.1+0.2")).toBe("0.3");
    expect(value("=10/4")).toBe(2.5);
  });

  it("reads empty cells as 0, TRUE as 1 and digits typed as words as numbers", () => {
    expect(value("=A1+5")).toBe(5);
    expect(value("=A1+A2", { A1: true, A2: "12" })).toBe(13);
    expect(value("=A1", {})).toBe(0);
  });

  it("gives Excel's errors and carries them on", () => {
    expect(shown("=1/0")).toBe("#DIV/0!");
    expect(shown("=A1*2", { A1: "Absent" })).toBe("#VALUE!");
    expect(shown("=(1/0)+A1", { A1: "x" })).toBe("#DIV/0!");
    expect(shown("=0^0")).toBe("#NUM!");
    expect(shown("=(-8)^0.5")).toBe("#NUM!");
    expect(shown("=A1:A3+1")).toBe("#VALUE!");
    expect(shown("=NOSUCH(1)")).toBe("#NAME?");
    expect(shown("=Total*2")).toBe("#NAME?");
    expect(shown("=ROUND(1)")).toBe("#N/A");
    expect(shown("=SUM(")).toBe("#ERROR!");
    expect(shown("=Other!A1")).toBe("#REF!");
  });

  it("joins words and compares as Excel does, capitals ignored", () => {
    expect(value('=A2&" ("&B2&")"', marks)).toBe("Aarav (82)");
    expect(value('="abc"="ABC"')).toBe(true);
    expect(value('=2<"1"')).toBe(true); // numbers come before words
    expect(value('=A1=""')).toBe(true);
    expect(value("=A1=0")).toBe(true);
  });
});

describe("the school's functions", () => {
  it("totals, averages and counts a mark column, leaving out words", () => {
    expect(value("=SUM(B2:B5)", marks)).toBe(218);
    expect(value("=AVERAGE(B2:B5)", marks)).toBeCloseTo(72.6667, 3);
    expect(value("=COUNT(B2:B5)", marks)).toBe(3);
    expect(value("=COUNTA(B2:B5)", marks)).toBe(4);
    expect(value("=COUNTBLANK(B2:B7)", marks)).toBe(2);
    expect(value("=MIN(B2:B5)", marks)).toBe(45);
    expect(value("=MAX(B2:B5)", marks)).toBe(91);
    expect(value("=MEDIAN(B2:B5)", marks)).toBe(82);
    expect(value("=MEDIAN(1,2,3,4)")).toBe(2.5);
    expect(value("=SUM(B2:B3,10,\"5\")", marks)).toBe(188);
    expect(shown("=AVERAGE(A1:A5)", marks)).toBe("#DIV/0!");
    expect(value("=MAX(A1:A5)", marks)).toBe(0);
  });

  it("carries an error inside a summed range", () => {
    expect(shown("=SUM(B1:B2)", { B1: "=1/0", B2: 4 })).toBe("#DIV/0!");
    expect(value("=COUNT(B1:B2)", { B1: "=1/0", B2: 4 })).toBe(1);
  });

  it("rounds as Excel does: halves away from zero", () => {
    expect(value("=ROUND(2.5,0)")).toBe(3);
    expect(value("=ROUND(-2.5,0)")).toBe(-3);
    expect(value("=ROUND(2.675,2)")).toBe(2.68);
    expect(value("=ROUND(72.6667,1)")).toBe(72.7);
    expect(value("=ROUND(1234,-2)")).toBe(1200);
    expect(value("=ROUNDUP(3.21,1)")).toBe(3.3);
    expect(value("=ROUNDDOWN(-3.29,1)")).toBe(-3.2);
    expect(value("=ABS(-4)")).toBe(4);
  });

  it("rounds very small and very large numbers, written with an exponent", () => {
    expect(value("=ROUND(0.0000001,8)")).toBe(0.0000001);
    expect(value("=ROUND(0.00000015,7)")).toBe(0.0000002);
    expect(value("=ROUNDDOWN(0.00000019,7)")).toBe(0.0000001);
    expect(value("=ROUND(1E+21,2)")).toBe(1e21);
    expect(value("=ROUND(123456789012345678901,-20)")).toBe(1e20);
  });

  it("decides grades with IF and works only the branch taken", () => {
    const grade = '=IF(B2>=91,"A1",IF(B2>=81,"A2","B1"))';
    expect(value(grade, { B2: 95 })).toBe("A1");
    expect(value(grade, { B2: 82 })).toBe("A2");
    expect(value(grade, { B2: 12 })).toBe("B1");
    expect(value("=IF(A1=0,0,1/A1)")).toBe(0);
    expect(value("=IF(1>2,5)")).toBe(false);
    expect(value("=IF(TRUE,,5)")).toBe(0);
    expect(shown('=IF("maybe",1,2)')).toBe("#VALUE!");
    expect(value("=IFERROR(1/0,\"-\")")).toBe("-");
    expect(value("=IFERROR(4,\"-\")")).toBe(4);
  });

  it("combines conditions with AND, OR and NOT", () => {
    expect(value("=AND(B2>33,B3>33)", marks)).toBe(true);
    expect(value("=OR(B4>90,B2>90)", marks)).toBe(false);
    expect(value("=NOT(B2>33)", marks)).toBe(false);
    expect(value("=AND(A1:A2)", { A1: true, A2: 1 })).toBe(true);
    expect(shown("=AND(A1:A2)", { A1: "x" })).toBe("#VALUE!");
  });

  it("counts, totals and averages the rows that meet a test", () => {
    expect(value('=COUNTIF(B2:B5,">=33")', marks)).toBe(3);
    expect(value('=COUNTIF(B2:B5,"absent")', marks)).toBe(1);
    expect(value("=COUNTIF(B2:B5,82)", marks)).toBe(1);
    expect(value('=COUNTIF(A2:A5,"*ra*")', marks)).toBe(2);
    expect(value('=COUNTIF(A2:A5,"?iya")', marks)).toBe(1);
    expect(value('=COUNTIF(B2:B7,"")', marks)).toBe(2);
    expect(value('=COUNTIF(B2:B7,"<>")', marks)).toBe(4);
    expect(value('=SUMIF(B2:B5,">50")', marks)).toBe(173);
    expect(value('=SUMIF(A2:A5,"Diya",B2:B5)', marks)).toBe(91);
    expect(value('=AVERAGEIF(B2:B5,">50")', marks)).toBe(86.5);
    expect(shown('=AVERAGEIF(B2:B5,">95")', marks)).toBe("#DIV/0!");
  });

  it("reads criteria the way Excel does", () => {
    expect(criteriaTest("<>Absent")("Present")).toBe(true);
    expect(criteriaTest("<>Absent")("absent")).toBe(false);
    expect(criteriaTest("<5")(4)).toBe(true);
    expect(criteriaTest("<5")("4")).toBe(false);
    expect(criteriaTest("=5")("5")).toBe(true);
    expect(criteriaTest("~*")("*")).toBe(true);
    expect(criteriaTest("~*")("x")).toBe(false);
    expect(criteriaTest("a.b")("axb")).toBe(false);
    expect(criteriaTest(true)(true)).toBe(true);
    expect(criteriaTest(">m")("Myra")).toBe(true);
  });

  it("ranks a child's total, ties sharing a rank", () => {
    const cells = { G2: 300, G3: 280, G4: 300, G5: 250 };
    expect(value("=RANK(G3,$G$2:$G$5)", cells)).toBe(3);
    expect(value("=RANK(G2,G2:G5)", cells)).toBe(1);
    expect(value("=RANK.EQ(G4,G2:G5)", cells)).toBe(1);
    expect(value("=RANK(G5,G2:G5,1)", cells)).toBe(1);
    expect(shown("=RANK(1,G2:G5)", cells)).toBe("#N/A");
    expect(shown("=RANK(80,A1:A3)", { A1: 80, A2: "=1/0", A3: 90 })).toBe("#DIV/0!");
  });

  it("works with words", () => {
    expect(value('=CONCAT(A2," ",A3)', marks)).toBe("Aarav Diya");
    expect(value("=CONCAT(A2:A3)", marks)).toBe("AaravDiya");
    expect(value('=CONCATENATE("4","-","A")')).toBe("4-A");
    expect(value("=LEN(A2)", marks)).toBe(5);
    expect(value("=UPPER(A2)", marks)).toBe("AARAV");
    expect(value("=LOWER(A2)", marks)).toBe("aarav");
    expect(value('=TRIM("  Aarav   Sharma ")')).toBe("Aarav Sharma");
    expect(value("=LEN(12.5)")).toBe(4);
  });
});

describe("calculate", () => {
  it("works formulas out after the formulas they use, whatever the order", () => {
    const values = calculate(sheetOf({ A1: "=A2*2", A2: "=A3+1", A3: 4 })).get("t1")!;
    expect(values.get("A1")).toBe(10);
    expect(values.get("A2")).toBe(5);
  });

  it("works out a SUMIF's whole sum area first, though only its top-left cell is named", () => {
    // C1 is stored before B2, and names only B1: Excel adds B1:B2.
    const values = calculate(sheetOf({ C1: "=SUMIF(A1:A2,1,B1)", A1: 1, A2: 1, B1: 10, B2: "=B1*2" })).get("t1")!;
    expect(values.get("C1")).toBe(30);
    const average = calculate(sheetOf({ C1: "=AVERAGEIF(A1:A2,1,B1)", A1: 1, A2: 1, B1: 10, B2: "=B1*2" })).get("t1")!;
    expect(average.get("C1")).toBe(15);
    const loop = calculate(sheetOf({ B2: "=SUMIF(A1:A2,1,B1)", A1: 1, A2: 1, B1: 10 })).get("t1")!;
    expect(displayText(loop.get("B2")!)).toBe("#LOOP!");
    // A sum range written larger than the test area adds only the test area's size of it.
    const below = calculate(sheetOf({ A1: 1, A2: 1, B1: 10, B2: 20, B3: "=SUMIF(A1:A2,1,B1:B3)" })).get("t1")!;
    expect(below.get("B3")).toBe(30);
  });

  it("finds the smallest and largest of three full tabs' worth of numbers without running out of stack", () => {
    const cells: Record<string, number | string> = {};
    // Every cell of A1:AY1000 holds a number: 153,000 numbers in all, more than a function call takes.
    for (let r = 1; r <= 1000; r += 1) for (let c = 0; c < 51; c += 1) cells[`${columnName(c)}${r}`] = r;
    cells.A500 = -7;
    cells.AZ1 = "=MAX(A1:AY1000,A1:AY1000,A1:AY1000)";
    cells.AZ2 = "=MIN(A1:AY1000,A1:AY1000,A1:AY1000)";
    const s = sheetOf(cells);
    s.tabs[0]!.rows = 1000;
    s.tabs[0]!.cols = 52;
    const values = calculate(s).get("t1")!;
    expect(values.get("AZ1")).toBe(1000);
    expect(values.get("AZ2")).toBe(-7);
  });

  it("works a chain of a thousand rows without running out of stack", () => {
    const cells: Record<string, string | number> = { A1: 1 };
    for (let r = 2; r <= 1000; r += 1) cells[`A${r}`] = `=A${r - 1}+1`;
    const s = sheetOf(cells);
    s.tabs[0]!.rows = 1000;
    expect(calculate(s).get("t1")!.get("A1000")).toBe(1000);
  });

  it("shows #LOOP! for formulas that lead back to themselves, and carries it on", () => {
    const values = calculate(sheetOf({ A1: "=B1+1", B1: "=A1+1", C1: "=A1*2", D1: "=SUM(D1:D3)", E1: 5 })).get("t1")!;
    expect(values.get("A1")).toEqual({ error: "#LOOP!" });
    expect(values.get("B1")).toEqual({ error: "#LOOP!" });
    expect(values.get("C1")).toEqual({ error: "#LOOP!" });
    expect(values.get("D1")).toEqual({ error: "#LOOP!" });
    expect(values.get("E1")).toBe(5);
  });

  it("reads other tabs by name, capitals ignored", () => {
    const s = sheetOf({ C42: "=AVERAGE(C2:C3)", C2: 70, C3: 80 }, [
      { id: "t2", name: "Unit Test 2", rows: 10, cols: 5, cells: { A1: { f: "=marks!C42+1" }, A2: { f: "=A1" } } },
    ]);
    s.tabs[0]!.cells.A1 = { f: "='unit test 2'!A2*2" };
    const values = calculate(s);
    expect(values.get("t2")!.get("A1")).toBe(76);
    expect(values.get("t1")!.get("A1")).toBe(152);
  });

  it("keeps typed values as they are", () => {
    const values = calculate(sheetOf({ A1: "Roll no", A2: 7, A3: false })).get("t1")!;
    expect([...values.entries()]).toEqual([
      ["A1", "Roll no"],
      ["A2", 7],
      ["A3", false],
    ]);
  });

  it("puts formulas of a loop in one group, after the cells they use", () => {
    const uses = new Map([
      ["a", ["b"]],
      ["b", ["a", "c"]],
      ["c", []],
    ]);
    expect(workingOrder(["a", "b", "c"], uses)).toEqual([
      { cells: ["c"], loop: false },
      { cells: ["b", "a"], loop: true },
    ]);
  });
});
