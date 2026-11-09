import { describe, expect, it } from "vitest";
import { parseAreaName } from "./address";
import { calculate } from "./calc";
import {
  addChart,
  anchorAt,
  axisSteps,
  blockAround,
  changeChart,
  chartData,
  CHART_COLOURS,
  MAX_CATEGORIES,
  newChart,
  pieSlices,
  removeChart,
  scrollToShow,
  shiftCharts,
  type Chart,
} from "./chart";
import type { Cell, Sheet, Tab } from "./model";

function tab(cells: Record<string, string | number | Cell>, extra: Partial<Tab> = {}): Tab {
  const c: Record<string, Cell> = {};
  for (const [k, v] of Object.entries(cells)) c[k] = typeof v === "object" ? v : typeof v === "string" && v.startsWith("=") ? { f: v } : { v };
  return { id: "t1", name: "Marks", rows: 100, cols: 26, cells: c, ...extra };
}
const sheetOf = (t: Tab): Sheet => ({ type: "sheet", version: 1, tabs: [t] });
const dataOf = (t: Tab, range: string) => chartData(t, calculate(sheetOf(t)), parseAreaName(range)!);

describe("what a chart shows", () => {
  it("names the categories by the first column and the series by the first row, and leaves empty rows at the end out", () => {
    const t = tab({ A1: "Name", B1: "Unit Test 2", A2: "Aarav", B2: 82, A3: "Diya", B3: 91, A4: "Ishaan", B4: "absent", A5: "Total", B5: "=B2+B3" });
    const d = dataOf(t, "A1:B40");
    expect(d.categories).toEqual(["Aarav", "Diya", "Ishaan", "Total"]);
    // A word among the numbers leaves a gap; a formula draws its result.
    expect(d.series).toEqual([{ name: "Unit Test 2", colour: CHART_COLOURS[0], values: [82, 91, null, 173] }]);
    expect(d.problem).toBeUndefined();
  });

  it("leaves out the rows the filter hides on this screen", () => {
    const t = tab({ A1: "Name", B1: "Marks", A2: "Aarav", B2: 82, A3: "Diya", B3: 91, A4: "Ishaan", B4: 77 });
    const d = chartData(t, calculate(sheetOf(t)), parseAreaName("A1:B4")!, new Set([2]));
    expect(d.categories).toEqual(["Aarav", "Ishaan"]);
    expect(d.series[0]!.values).toEqual([82, 77]);
  });

  it("keeps a first column of marks as a series when one mark is a word", () => {
    const t = tab({ A1: "UT1", B1: "UT2", A2: 18, B2: 20, A3: "absent", B3: 15, A4: 19, B4: 17 });
    const d = dataOf(t, "A1:B4");
    expect(d.categories).toEqual(["2", "3", "4"]);
    expect(d.series.map((s) => [s.name, s.values])).toEqual([
      ["UT1", [18, null, 19]],
      ["UT2", [20, 15, 17]],
    ]);
  });

  it("keeps a first row of marks as data when one mark in it is a word", () => {
    const t = tab({ A1: 18, B1: "absent", A2: 19, B2: 17, A3: 20, B3: 15 });
    const d = dataOf(t, "A1:B3");
    expect(d.categories).toEqual(["1", "2", "3"]);
    expect(d.series.map((s) => [s.name, s.values])).toEqual([
      ["Column A", [18, 19, 20]],
      ["Column B", [null, 17, 15]],
    ]);
  });

  it("gives each column of numbers its own colour, in the palette's order", () => {
    const t = tab({ A1: "Name", B1: "UT1", C1: "UT2", A2: "Aarav", B2: 18, C2: 15, A3: "Diya", B3: 20, C3: 19 });
    const d = dataOf(t, "A1:C3");
    expect(d.series.map((s) => [s.name, s.colour])).toEqual([
      ["UT1", "#B33A5A"],
      ["UT2", "#968A8C"],
    ]);
  });

  it("numbers the categories by row, and names a series by its column, when the cells have no words", () => {
    const d = dataOf(tab({ B4: 5, B5: 7, B6: 3 }), "B4:B6");
    expect(d.categories).toEqual(["4", "5", "6"]);
    expect(d.series[0]!.name).toBe("Column B");
  });

  it("takes dates for categories, written as the cells show them, and keeps each column's format", () => {
    const t = tab({ A1: "Day", B1: "Present", A2: { v: 46341, s: { nf: "date" } }, B2: { v: 0.95, s: { nf: "percent" } }, A3: { v: 46342, s: { nf: "date" } }, B3: 0.9 });
    const d = dataOf(t, "A1:B3");
    expect(d.categories).toEqual(["15/11/2026", "16/11/2026"]);
    expect(d.formats).toEqual(["percent"]);
  });

  it("says when there is nothing to draw, or what was left out", () => {
    expect(dataOf(tab({ A1: "Name", A2: "Aarav" }), "A1:A2").problem).toBe("no_numbers");
    const wide: Record<string, number | string> = { A1: "Name", A2: "Aarav" };
    for (let c = 1; c <= 10; c += 1) wide[`${String.fromCharCode(65 + c)}2`] = c;
    const d = dataOf(tab(wide), "A1:K2");
    expect(d.series).toHaveLength(8);
    expect(d.problem).toBe("too_many_series");
    const tall: Record<string, number> = {};
    for (let r = 1; r <= 70; r += 1) tall[`A${r}`] = r;
    const t = dataOf(tab(tall), "A1:A70");
    expect(t.categories).toHaveLength(MAX_CATEGORIES);
    expect(t.problem).toBe("too_many_rows");
  });
});

