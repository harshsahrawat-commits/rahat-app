/**
 * Charts on a Rahat sheet (the sheet plan, section 8 of
 * docs/documents-plan.md, pull request 4): a column, bar, line or pie chart
 * drawn by Rahat from a block of cells, sitting on the grid beside them as in
 * Excel and Google Sheets, and drawn again whenever the cells change. The
 * owner chose this on 9 November 2026, with a palette of the charts' own.
 *
 * A chart keeps only what it draws from and where it sits: its kind, the
 * cells ("A1:C7", on its own tab), a title, and its top-left corner as a cell
 * and how far into it, with its width and height in pixels, as Excel anchors
 * a chart to a cell. What it shows is worked out from the cells each time
 * (chartData), never saved, so it can't go out of date, and the Excel
 * download (pull request 5) writes the same anchor.
 *
 * The cells are read as Google Sheets reads them: a first column mostly of
 * words (or dates) names the categories; a first row of words names the series,
 * one a column; numbers are drawn and anything else leaves a gap. Empty rows
 * at the end are left out, so a whole column can be charted.
 *
 * The palette starts with Rahat's wine and the grey and has eight colours in
 * all, used only inside charts. Its order was checked with the data-viz
 * palette validator (OKLab, Machado 2009 simulation): side by side, every two
 * colours stay apart for protan and deutan readers (worst difference 10.9,
 * target 8) and for everyone else (worst 18.2, floor 15), the last beside the
 * first too, as a pie puts them. Yellow, pink and aqua sit below 3:1 on
 * white, so every bar and slice also carries its value in ink, as the owner
 * asked. A ninth series is never given a colour of its own: a chart shows up
 * to eight, and a pie folds its smallest slices into "Other".
 *
 * Also here: where a new chart goes, the block of filled cells around a cell
 * (the cells Add chart takes from one cell selected, as Excel's Ctrl+A does),
 * where a chart dragged across the grid lands, how charts follow rows and
 * columns added and deleted, and a chart's axis steps. Pure.
 */

import { cellName, columnName, parseAreaName, type CellArea, type CellPlace } from "./address";
import type { SheetValues } from "./calc";
import { formatValue, type NumberFormat } from "./format";
// Types only from ./model, which takes this file's limits for its checks: nothing here may import it for its values.
import type { Sheet, Tab } from "./model";
import type { Value } from "./values";

export const CHART_TYPES = ["column", "bar", "line", "pie"] as const;
export type ChartType = (typeof CHART_TYPES)[number];

/** The charts' own colours, in the order series and slices take them: wine, grey, blue, yellow, green, pink, violet, aqua. */
export const CHART_COLOURS = ["#B33A5A", "#968A8C", "#2A78D6", "#EDA100", "#008300", "#E87BA4", "#6250D6", "#1BAF7A"] as const;

export const MAX_CHARTS = 10;
export const MAX_SERIES = CHART_COLOURS.length;
/** Categories a column, bar or line chart draws; past this the rest are left out. */
export const MAX_CATEGORIES = 60;
export const MAX_CHART_TITLE = 100;
export const CHART_MIN_W = 240;
export const CHART_MIN_H = 180;
export const CHART_MAX_W = 1200;
export const CHART_MAX_H = 900;
/** How far into its corner cell a chart may start, in pixels (a column is at most 600 wide). */
export const CHART_MAX_OFFSET = 600;
export const NEW_CHART_W = 480;
export const NEW_CHART_H = 300;

/** A chart as it is saved, on its tab (checked by ./model.ts). */
export type Chart = {
  id: string;
  type: ChartType;
  /** The cells it draws, on its own tab: "A1:C7". */
  range: string;
  title?: string;
  /** Its top-left corner: a cell, and how far into it, in pixels. */
  row: number;
  col: number;
  dx: number;
  dy: number;
  w: number;
  h: number;
};

export type ChartSeries = { name: string; colour: string; values: (number | null)[] };

