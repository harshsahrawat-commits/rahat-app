import { describe, expect, it } from "vitest";
import { checkSheet, type Sheet } from "./model";
import { changeCells, CHANGE_CELLS_MAX, findTab, NEW_SHEET_CELLS, placeChart, readSheet, sheetFromRows, shownCells, usedArea } from "./rahat";

/**
 * What Rahat reads and changes in a sheet, before the bar's tools hand it
 * on (lib/agent/tools/documents.ts and sheets.ts test the tools).
 */

const ids = () => {
  let t = 0;
  let c = 0;
  return { tab: () => `tab-${++t}`, chart: () => `chart-${++c}` };
};

function marks(): Sheet {
  const made = sheetFromRows(
    [
      {
        name: "Marks",
        rows: [
          ["Name", "UT1", "UT2", "Total"],
          ["Aarav Test", "18", "15", "=B2+C2"],
          ["Diya Test", "20", "19", "=B3+C3"],
          ["Kabir Test", "12", "16", "=B4+C4"],
        ],
        headings: true,
      },
      { name: "Grades", rows: [["Grade", "Children"], ["A", '=COUNTIF(Marks!D2:D4,">=30")']], headings: false },
    ],
    [],
    ids(),
  );
  if (!made.ok) throw new Error(made.why);
  return made.sheet;
}

describe("a sheet Rahat writes", () => {
  it("reads each entry as typing into the cell is read, and passes the sheet's own check", () => {
    const made = sheetFromRows([{ name: "Fees", rows: [["15/11/2026", "85%", "TRUE", "1,23,456", "'007", "=SUM(D1:D1)", " ", "Words"]], headings: false }], [], ids());
    expect(made.ok).toBe(true);
    if (!made.ok) return;
    expect(checkSheet(made.sheet).ok).toBe(true);
    expect(made.sheet.tabs[0]!.cells).toEqual({
      A1: { v: 46341, s: { nf: "date" } },
      B1: { v: 0.85, s: { nf: "percent" } },
      C1: { v: true },
      D1: { v: 123456 },
      E1: { v: "007" },
      F1: { f: "=SUM(D1:D1)" },
      H1: { v: "Words" },
    });
  });

  it("makes a heading row bold and keeps it in view, and widens a column for its longest words", () => {
    const tab = marks().tabs[0]!;
    expect(tab).toMatchObject({ id: "tab-1", name: "Marks", rows: 100, cols: 26, freeze: 1 });
    expect(tab.cells.A1).toEqual({ v: "Name", s: { b: true } });
    expect(tab.cells.D1).toEqual({ v: "Total", s: { b: true } });
    expect(tab.cells.A2).toEqual({ v: "Aarav Test" });
    // "Kabir Test" needs more than the usual 100 pixels; a column of short marks keeps the usual width.
    expect(tab.widths?.A).toBeUndefined();
    const long = sheetFromRows([{ name: "Children", rows: [["Name"], ["Aarav Test Sharma of Rohini"]], headings: true }], [], ids());
    expect(long.ok && long.sheet.tabs[0]!.widths?.A).toBeGreaterThan(100);
    expect(marks().tabs[1]!.freeze).toBeUndefined();
  });

  it("makes the empty sheet New sheet makes from no tabs, and puts charts beside their cells", () => {
    const empty = sheetFromRows([], [], ids());
    expect(empty.ok && empty.sheet.tabs).toEqual([{ id: "tab-1", name: "Sheet 1", rows: 100, cols: 26, cells: {} }]);
    const withChart = sheetFromRows([{ name: "Marks", rows: [["Name", "UT1"], ["Aarav", "18"], ["Diya", "20"]], headings: true }], [{ tab: "marks", type: "pie", cells: "$A$1:$B$3", title: " UT1 " }], ids());
    expect(withChart.ok && withChart.sheet.tabs[0]!.charts).toEqual([{ id: "chart-1", type: "pie", range: "A1:B3", title: "UT1", row: 0, col: 3, dx: 0, dy: 0, w: 480, h: 300 }]);
  });

  it("refuses what a sheet cannot hold, and charts it cannot draw, saying which tab", () => {
    const rows = [["Name", "UT1"], ["Aarav", "18"]];
    expect(sheetFromRows(Array.from({ length: 11 }, (_, i) => ({ name: `T${i}`, rows, headings: false })), [], ids())).toEqual({ ok: false, why: "too_many_tabs" });
    expect(sheetFromRows([{ name: "A/B", rows, headings: false }], [], ids())).toEqual({ ok: false, why: "tab_name", tab: "A/B" });
    expect(sheetFromRows([{ name: "Wide", rows: [Array.from({ length: 53 }, () => "1")], headings: false }], [], ids())).toEqual({ ok: false, why: "outside", tab: "Wide" });
    expect(sheetFromRows([{ name: "Long", rows: [["x".repeat(5001)]], headings: false }], [], ids())).toEqual({ ok: false, why: "too_long", tab: "Long" });
    const many = Array.from({ length: Math.ceil(NEW_SHEET_CELLS / 3) + 1 }, (_, i) => [`Child ${i}`, "18", "15"]);
    expect(sheetFromRows([{ name: "Many", rows: many, headings: false }], [], ids())).toEqual({ ok: false, why: "too_many_cells" });
    const one = [{ name: "Marks", rows, headings: true }];
    expect(sheetFromRows(one, [{ tab: "Grades", type: "bar", cells: "A1:B2", title: null }], ids())).toEqual({ ok: false, why: "chart_tab", tab: "Grades" });
    expect(sheetFromRows(one, [{ tab: "Marks", type: "bar", cells: "A1", title: null }], ids())).toEqual({ ok: false, why: "chart_numbers", tab: "Marks" });
    expect(sheetFromRows(one, [{ tab: "Marks", type: "bar", cells: "A1:B", title: null }], ids())).toEqual({ ok: false, why: "chart_cells", tab: "Marks" });
  });
});

