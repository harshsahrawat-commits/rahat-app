/**
 * A chart on a slide (the slides plan, section 9 of docs/documents-plan.md,
 * pull request 3): a copy of what one of a Rahat sheet's charts shows, as
 * Google Slides copies a chart from Google Sheets. The deck keeps the numbers
 * it showed, so a colleague the deck is shared with sees the chart even when
 * the sheet is not shared with them, and "Update from the sheet" copies them
 * again (the owner's choice of 11 November 2026).
 *
 * The numbers are worked out exactly as the sheet's own chart and its Excel
 * download work them out (chartData in lib/sheets/chart.ts, with every row,
 * as the download reads them), each series keeping how its numbers are
 * written (85% stays 85%). Drawing goes through the sheet's own chart
 * (components/documents/sheet/SheetChart.tsx), so a chart looks the same on
 * the sheet and on the slide. Pure.
 */

import { parseAreaName } from "@/lib/sheets/address";
import { calculate, type SheetValues } from "@/lib/sheets/calc";
import { CHART_COLOURS, chartData, type ChartData } from "@/lib/sheets/chart";
import type { Sheet } from "@/lib/sheets/model";
import type { ChartBox, SlideChart } from "./model";

/** The longest a category or a series' name is kept, as the deck's check allows. */
const NAME_MAX = 100;

/** One chart of a sheet, as the slide editor offers it: where it is, and what it shows now. */
export type SheetChartChoice = {
  tab: string;
  tabName: string;
  chart: string;
  chartData: SlideChart;
};

/** What a sheet's chart shows now, ready to keep on a slide; null when it has nothing to draw. */
export function slideChartOf(sheet: Sheet, tabId: string, chartId: string, values: SheetValues = calculate(sheet)): SlideChart | null {
  const tab = sheet.tabs.find((t) => t.id === tabId);
  const chart = tab?.charts?.find((c) => c.id === chartId);
  const area = chart ? parseAreaName(chart.range) : null;
  if (!tab || !chart || !area) return null;
  const data = chartData(tab, values, area);
  if (data.problem === "no_numbers" || data.categories.length === 0 || data.series.length === 0) return null;
  return {
    type: chart.type,
    ...(chart.title ? { title: chart.title } : {}),
    categories: data.categories.map((c) => c.slice(0, NAME_MAX)),
    series: data.series.map((s, i) => ({
      name: s.name.slice(0, NAME_MAX),
      values: s.values,
      ...(data.formats[i] ? { format: data.formats[i] } : {}),
    })),
  };
}

/** Every chart of a sheet that has something to draw, tab by tab, as the slide editor lists them. */
export function sheetChartChoices(sheet: Sheet): SheetChartChoice[] {
  const values = calculate(sheet);
  return sheet.tabs.flatMap((tab) =>
    (tab.charts ?? []).flatMap((chart) => {
      const chartData = slideChartOf(sheet, tab.id, chart.id, values);
      return chartData ? [{ tab: tab.id, tabName: tab.name, chart: chart.id, chartData }] : [];
    }),
  );
}

/** A slide's chart as the sheet's drawing takes it: the charts' own colours, series by series. */
export function drawnChart(chart: SlideChart): ChartData {
  return {
    categories: chart.categories,
    series: chart.series.map((s, i) => ({ name: s.name, colour: CHART_COLOURS[i % CHART_COLOURS.length]!, values: s.values })),
    formats: chart.series.map((s) => s.format),
    ...(chart.series.some((s) => s.values.some((v) => v !== null)) ? {} : { problem: "no_numbers" as const }),
  };
}

/** A chart box filled from a sheet's chart: its numbers and where they came from, in the same place. */
export function filledChart(box: ChartBox, from: { document: string; tab: string; chart: string }, chart: SlideChart): ChartBox {
  return { id: box.id, kind: "chart", x: box.x, y: box.y, w: box.w, h: box.h, chart, from };
}

/** Whether a chart box is still copied from the same sheet's chart: Update from the sheet keeps its numbers only for that box. */
export function sameChartSource(a: ChartBox["from"], b: { document: string; tab: string; chart: string }): boolean {
  return !!a && a.document === b.document && a.tab === b.tab && a.chart === b.chart;
}