/** What a chart shows, worked out from its cells. */
export type ChartData = {
  categories: string[];
  series: ChartSeries[];
  /** How a value is written on the chart: as its column's first number is formatted. */
  formats: (NumberFormat | undefined)[];
  /** Why there is nothing to draw, or what was left out. */
  problem?: "no_numbers" | "too_many_series" | "too_many_rows";
};

const isNumber = (v: Value | undefined): v is number => typeof v === "number";

/** A new chart's id: short, random, and only letters, digits and dashes. */
export function newChartId(): string {
  return globalThis.crypto.randomUUID().slice(0, 8);
}

/**
 * Which cells of an area a chart reads, as Google Sheets reads them: whether
 * the first row names the series and the first column the categories, the
 * columns drawn as series (up to MAX_SERIES), and the rows drawn, in order,
 * without the empty ones at the end and up to MAX_CATEGORIES. Rows the filter
 * hides on this screen (`hidden`) are left out, as Excel leaves out the rows
 * its filter hides. The screen's chart (chartData) and the Excel download's
 * (./excel.ts) both read their cells from here, so they always agree.
 */
export type ChartLayout = {
  header: boolean;
  labels: boolean;
  /** The first row below the headings. */
  dataTop: number;
  /** The first and last columns drawn as series. */
  from: number;
  lastCol: number;
  rows: number[];
  problem?: "too_many_series" | "too_many_rows";
};

export function chartLayout(tab: Tab, values: SheetValues, area: CellArea, hidden?: ReadonlySet<number>): ChartLayout {
  const shown = values.get(tab.id);
  const valueAt = (r: number, c: number): Value | undefined => (tab.cells[cellName({ row: r, col: c })] ? (shown?.get(cellName({ row: r, col: c })) ?? null) : undefined);
  const textAt = (r: number, c: number): string => {
    const cell = tab.cells[cellName({ row: r, col: c })];
    return cell ? formatValue(valueAt(r, c) ?? null, cell.s?.nf) : "";
  };
  const isWords = (v: Value | undefined) => v !== undefined && v !== null && v !== "" && !isNumber(v);
  const width = area.right - area.left + 1;
  const height = area.bottom - area.top + 1;

  // A first row of words, over the columns of numbers, names the series.
  const firstSeriesCol = (labels: boolean) => (labels ? area.left + 1 : area.left);
  const headerOver = (from: number) => {
    let any = false;
    for (let c = from; c <= area.right; c += 1) {
      const v = valueAt(area.top, c);
      if (v === undefined || v === null || v === "") continue;
      if (!isWords(v)) return false;
      any = true;
    }
    return any;
  };
  // A first column mostly of words or dates, below any heading, names the categories. A column
  // mostly of numbers stays a series, so a mark written "absent" leaves a gap rather than turning
  // the whole column of marks into names.
  const labelsIn = (fromRow: number) => {
    if (width < 2) return false;
    let names = 0;
    let numbers = 0;
    for (let r = fromRow; r <= area.bottom; r += 1) {
      const v = valueAt(r, area.left);
      if (isWords(v) || (isNumber(v) && tab.cells[cellName({ row: r, col: area.left })]?.s?.nf === "date")) names += 1;
      else if (isNumber(v)) numbers += 1;
    }
    return names > 0 && names >= numbers;
  };
  // The first column is judged below the first row, which may be headings. The first row is then
  // headings only when it holds no number over any column of numbers, the first column included
  // when it is a series, so a first child's marks with one "absent" stay a row of data. With no
  // headings, the first row counts towards the first column's judgement too.
  const labelsBelow = labelsIn(height >= 2 ? area.top + 1 : area.top);
  const header = height >= 2 && headerOver(firstSeriesCol(labelsBelow));
  const labels = header ? labelsBelow : labelsIn(area.top);
  const dataTop = header ? area.top + 1 : area.top;
  const from = firstSeriesCol(labels);

  let problem: ChartLayout["problem"];
  const lastCol = Math.min(area.right, from + MAX_SERIES - 1);
  if (area.right > lastCol) problem = "too_many_series";

  // The rows that hold something, up to the last one that does.
  const rows: number[] = [];
  let lastFilled = -1;
  for (let r = dataTop; r <= area.bottom; r += 1) {
    if (hidden?.has(r)) continue;
    rows.push(r);
    const label = labels ? textAt(r, area.left) : "";
    let hasNumber = false;
    for (let c = from; c <= lastCol; c += 1) if (isNumber(valueAt(r, c))) hasNumber = true;
    if (label !== "" || hasNumber) lastFilled = rows.length - 1;
  }
  let kept = rows.slice(0, lastFilled + 1);
  if (kept.length > MAX_CATEGORIES) {
    kept = kept.slice(0, MAX_CATEGORIES);
    problem ??= "too_many_rows";
  }
  return { header, labels, dataTop, from, lastCol, rows: kept, ...(problem ? { problem } : {}) };
}