describe("reading a sheet", () => {
  it("hands back each cell by its address, as typed and as it shows, tab by tab", () => {
    const read = readSheet(marks(), null, 20_000)!;
    expect(read.next).toBeNull();
    expect(read.tabs.map((t) => [t.name, t.used])).toEqual([
      ["Marks", "A1:D4"],
      ["Grades", "A1:B2"],
    ]);
    expect(read.tabs[0]!.cells).toMatchObject({ A1: "Name", B2: "18", D3: { typed: "=B3+C3", shows: "39" } });
    expect(read.tabs[1]!.cells.B2).toEqual({ typed: '=COUNTIF(Marks!D2:D4,">=30")', shows: "2" });
    expect(usedArea({ id: "t", name: "T", rows: 5, cols: 5, cells: { C3: { s: { b: true } } } })).toBeNull();
  });

  it("comes back in parts from a cell, never cutting a cell in two, and every cell once", () => {
    const sheet = marks();
    const seen: string[] = [];
    let from: string | null = null;
    let parts = 0;
    do {
      const part: { tabs: { name: string; cells: Record<string, unknown> }[]; next: string | null } = readSheet(sheet, from, 120)!;
      for (const t of part.tabs) for (const address of Object.keys(t.cells)) seen.push(`${t.name}!${address}`);
      from = part.next;
      parts += 1;
    } while (from !== null && parts < 50);
    expect(parts).toBeGreaterThan(2);
    expect(seen).toHaveLength(20);
    expect(new Set(seen).size).toBe(20);
    expect(readSheet(sheet, "tab-1!D3", 20_000)!.tabs[0]).toMatchObject({ from: "D3", cells: { D3: expect.anything(), A4: "Kabir Test" } });
    expect(readSheet(sheet, "nowhere!A1", 20_000)).toBeNull();
    expect(readSheet(sheet, "tab-1!ZZ9", 20_000)).toBeNull();
  });

  it("cuts a very long cell and says so", () => {
    const made = sheetFromRows([{ name: "Notes", rows: [["y".repeat(4000)]], headings: false }], [], ids());
    const read = readSheet(made.ok ? made.sheet : marks(), null, 20_000)!;
    expect(read.tabs[0]!.cells.A1).toMatch(/cut here/);
  });
});

