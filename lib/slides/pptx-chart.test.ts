// A slide's chart as PowerPoint's own (pptx-chart.ts): the sheet it is laid
// out as reads back as the very numbers the deck keeps, whatever the names,
// so the chart in the PowerPoint file is the chart on the slide; and the
// theme's colours are mixed as the slide mixes them.

import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { themeLook } from "./look";
import type { SlideChart } from "./model";
import { chartParts, chartSheet, chartSheetData, mixColour, slideChartLook } from "./pptx-chart";

const CHARTS: Record<string, SlideChart> = {
  "a column chart in percent": { type: "column", title: "Attendance", categories: ["June", "July"], series: [{ name: "4-A", values: [0.91, 0.94], format: "percent" }] },
  "two series with a gap": {
    type: "bar",
    categories: ["English", "Hindi", "Maths"],
    series: [
      { name: "Class average", values: [19.5, null, 20.5] },
      { name: "Highest", values: [25, 24, 25] },
    ],
  },
  "names that look like numbers or formulas": { type: "line", categories: ["2024", "2025", "=1+1"], series: [{ name: "100", values: [3, 4, 5] }] },
  "a blank category and a blank series name": { type: "column", categories: ["Term 1", "", "Term 3"], series: [{ name: "", values: [1, 2, 3] }] },
  "one category": { type: "pie", title: "Fees", categories: ["Paid"], series: [{ name: "Families", values: [34], format: "whole" }] },
  "eight series": {
    type: "column",
    categories: ["A"],
    series: Array.from({ length: 8 }, (_, i) => ({ name: `Series ${i + 1}`, values: [i + 1] })),
  },
};

describe("a slide's chart as a sheet", () => {
  for (const [name, chart] of Object.entries(CHARTS)) {
    it(`reads back as the deck's own numbers: ${name}`, () => {
      const data = chartSheetData(chart);
      // A blank name is kept as a space, so the sheet still reads it as a name.
      expect(data.categories).toEqual(chart.categories.map((c) => (c === "" ? " " : c)));
      expect(data.series.map((s) => s.name)).toEqual(chart.series.map((s) => (s.name === "" ? " " : s.name)));
      expect(data.series.map((s) => s.values)).toEqual(chart.series.map((s) => s.values));
      expect(data.formats).toEqual(chart.series.map((s) => s.format));
      expect(data.problem).toBeUndefined();
    });
  }

  it("lays the numbers out as PowerPoint's own chart sheet: the corner empty, categories down A, series across", () => {
    const { tab, range } = chartSheet(CHARTS["two series with a gap"]!);
    expect(range).toBe("A1:C4");
    expect(tab.cells.A1).toBeUndefined();
    expect(tab.cells.B1).toEqual({ v: "Class average" });
    expect(tab.cells.A3).toEqual({ v: "Hindi" });
    expect(tab.cells.B3).toBeUndefined();
    expect(tab.cells.C4).toEqual({ v: 25 });
  });

  it("writes the chart part and its workbook", async () => {
    const { xml, workbook } = await chartParts(CHARTS["one category"]!, themeLook("paper"));
    expect(xml).toContain("<c:pieChart>");
    expect(xml).toContain("<c:f>Sheet1!$B$2</c:f>");
    // A pie's slices are parted in the slide's background.
    expect(xml).toContain('<a:ln w="12700"><a:solidFill><a:srgbClr val="FBF7EF"/></a:solidFill></a:ln>');
    expect(xml.endsWith('<c:externalData r:id="rId1"><c:autoUpdate val="0"/></c:externalData></c:chartSpace>')).toBe(true);
    const book = unzipSync(workbook);
    expect(strFromU8(book["xl/worksheets/sheet1.xml"]!)).toContain("<v>34</v>");
    // The workbook carries no chart of its own: the slide's chart is the one.
    expect(Object.keys(book).some((n) => n.startsWith("xl/charts/"))).toBe(false);
  });
});

describe("a chart's scale on a slide", () => {
  it("writes the slide's own scale, so every app draws 0 to 100 in 25s as the slide does", async () => {
    const marks: SlideChart = { type: "column", title: "Marks in the unit test", categories: ["Aarav", "Diya", "Kabir", "Meera"], series: [{ name: "Marks", values: [78, 85, 99, 91] }] };
    const { xml } = await chartParts(marks, themeLook("paper"));
    expect(xml).toContain('<c:scaling><c:orientation val="minMax"/><c:max val="100"/><c:min val="0"/></c:scaling>');
    expect(xml).toContain('<c:crossBetween val="between"/><c:majorUnit val="25"/></c:valAx>');
  });

  it("goes below 0 with the numbers, and gives a pie no axis", async () => {
    const { xml } = await chartParts({ type: "line", categories: ["June", "July"], series: [{ name: "Change", values: [-12, 30] }] }, themeLook("paper"));
    expect(xml).toContain('<c:max val="40"/><c:min val="-20"/>');
    expect(xml).toContain('<c:majorUnit val="20"/>');
    const pie = await chartParts(CHARTS["one category"]!, themeLook("paper"));
    expect(pie.xml).not.toContain("<c:max ");
    expect(pie.xml).not.toContain("<c:majorUnit");
  });
});

describe("a chart's colours on a slide", () => {
  it("mixes the theme's text into its background as CSS's color-mix does", () => {
    expect(mixColour("#000000", "#FFFFFF", 0.5)).toBe("808080");
    expect(mixColour("#1F2937", "#FFFFFF", 0.18)).toBe("D7D8DB");
    expect(slideChartLook(themeLook("night"))).toEqual({ ink: "D1D5DB", rule: mixColour("#D1D5DB", "#111827", 0.18), paper: null, ring: "111827", textSize: 14, titleSize: 16, scale: true });
  });
});