/**
 * What a chart of an area shows: categories from a first column of words or
 * dates, series from the columns after it, named by a first row of words,
 * from the cells chartLayout picks; `problem` says what was left out, or that
 * there is nothing to draw.
 */
export function chartData(tab: Tab, values: SheetValues, area: CellArea, hidden?: ReadonlySet<number>): ChartData {
  const shown = values.get(tab.id);
  const valueAt = (r: number, c: number): Value | undefined => (tab.cells[cellName({ row: r, col: c })] ? (shown?.get(cellName({ row: r, col: c })) ?? null) : undefined);
  const textAt = (r: number, c: number): string => {
    const cell = tab.cells[cellName({ row: r, col: c })];
    return cell ? formatValue(valueAt(r, c) ?? null, cell.s?.nf) : "";
  };
  const { header, labels, from, lastCol, rows: kept, problem: left } = chartLayout(tab, values, area, hidden);
  let problem: ChartData["problem"] = left;

  const series: ChartSeries[] = [];
  const formats: (NumberFormat | undefined)[] = [];
  for (let c = from; c <= lastCol; c += 1) {
    const i = c - from;
    const name = header ? textAt(area.top, c) : "";
    series.push({
      name: name || `Column ${columnName(c)}`,
      colour: CHART_COLOURS[i]!,
      values: kept.map((r) => {
        const v = valueAt(r, c);
        return isNumber(v) ? v : null;
      }),
    });
    const firstNumber = kept.find((r) => isNumber(valueAt(r, c)));
    formats.push(firstNumber === undefined ? undefined : tab.cells[cellName({ row: firstNumber, col: c })]?.s?.nf);
  }
  const categories = kept.map((r) => (labels ? textAt(r, area.left) : String(r + 1)));
  if (!series.some((s) => s.values.some((v) => v !== null))) problem = "no_numbers";
  return { categories, series, formats, problem };
}

/** A pie's slices: the first series' values above 0, in order, its smallest folded into "Other" past eight. */
export function pieSlices(data: ChartData, otherName: string): { name: string; value: number; colour: string }[] {
  const first = data.series[0];
  if (!first) return [];
  const slices = data.categories
    .map((name, i) => ({ name, value: first.values[i] ?? 0 }))
    .filter((s) => s.value > 0);
  let kept = slices;
  if (slices.length > CHART_COLOURS.length) {
    const biggest = new Set([...slices].sort((a, b) => b.value - a.value).slice(0, CHART_COLOURS.length - 1));
    const rest = slices.filter((s) => !biggest.has(s));
    kept = [...slices.filter((s) => biggest.has(s)), { name: otherName, value: rest.reduce((t, s) => t + s.value, 0) }];
  }
  return kept.map((s, i) => ({ ...s, colour: CHART_COLOURS[i]! }));
}