describe("typing into the sheet on screen", () => {
  it("types into cells as the person would, keeping each cell's look, and growing the grid", () => {
    const sheet = marks();
    const done = changeCells(sheet, "tab-1", [
      { cell: "c4", typed: "17", was: "16" },
      { cell: "$E$1", typed: "Grade", was: null },
      { cell: "A1", typed: "Child", was: "Name" },
      { cell: "F2", typed: "15/11/2026", was: null },
      { cell: "D4", typed: "", was: "28" },
      { cell: "A150", typed: "Late joiner", was: null },
    ]);
    expect(done.ok).toBe(true);
    if (!done.ok) return;
    const tab = done.sheet.tabs[0]!;
    expect(tab.cells.C4).toEqual({ v: 17 });
    expect(tab.cells.E1).toEqual({ v: "Grade" });
    expect(tab.cells.A1).toEqual({ v: "Child", s: { b: true } });
    expect(tab.cells.F2).toEqual({ v: 46341, s: { nf: "date" } });
    expect(tab.cells.D4).toBeUndefined();
    expect(tab.rows).toBe(150);
    expect(done.cells).toEqual(["C4", "E1", "A1", "F2", "D4", "A150"]);
    expect(sheet.tabs[0]!.cells.C4).toEqual({ v: 16 });
    expect(shownCells(done.sheet, "tab-1", ["C4", "D3", "D4", "F2"])).toEqual([
      { cell: "C4", shows: "17" },
      { cell: "D3", shows: "39" },
      { cell: "D4", shows: "" },
      { cell: "F2", shows: "15/11/2026" },
    ]);
  });

  it("never writes over a cell that holds something other than what Rahat read, and names every one", () => {
    const sheet = marks();
    // What a formula cell shows counts as what Rahat read, as does what was typed.
    expect(changeCells(sheet, "tab-1", [{ cell: "D2", typed: "=B2+C2+1", was: "33" }]).ok).toBe(true);
    expect(changeCells(sheet, "tab-1", [{ cell: "D2", typed: "=B2+C2+1", was: "=B2+C2" }]).ok).toBe(true);
    expect(
      changeCells(sheet, "tab-1", [
        { cell: "B2", typed: "19", was: "17" },
        { cell: "B3", typed: "19", was: "20" },
        { cell: "A2", typed: "Aarav", was: null },
        { cell: "E9", typed: "x", was: "y" },
      ]),
    ).toEqual({ ok: false, why: "changed", cells: ["B2", "A2", "E9"] });
  });

  it("refuses a cell outside the limits, a cell named twice, and words longer than a cell holds", () => {
    const sheet = marks();
    expect(changeCells(sheet, "tab-1", [{ cell: "BA1", typed: "1", was: null }])).toEqual({ ok: false, why: "outside", cells: ["BA1"] });
    expect(changeCells(sheet, "tab-1", [{ cell: "A1001", typed: "1", was: null }])).toEqual({ ok: false, why: "outside", cells: ["A1001"] });
    expect(changeCells(sheet, "tab-1", [{ cell: "Total", typed: "1", was: null }])).toEqual({ ok: false, why: "outside", cells: ["Total"] });
    expect(
      changeCells(sheet, "tab-1", [
        { cell: "E1", typed: "1", was: null },
        { cell: "e1", typed: "2", was: null },
      ]),
    ).toEqual({ ok: false, why: "twice", cells: ["E1"] });
    expect(changeCells(sheet, "tab-1", [{ cell: "E1", typed: `=${"1+".repeat(1000)}1`, was: null }])).toEqual({ ok: false, why: "too_long", cells: ["E1"] });
    expect(changeCells(sheet, "gone", [{ cell: "E1", typed: "1", was: null }]).ok).toBe(false);
    expect(CHANGE_CELLS_MAX).toBe(500);
  });
});

describe("finding the tab and placing a chart", () => {
  it("finds a tab by its id or name, and asks which when the sheet has several", () => {
    const sheet = marks();
    expect(findTab(sheet, "grades")).toMatchObject({ ok: true, tab: { id: "tab-2" } });
    expect(findTab(sheet, "tab-1")).toMatchObject({ ok: true, tab: { name: "Marks" } });
    expect(findTab(sheet, null)).toEqual({ ok: false, why: "which", tabs: ["Marks", "Grades"] });
    expect(findTab(sheet, "Term 2")).toEqual({ ok: false, why: "none", tabs: ["Marks", "Grades"] });
    expect(findTab({ ...sheet, tabs: [sheet.tabs[0]!] }, null)).toMatchObject({ ok: true, tab: { id: "tab-1" } });
  });

  it("puts a chart beside its cells, below a chart already there, as long as there are numbers to draw", () => {
    const first = placeChart(marks(), "tab-1", "column", "a1:c4", "Unit tests", "c1");
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.chart).toEqual({ id: "c1", type: "column", range: "A1:C4", title: "Unit tests", row: 0, col: 4, dx: 0, dy: 0, w: 480, h: 300 });
    const second = placeChart(first.sheet, "tab-1", "pie", "A1:B4", null, "c2");
    expect(second.ok && second.chart).toMatchObject({ id: "c2", col: 3, row: 11 });
    expect(second.ok && checkSheet(second.sheet).ok).toBe(true);
    expect(placeChart(marks(), "tab-1", "bar", "A1:A4", null)).toEqual({ ok: false, why: "numbers" });
    expect(placeChart(marks(), "tab-1", "bar", "A1:C1000", null).ok).toBe(false);
    expect(placeChart(marks(), "tab-1", "bar", "A1-C4", null)).toEqual({ ok: false, why: "cells" });
    let full = marks();
    for (let i = 0; i < 10; i += 1) {
      const placed = placeChart(full, "tab-1", "line", "A1:C4", null, `c${i}`);
      if (placed.ok) full = placed.sheet;
    }
    expect(placeChart(full, "tab-1", "line", "A1:C4", null)).toEqual({ ok: false, why: "full" });
  });
});