describe("a pie's slices", () => {
  it("draws the values above 0 and folds the smallest into Other past eight", () => {
    const cells: Record<string, string | number> = {};
    const marks = [9, 1, 8, 2, 7, 3, 6, 4, 5, 0, -1];
    marks.forEach((m, i) => {
      cells[`A${i + 1}`] = `Child ${i + 1}`;
      cells[`B${i + 1}`] = m;
    });
    const slices = pieSlices(dataOf(tab(cells), "A1:B11"), "Other");
    expect(slices.map((s) => [s.name, s.value])).toEqual([
      ["Child 1", 9],
      ["Child 3", 8],
      ["Child 5", 7],
      ["Child 6", 3],
      ["Child 7", 6],
      ["Child 8", 4],
      ["Child 9", 5],
      ["Other", 3],
    ]);
    expect(slices.map((s) => s.colour)).toEqual([...CHART_COLOURS]);
  });
});

describe("a value axis's steps", () => {
  it("takes round steps that include 0", () => {
    expect(axisSteps(0, 87)).toEqual({ min: 0, max: 100, step: 20, ticks: [0, 20, 40, 60, 80, 100] });
    expect(axisSteps(-15, 40).ticks).toEqual([-20, 0, 20, 40]);
    expect(axisSteps(0, 0).ticks).toEqual([0, 0.2, 0.4, 0.6, 0.8, 1]);
    expect(axisSteps(0.2, 0.95).ticks).toEqual([0, 0.2, 0.4, 0.6, 0.8, 1]);
  });
});

describe("the cells Add chart takes", () => {
  it("takes the block of filled cells around the one selected, as Ctrl+A does", () => {
    const t = tab({ A1: "Name", B1: "Marks", A2: "Aarav", B2: 82, C3: 1, E9: 5, B10: { s: { b: true } } });
    expect(blockAround(t, { row: 1, col: 0 })).toEqual({ top: 0, left: 0, bottom: 2, right: 2 });
    // A cell with only a look is empty, so nothing grows into it.
    expect(blockAround(t, { row: 8, col: 4 })).toEqual({ top: 8, left: 4, bottom: 8, right: 4 });
  });

  it("puts a new column chart a column to the right of its cells, level with their top", () => {
    const t = tab({}, { cols: 10 });
    expect(newChart(t, { top: 0, left: 0, bottom: 6, right: 2 }, "c1")).toEqual({ id: "c1", type: "column", range: "A1:C7", row: 0, col: 4, dx: 0, dy: 0, w: 480, h: 300 });
    expect(newChart(t, { top: 3, left: 7, bottom: 6, right: 9 }, "c2").col).toBe(9);
  });
});

