import { describe, expect, it } from "vitest";
import { cellFromInput, inputFromCell } from "./input";
import { checkSheet, emptySheet, nextTabName, tabNameProblem, type Sheet } from "./model";

describe("checkSheet", () => {
  const good = (): Sheet => ({
    type: "sheet",
    version: 1,
    tabs: [
      {
        id: "a1b2c3d4",
        name: "Marks",
        rows: 41,
        cols: 8,
        cells: { A1: { v: "Name" }, B2: { v: 82 }, C2: { v: true }, D2: { f: "=SUM(B2:C2)" } },
        widths: { B: 180 },
        freeze: 1,
      },
    ],
  });

  const chart = { id: "c1", type: "column" as const, range: "A1:C7", title: "Unit Test 2", row: 0, col: 4, dx: 0, dy: 0, w: 480, h: 300 };

  it("accepts a sheet in Rahat's shape", () => {
    expect(checkSheet(good()).ok).toBe(true);
    expect(checkSheet({ ...good(), tabs: [{ ...good().tabs[0]!, charts: [chart, { ...chart, id: "c2", type: "pie", title: undefined }] }] }).ok).toBe(true);
    expect(checkSheet(emptySheet("abc")).ok).toBe(true);
  });

  it("refuses anything else, with what is wrong", () => {
    const cases: [string, (s: Sheet) => unknown, string][] = [
      ["a document's JSON", () => ({ type: "doc", content: [] }), "shape"],
      ["no tabs", (s) => ({ ...s, tabs: [] }), "shape"],
      ["eleven tabs", (s) => ({ ...s, tabs: Array.from({ length: 11 }, (_, i) => ({ ...s.tabs[0]!, id: `t${i}`, name: `T${i}` })) }), "shape"],
      ["a cell with both a value and a formula", (s) => ((s.tabs[0]!.cells.A1 = { v: 1, f: "=1" }), s), "shape"],
      ["an empty cell", (s) => ((s.tabs[0]!.cells.A1 = {}), s), "shape"],
      ["a formula without =", (s) => ((s.tabs[0]!.cells.A1 = { f: "SUM(A2)" }), s), "shape"],
      ["an unknown field", (s) => ((s.tabs[0]!.cells.A1 = { v: 1, colour: "red" } as never), s), "shape"],
      ["an infinite number", (s) => ((s.tabs[0]!.cells.A1 = { v: Infinity }), s), "shape"],
      ["a tab name Excel refuses", (s) => ((s.tabs[0]!.name = "Marks/Test"), s), "shape"],
      ["a grid past 1,000 rows", (s) => ((s.tabs[0]!.rows = 1001), s), "shape"],
      ["two tabs with one name", (s) => ({ ...s, tabs: [s.tabs[0]!, { ...s.tabs[0]!, id: "other", name: "MARKS" }] }), "tab_names"],
      ["a cell outside its tab's grid", (s) => ((s.tabs[0]!.cells.Z1 = { v: 1 }), s), "outside"],
      ["an address in small letters", (s) => ((s.tabs[0]!.cells.a1 = { v: 1 }), s), "outside"],
      ["something that is not an address", (s) => ((s.tabs[0]!.cells.Total = { v: 1 }), s), "outside"],
      ["a width for no column", (s) => ((s.tabs[0]!.widths = { "1": 80 }), s), "widths"],
      ["a chart of an unknown kind", (s) => ((s.tabs[0]!.charts = [{ ...chart, type: "radar" as never }]), s), "shape"],
      ["a chart too small", (s) => ((s.tabs[0]!.charts = [{ ...chart, w: 100 }]), s), "shape"],
      ["an empty chart title", (s) => ((s.tabs[0]!.charts = [{ ...chart, title: "" }]), s), "shape"],
      ["an empty list of charts", (s) => ((s.tabs[0]!.charts = []), s), "shape"],
      ["eleven charts", (s) => ((s.tabs[0]!.charts = Array.from({ length: 11 }, (_, i) => ({ ...chart, id: `c${i}` }))), s), "shape"],
      ["a chart of cells outside its tab", (s) => ((s.tabs[0]!.charts = [{ ...chart, range: "A1:Z3" }]), s), "charts"],
      ["a chart's cells in small letters", (s) => ((s.tabs[0]!.charts = [{ ...chart, range: "a1:c7" }]), s), "charts"],
      ["a chart's cells that are not cells", (s) => ((s.tabs[0]!.charts = [{ ...chart, range: "Marks" }]), s), "charts"],
      ["a chart sitting past the tab's last row", (s) => ((s.tabs[0]!.charts = [{ ...chart, row: 41 }]), s), "charts"],
      ["two charts with one id", (s) => ((s.tabs[0]!.charts = [chart, { ...chart }]), s), "charts"],
    ];
    for (const [what, change, problem] of cases) {
      expect(checkSheet(change(good())), what).toEqual({ ok: false, problem });
    }
  });
});

describe("tab names", () => {
  const s = emptySheet("t1");
  it("offers the next free Sheet N and checks a typed name", () => {
    expect(nextTabName(s)).toBe("Sheet 2");
    expect(tabNameProblem(s, "sheet 1")).toBe("taken");
    expect(tabNameProblem(s, "sheet 1", "t1")).toBeNull();
    expect(tabNameProblem(s, " ")).toBe("empty");
    expect(tabNameProblem(s, "x".repeat(32))).toBe("long");
    expect(tabNameProblem(s, "Term 1: marks")).toBe("characters");
    expect(tabNameProblem(s, "Unit Test 2")).toBeNull();
  });
});

describe("what a person types into a cell", () => {
  it("reads numbers, TRUE and FALSE, formulas and words as Excel does", () => {
    expect(cellFromInput("82")).toEqual({ v: 82 });
    expect(cellFromInput(" -4.5 ")).toEqual({ v: -4.5 });
    expect(cellFromInput("1,234.5")).toEqual({ v: 1234.5 });
    expect(cellFromInput("12,34,567")).toEqual({ v: 1234567 });
    expect(cellFromInput("1,2")).toEqual({ v: "1,2" });
    expect(cellFromInput("true")).toEqual({ v: true });
    expect(cellFromInput("=sum(B2:B5)")).toEqual({ f: "=SUM(B2:B5)" });
    expect(cellFromInput("= sum( c2 : c41 ) / 4")).toEqual({ f: "=SUM(C2:C41)/4" });
    // A formula Rahat cannot read, or with a word it doesn't know, stays exactly as typed.
    expect(cellFromInput("=SUM(")).toEqual({ f: "=SUM(" });
    expect(cellFromInput("=Total+b1")).toEqual({ f: "=Total+b1" });
    expect(cellFromInput("=#REF!+a1")).toEqual({ f: "=#REF!+A1" });
    expect(cellFromInput("=")).toEqual({ v: "=" });
    expect(cellFromInput("'007")).toEqual({ v: "007" });
    expect(cellFromInput("'")).toBeNull();
    expect(cellFromInput("Aarav Sharma ")).toEqual({ v: "Aarav Sharma " });
    expect(cellFromInput("")).toBeNull();
  });

  it("gives back what the person would type to make the cell again", () => {
    for (const typed of ["82", "-4.5", "TRUE", "=SUM(B2:B5)", "Aarav", "'007", "'=not a formula", "'TRUE"]) {
      expect(inputFromCell(cellFromInput(typed)!), typed).toBe(typed);
    }
    expect(inputFromCell(undefined)).toBe("");
  });
});