/** Round steps for a value axis from `low` to `high` (0 included), about `count` of them. */
export function axisSteps(low: number, high: number, count = 5): { min: number; max: number; step: number; ticks: number[] } {
  let lo = Math.min(0, low);
  let hi = Math.max(0, high);
  if (lo === hi) hi = lo + 1;
  const raw = (hi - lo) / Math.max(1, count);
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= raw) ?? 10 * power;
  lo = Math.floor(lo / step) * step;
  hi = Math.ceil(hi / step) * step;
  const ticks: number[] = [];
  for (let t = lo; t <= hi + step / 2; t += step) ticks.push(Number(t.toPrecision(12)));
  return { min: lo, max: hi, step, ticks };
}

/**
 * The block of filled cells around a cell, as Excel's Ctrl+A takes it: grown
 * while a filled cell touches its edge, corners included. A cell with nothing
 * near it is a block of one.
 */
export function blockAround(tab: Tab, place: CellPlace): CellArea {
  // A cell with only a look is empty, as for Ctrl+arrow (./navigate.ts).
  const has = (r: number, c: number) => {
    const cell = tab.cells[cellName({ row: r, col: c })];
    return cell !== undefined && (cell.v !== undefined || cell.f !== undefined);
  };
  const area: CellArea = { top: place.row, left: place.col, bottom: place.row, right: place.col };
  for (let grew = true; grew; ) {
    grew = false;
    const t = area.top - 1;
    const b = area.bottom + 1;
    const l = area.left - 1;
    const r = area.right + 1;
    const rowHas = (row: number) => row >= 0 && row < tab.rows && Array.from({ length: r - l + 1 }, (_, i) => l + i).some((c) => c >= 0 && c < tab.cols && has(row, c));
    const colHas = (col: number) => col >= 0 && col < tab.cols && Array.from({ length: b - t + 1 }, (_, i) => t + i).some((row) => row >= 0 && row < tab.rows && has(row, col));
    if (rowHas(t)) {
      area.top = t;
      grew = true;
    }
    if (rowHas(b)) {
      area.bottom = b;
      grew = true;
    }
    if (colHas(l)) {
      area.left = l;
      grew = true;
    }
    if (colHas(r)) {
      area.right = r;
      grew = true;
    }
  }
  return area;
}

/** A new chart of an area: a column chart sitting a column to the right of its cells, level with their top. */
export function newChart(tab: Tab, area: CellArea, id: string = newChartId()): Chart {
  return {
    id,
    type: "column",
    range: `${cellName({ row: area.top, col: area.left })}:${cellName({ row: area.bottom, col: area.right })}`,
    row: area.top,
    col: Math.min(area.right + 2, tab.cols - 1),
    dx: 0,
    dy: 0,
    w: NEW_CHART_W,
    h: NEW_CHART_H,
  };
}

/**
 * Where to scroll the grid so a box, such as a chart just added, is wholly in
 * sight (#695). The grid moves only as far as it must, so the cells beside
 * the box stay in view where they fit; a box wider or taller than the room
 * puts its left or top edge at the room's, with a little margin, as Google
 * Sheets does. `view` is the grid's scrolled place and size, and `cover` the
 * row numbers' width and the headings' height (with a kept row 1) lying over
 * it; the box is in the grid's own pixels, the row numbers and headings
 * included.
 */
export function scrollToShow(
  view: { left: number; top: number; width: number; height: number },
  box: { x: number; y: number; w: number; h: number },
  cover: { left: number; top: number },
  margin = 16,
): { left: number; top: number } {
  const along = (at: number, size: number, start: number, room: number, over: number) => {
    const fits = size + 2 * margin <= room - over;
    if (!fits || at - margin < start + over) return Math.max(0, at - margin - over);
    if (at + size + margin > start + room) return at + size + margin - room;
    return start;
  };
  return {
    left: along(box.x, box.w, view.left, view.width, cover.left),
    top: along(box.y, box.h, view.top, view.height, cover.top),
  };
}

