// A slide's chart in the presentation's PDF (chart-print.ts): drawn by the
// sheet's own drawing's rules from the numbers the deck keeps, in the theme's
// colours, its room worked out from the box's size.

import { describe, expect, it } from "vitest";
import { chartHtml, legendLines, plotRoom } from "./chart-print";
import { themeLook } from "./look";
import type { SlideChart } from "./model";

const WHITE = themeLook("white");
const months = ["June", "July", "August"];
const column: SlideChart = { type: "column", title: "Attendance by month", categories: months, series: [{ name: "4-A", values: [0.91, 0.94, 0.89], format: "percent" }] };
const two: SlideChart = {
  type: "bar",
  categories: ["English", "Hindi"],
  series: [
    { name: "Class average", values: [19.5, 18] },
    { name: "Highest", values: [25, 24] },
  ],
};

describe("a slide's chart in the PDF", () => {
  it("draws a column chart with its title, its axis in the sheet's number format and each bar's value", () => {
    const html = chartHtml(column, 864, 362, WHITE);
    expect(html).toContain('<p class="chart-title">Attendance by month</p>');
    expect(html).toContain('<svg class="chart-svg" viewBox="0 0 840 ');
    for (const words of [">100%<", ">0%<", ">91%<", ">94%<", ">89%<", ">June<", ">August<"]) expect(html).toContain(words);
    expect((html.match(/<path d="M/g) ?? []).length).toBe(3);
    // One series needs no legend: the title names it.
    expect(html).not.toContain("chart-legend");
  });

  it("gives two series a legend in the charts' own colours, and draws bars across", () => {
    const html = chartHtml(two, 864, 362, WHITE);
    expect(html).toContain('<ul class="chart-legend"><li><span class="chart-swatch" style="background:#B33A5A"></span><span class="chart-slice">Class average</span></li>');
    expect(html).toContain('style="background:#968A8C"></span><span class="chart-slice">Highest</span>');
    expect(html).not.toContain("chart-title");
    expect((html.match(/fill="#B33A5A"/g) ?? []).length).toBe(2);
    expect(html).toContain('text-anchor="end" class="chart-muted">English</text>');
  });

  it("breaks a line where a number is missing, and names the last value", () => {
    const html = chartHtml({ type: "line", categories: months, series: [{ name: "Reading level", values: [2, null, 3] }] }, 864, 362, WHITE);
    const d = html.match(/<path d="([^"]+)" fill="none"/)![1]!;
    expect(d.match(/M/g)).toHaveLength(2);
    expect(d).not.toContain("L");
    expect((html.match(/<circle /g) ?? []).length).toBe(2);
    expect(html).toContain('<p class="chart-title">Reading level</p>');
  });

  it("draws a pie with each slice's share and lists the slices with their values", () => {
    const html = chartHtml({ type: "pie", title: "How children come", categories: ["Bus", "Walk", "Car"], series: [{ name: "Children", values: [18, 9, 9] }] }, 864, 362, WHITE);
    expect(html).toContain('<div class="chart-pie"><svg width="');
    expect(html).toContain(">50%</text>");
    expect(html).toContain('<span class="chart-slice">Bus</span><span class="chart-value">18 · 50%</span>');
    expect((html.match(/<path d="M/g) ?? []).length).toBe(3);
  });

  it("says when there is nothing to draw, as the sheet does", () => {
    const html = chartHtml({ type: "column", categories: ["A"], series: [{ name: "Marks", values: [null] }] }, 864, 362, WHITE);
    expect(html).toContain('<p class="chart-empty">These cells hold no numbers to draw.');
    expect(html).not.toContain("<svg");
  });

  it("takes the theme's colours, mixed as the slide mixes them, and writes names as words", () => {
    const night = themeLook("night");
    const html = chartHtml({ ...column, title: `<b>"Marks" & more</b>` }, 864, 362, night);
    expect(html).toContain(`color:${night.text};--chart-muted:color-mix(in srgb, ${night.text} 78%, ${night.background})`);
    expect(html).toContain(`--chart-paper:${night.background}`);
    expect(html).toContain("&lt;b&gt;&quot;Marks&quot; &amp; more&lt;/b&gt;");
  });

  it("works out the plot's room from the box: 12 points inside, the title's line and the legend's lines above it", () => {
    expect(plotRoom(column, 864, 362)).toEqual({ w: 840, h: 362 - 24 - 16 * 1.3 - 8 });
    expect(plotRoom(two, 864, 362)).toEqual({ w: 840, h: 362 - 24 - 14 * 1.5 - 8 });
    expect(legendLines(["Class average", "Highest"], 840)).toBe(1);
    expect(legendLines(["Class average", "Highest"], 120)).toBe(2);
    expect(plotRoom(column, 20, 20)).toEqual({ w: 0, h: 0 });
  });
});
