/**
 * A chart on a slide, for the presentation's PowerPoint file (the slides plan,
 * pull request 5): PowerPoint's own chart, as PowerPoint makes one, so a
 * teacher can click it there and change its numbers with Edit Data.
 *
 * PowerPoint keeps a chart's numbers in a small workbook inside the file and
 * draws the chart from the chart part, which names that workbook's cells and
 * carries what they show beside. Both are made here from the numbers the deck
 * keeps (lib/slides/chart.ts) by laying them out as a sheet, categories down
 * column A under an empty corner, each series' name over its column with its
 * numbers written as the sheet wrote them, and handing that sheet to the
 * Excel download's own writers: the workbook by sheetExcel, the chart part by
 * chartXml, which reads the cells as the screen does (chartLayout), so the
 * chart in the file is the chart on the slide. The chart part takes the
 * slide's theme (its words in the theme's text colour, its lines that colour
 * mixed into the background, as SlideView.tsx mixes them) and no paper of
 * its own, so it sits on the slide's background, with the slide's 14 point
 * words and a 16 point title, and the slide's own value axis written in, so
 * Google Slides and PowerPoint draw the scale the slide draws. Server only, as
 * sheetExcel loads exceljs.
 */

import { columnName, parseAreaName } from "@/lib/sheets/address";
import { calculate } from "@/lib/sheets/calc";
import { chartData, type ChartData } from "@/lib/sheets/chart";
import { chartXml, sheetExcel, type ChartLook } from "@/lib/sheets/excel";
import type { Sheet, Tab } from "@/lib/sheets/model";
import type { ThemeLook } from "./look";
import type { SlideChart } from "./model";

/** The workbook's one tab, as PowerPoint names its chart's sheet. */
export const CHART_TAB = "Sheet1";

/** A slide's chart laid out as a sheet's cells: the corner empty, categories down A, each series down its own column under its name. */
export function chartSheet(chart: SlideChart): { sheet: Sheet; tab: Tab; range: string } {
  const cells: Tab["cells"] = {};
  // A blank name or category is kept as a space, so the sheet still reads the row and the column as names.
  const words = (s: string) => (s === "" ? " " : s);
  chart.categories.forEach((c, i) => {
    cells[`A${i + 2}`] = { v: words(c) };
  });
  chart.series.forEach((s, j) => {
    const col = columnName(j + 1);
    cells[`${col}1`] = { v: words(s.name) };
    s.values.forEach((v, i) => {
      if (v !== null) cells[`${col}${i + 2}`] = { v, ...(s.format ? { s: { nf: s.format } } : {}) };
    });
  });
  const rows = chart.categories.length + 1;
  const cols = chart.series.length + 1;
  const tab: Tab = { id: "chart", name: CHART_TAB, rows, cols, cells };
  return { sheet: { type: "sheet", version: 1, tabs: [tab] }, tab, range: `A1:${columnName(cols - 1)}${rows}` };
}

/** What the sheet laid out for a chart draws, as the Excel download reads it; the same numbers the deck keeps. */
export function chartSheetData(chart: SlideChart): ChartData {
  const { sheet, tab, range } = chartSheet(chart);
  return chartData(tab, calculate(sheet), parseAreaName(range)!);
}

/** A colour of the theme mixed into another, as CSS's color-mix in srgb mixes them: `share` of `a`. */
export function mixColour(a: string, b: string, share: number): string {
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const [x, y] = [rgb(a), rgb(b)];
  return x
    .map((v, i) => Math.round(v * share + y[i]! * (1 - share)))
    .map((v) => v.toString(16).padStart(2, "0").toUpperCase())
    .join("");
}

/** A chart's look on a slide in this theme. */
export function slideChartLook(look: ThemeLook): ChartLook {
  return {
    ink: look.text.slice(1).toUpperCase(),
    rule: mixColour(look.text, look.background, 0.18),
    paper: null,
    ring: look.background.slice(1).toUpperCase(),
    textSize: 14,
    titleSize: 16,
    scale: true,
  };
}

/** The chart part, tied to its workbook by the relationship rId1, and the workbook itself. */
export async function chartParts(chart: SlideChart, look: ThemeLook): Promise<{ xml: string; workbook: Uint8Array }> {
  const { sheet, tab, range } = chartSheet(chart);
  const xml = chartXml({ type: chart.type, range, ...(chart.title ? { title: chart.title } : {}) }, tab, CHART_TAB, calculate(sheet), slideChartLook(look));
  // A chart's own workbook comes after its look (ECMA-376, CT_ChartSpace); PowerPoint opens it for Edit Data.
  const tied = xml.replace("</c:chartSpace>", `<c:externalData r:id="rId1"><c:autoUpdate val="0"/></c:externalData></c:chartSpace>`);
  return { xml: tied, workbook: await sheetExcel(sheet) };
}