describe("adding, changing and taking away a chart", () => {
  const chart: Chart = { id: "c1", type: "column", range: "A1:C7", row: 0, col: 4, dx: 0, dy: 0, w: 480, h: 300 };

  it("keeps the sheet given as it was, and drops the list with its last chart", () => {
    const before = sheetOf(tab({}));
    const added = addChart(before, "t1", chart);
    expect(before.tabs[0]!.charts).toBeUndefined();
    expect(added.tabs[0]!.charts).toEqual([chart]);
    const titled = changeChart(added, "t1", "c1", { type: "pie", title: "Unit Test 2" });
    expect(titled.tabs[0]!.charts).toEqual([{ ...chart, type: "pie", title: "Unit Test 2" }]);
    // An empty title takes the title away.
    expect(changeChart(titled, "t1", "c1", { title: " " }).tabs[0]!.charts).toEqual([{ ...chart, type: "pie" }]);
    expect("charts" in removeChart(added, "t1", "c1").tabs[0]!).toBe(false);
  });

  it("moves charts with rows and columns, dropping one whose cells all go", () => {
    expect(shiftCharts([chart], "rows", 0, -7, 93)).toEqual([]);
    expect(shiftCharts([chart], "rows", 7, 3, 103)).toEqual([chart]);
    expect(shiftCharts(undefined, "rows", 0, 1, 101)).toBeUndefined();
  });
});

describe("where a dragged chart lands", () => {
  // Columns 100 wide; rows 32 tall, row 3 (counted from 0 here, row 2) hidden by the filter.
  const lefts = [0, 100, 200, 300];
  const shown = [0, 1, 3, 4];

  it("lands on the cell under its corner, and how far into it", () => {
    expect(anchorAt(150, 40, lefts, shown, 32)).toEqual({ row: 1, col: 1, dx: 50, dy: 8 });
    // The row after a hidden one: the filter's hidden row is never landed on.
    expect(anchorAt(150, 70, lefts, shown, 32)).toEqual({ row: 3, col: 1, dx: 50, dy: 6 });
  });

  it("stays on the grid past its edges", () => {
    expect(anchorAt(-20, -5, lefts, shown, 32)).toEqual({ row: 0, col: 0, dx: 0, dy: 0 });
    expect(anchorAt(1000, 1000, lefts, shown, 32)).toEqual({ row: 4, col: 2, dx: 600, dy: 600 });
  });
});

describe("bringing a new chart into sight (#695)", () => {
  // A grid 690 px wide beside the Comments panel, with 46 px of row numbers and 32 px of headings over it.
  const view = { left: 0, top: 0, width: 690, height: 600 };
  const cover = { left: 46, top: 32 };

  it("leaves the grid where it is when the whole chart is already in sight", () => {
    expect(scrollToShow(view, { x: 100, y: 64, w: 480, h: 300 }, cover)).toEqual({ left: 0, top: 0 });
  });

  it("scrolls right only as far as the chart's right edge needs, keeping the cells beside it in view", () => {
    // Column E starts at 446 px: the chart reaches 926 px, past the 690 px in sight.
    expect(scrollToShow(view, { x: 446, y: 32, w: 480, h: 300 }, cover)).toEqual({ left: 926 + 16 - 690, top: 0 });
  });

  it("puts a chart wider than the room at the left edge of what is in sight", () => {
    expect(scrollToShow({ ...view, width: 400 }, { x: 446, y: 32, w: 480, h: 300 }, cover)).toEqual({ left: 446 - 16 - 46, top: 0 });
  });

  it("scrolls back left or up to a chart that lies behind what is in sight", () => {
    expect(scrollToShow({ ...view, left: 900, top: 800 }, { x: 446, y: 200, w: 300, h: 200 }, cover)).toEqual({ left: 446 - 16 - 46, top: 200 - 16 - 32 });
  });

  it("scrolls down only as far as the chart's bottom edge needs", () => {
    expect(scrollToShow(view, { x: 100, y: 500, w: 300, h: 300 }, cover)).toEqual({ left: 0, top: 800 + 16 - 600 });
  });
});
