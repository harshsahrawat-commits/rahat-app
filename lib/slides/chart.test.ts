import { describe, expect, it } from "vitest";
import { CHART_COLOURS } from "@/lib/sheets/chart";
import { checkSheet, type Sheet } from "@/lib/sheets/model";
import { drawnChart, filledChart, sameChartSource, sheetChartChoices, slideChartOf } from "./chart";
import { checkDeck, type ChartBox } from "./model";
import { emptyDeck, addBox } from "./edit";

/** Unit Test 2's marks: names in A, two subjects, a percentage worked out by a formula, and one chart of each kind that matters. */
const SHEET: Sheet = {
  type: "sheet",
  version: 1,
  tabs: [
    {
      id: "t1",
      name: "Unit Test 2",
      rows: 100,
      cols: 26,
      cells: {
        A1: { v: "Name" },
        B1: { v: "Maths" },
        C1: { v: "Science" },
        D1: { v: "Share" },
        A2: { v: "Aarav" },
        B2: { v: 18 },
        C2: { v: 15 },
        D2: { f: "=B2/20", s: { nf: "percent" } },
        A3: { v: "Diya" },
        B3: { v: 20 },
        C3: { v: "absent" },
        D3: { f: "=B3/20", s: { nf: "percent" } },
      },
      charts: [
        { id: "c-marks", type: "column", range: "A1:C3", title: "Unit Test 2", row: 5, col: 0, dx: 0, dy: 0, w: 480, h: 300 },
        { id: "c-share", type: "pie", range: "A1:A3", row: 5, col: 6, dx: 0, dy: 0, w: 480, h: 300 },
        { id: "c-pct", type: "bar", range: "D1:D3", row: 20, col: 0, dx: 0, dy: 0, w: 480, h: 300 },
      ],
    },
  ],
};

describe("a sheet's chart copied onto a slide", () => {
  it("is a valid sheet to start from", () => {
    expect(checkSheet(SHEET).ok).toBe(true);
  });

  it("keeps the kind, title, categories and each series' numbers, a word in a number's cell left as a gap", () => {
    expect(slideChartOf(SHEET, "t1", "c-marks")).toEqual({
      type: "column",
      title: "Unit Test 2",
      categories: ["Aarav", "Diya"],
      series: [
        { name: "Maths", values: [18, 20] },
        { name: "Science", values: [15, null] },
      ],
    });
  });

  it("works out formulas and keeps how the sheet writes them, so 90% stays 90%", () => {
    expect(slideChartOf(SHEET, "t1", "c-pct")).toEqual({
      type: "bar",
      categories: ["2", "3"],
      series: [{ name: "Share", values: [0.9, 1], format: "percent" }],
    });
  });

  it("is nothing for a chart with no numbers, a chart or tab that isn't there", () => {
    expect(slideChartOf(SHEET, "t1", "c-share")).toBeNull();
    expect(slideChartOf(SHEET, "t1", "nope")).toBeNull();
    expect(slideChartOf(SHEET, "t9", "c-marks")).toBeNull();
  });

  it("lists every chart with something to draw, with its tab", () => {
    expect(sheetChartChoices(SHEET).map((c) => [c.tab, c.tabName, c.chart])).toEqual([
      ["t1", "Unit Test 2", "c-marks"],
      ["t1", "Unit Test 2", "c-pct"],
    ]);
  });

  it("cuts a long category or series name to what the deck keeps", () => {
    const long = "x".repeat(150);
    const sheet: Sheet = { ...SHEET, tabs: [{ ...SHEET.tabs[0]!, cells: { ...SHEET.tabs[0]!.cells, A2: { v: long }, B1: { v: long } } }] };
    const chart = slideChartOf(sheet, "t1", "c-marks")!;
    expect(chart.categories[0]).toHaveLength(100);
    expect(chart.series[0]!.name).toHaveLength(100);
  });

  it("goes into a chart place keeping its place, and the deck still passes its check", () => {
    let n = 0;
    const deck = emptyDeck(() => `s${(n += 1)}`);
    const place: ChartBox = { id: "b1", kind: "chart", x: 5, y: 22, w: 90, h: 67 };
    const chart = slideChartOf(SHEET, "t1", "c-pct")!;
    const from = { document: "00000000-0000-4000-8000-000000000001", tab: "t1", chart: "c-pct" };
    const filled = filledChart(place, from, chart);
    expect(filled).toEqual({ ...place, chart, from });
    expect(checkDeck(addBox(deck, deck.slides[0]!.id, filled)).ok).toBe(true);
    expect(checkDeck(addBox(deck, deck.slides[0]!.id, { ...filled, chart: { ...chart, series: [{ ...chart.series[0]!, format: "fancy" }] } } as never)).ok).toBe(false);
  });

  it("is drawn in the charts' own colours, with its formats, and says when there is nothing to draw", () => {
    const chart = slideChartOf(SHEET, "t1", "c-marks")!;
    expect(drawnChart(chart)).toEqual({
      categories: ["Aarav", "Diya"],
      series: [
        { name: "Maths", colour: CHART_COLOURS[0], values: [18, 20] },
        { name: "Science", colour: CHART_COLOURS[1], values: [15, null] },
      ],
      formats: [undefined, undefined],
    });
    expect(drawnChart({ type: "line", categories: ["a"], series: [{ name: "s", values: [null] }] }).problem).toBe("no_numbers");
  });

  it("knows a chart box still copied from the same sheet's chart, so a late update never lands on another", () => {
    const from = { document: "d1", tab: "t1", chart: "c1" };
    expect(sameChartSource({ ...from }, from)).toBe(true);
    expect(sameChartSource(undefined, from)).toBe(false);
    expect(sameChartSource({ ...from, chart: "c2" }, from)).toBe(false);
    expect(sameChartSource({ ...from, tab: "t2" }, from)).toBe(false);
    expect(sameChartSource({ ...from, document: "d2" }, from)).toBe(false);
  });
});