/**
 * Where a chart's corner lands when it is dragged to a point of the grid: the
 * cell under the point and how far into it. `x` is from the left of column
 * A and `y` from the top of row 1, in pixels; `lefts` holds where each column
 * starts (and, last, where the last one ends) and `shown` the rows in view,
 * in order, each `rowH` tall, so a row the filter hides is never landed on.
 */
export function anchorAt(x: number, y: number, lefts: readonly number[], shown: readonly number[], rowH: number): Pick<Chart, "row" | "col" | "dx" | "dy"> {
  const px = Math.max(0, x);
  const py = Math.max(0, y);
  let col = 0;
  while (col + 1 < lefts.length - 1 && lefts[col + 1]! <= px) col += 1;
  const at = Math.min(Math.floor(py / rowH), Math.max(0, shown.length - 1));
  return {
    row: shown[at] ?? 0,
    col,
    dx: Math.round(Math.min(px - (lefts[col] ?? 0), CHART_MAX_OFFSET)),
    dy: Math.round(Math.min(Math.max(0, py - at * rowH), CHART_MAX_OFFSET)),
  };
}

/** The tab with one chart added, changed or taken away; the sheet given is left alone. */
function withCharts(sheet: Sheet, tabId: string, change: (charts: Chart[]) => Chart[]): Sheet {
  return {
    ...sheet,
    tabs: sheet.tabs.map((t) => {
      if (t.id !== tabId) return t;
      const charts = change(t.charts ?? []);
      const { charts: _old, ...rest } = t;
      void _old;
      return charts.length ? { ...rest, charts } : rest;
    }),
  };
}

export function addChart(sheet: Sheet, tabId: string, chart: Chart): Sheet {
  return withCharts(sheet, tabId, (charts) => [...charts, chart]);
}

export function changeChart(sheet: Sheet, tabId: string, id: string, change: Partial<Omit<Chart, "id">>): Sheet {
  return withCharts(sheet, tabId, (charts) =>
    charts.map((c) => {
      if (c.id !== id) return c;
      const next = { ...c, ...change };
      if (change.title !== undefined && change.title.trim() === "") delete next.title;
      return next;
    }),
  );
}

export function removeChart(sheet: Sheet, tabId: string, id: string): Sheet {
  return withCharts(sheet, tabId, (charts) => charts.filter((c) => c.id !== id));
}

/**
 * A tab's charts after rows or columns are added at `at` (count above 0) or
 * deleted from `at` (count below 0): their cells grow, shrink or move as a
 * formula's range does, and their corner moves with its cell. A chart whose
 * cells are all deleted goes with them. `size` is the tab's rows (or
 * columns) after the change.
 */
export function shiftCharts(charts: Chart[] | undefined, axis: "rows" | "cols", at: number, count: number, size: number): Chart[] | undefined {
  if (!charts?.length) return charts;
  const out: Chart[] = [];
  const end = at - count;
  for (const chart of charts) {
    const area = parseAreaName(chart.range);
    if (!area) continue;
    const [a, b] = axis === "rows" ? [area.top, area.bottom] : [area.left, area.right];
    let na = a;
    let nb = b;
    let corner = axis === "rows" ? chart.row : chart.col;
    if (count > 0) {
      if (a >= at) na = a + count;
      if (b >= at) nb = b + count;
      if (corner >= at) corner += count;
    } else {
      if (a >= at && b < end) continue;
      na = a >= end ? a + count : a >= at ? at : a;
      nb = b >= end ? b + count : b >= at ? at - 1 : b;
      corner = corner >= end ? corner + count : corner >= at ? at : corner;
    }
    // A corner past the tab's new edge sits on its last row or column.
    corner = Math.min(corner, size - 1);
    const moved: CellArea = axis === "rows" ? { ...area, top: na, bottom: nb } : { ...area, left: na, right: nb };
    out.push({
      ...chart,
      range: `${cellName({ row: moved.top, col: moved.left })}:${cellName({ row: moved.bottom, col: moved.right })}`,
      ...(axis === "rows" ? { row: corner } : { col: corner }),
    });
  }
  return out;
}
