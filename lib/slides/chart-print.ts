/**
 * A chart on a slide, for the presentation's PDF (the slides plan, pull
 * request 5): drawn as SVG by the rules of the sheet's own drawing
 * (components/documents/sheet/SheetChart.tsx), which a slide shows through
 * lib/slides/chart.ts, so the chart in the PDF is the chart on the slide: a
 * column, bar, line or pie chart in the charts' own palette, every bar with
 * its value where there is room, a line naming its last value, a legend for
 * two series or more, a pie with its shares and the list of its slices, and
 * the axis and its lines in the theme's text colour mixed into the slide's
 * background, as SlideView.tsx's ChartContents mixes them.
 *
 * The screen measures the room the plot has and draws it in React; the PDF's
 * page runs no scripts, so the room is worked out here from the box's size in
 * points, by the drawing's own spacing (12 points inside the box, 8 between
 * the title, the legend and the plot), and the plot is drawn in that room and
 * scaled into the room the page really gives it, keeping its shape. Pure.
 */

import { axisSteps, pieSlices, type ChartData } from "@/lib/sheets/chart";
import { formatValue } from "@/lib/sheets/format";
import { SHEET_WORDS } from "@/lib/sheets/words";
import { drawnChart } from "./chart";
import type { ThemeLook } from "./look";
import type { SlideChart } from "./model";

// The sheet's drawing's own measures (SheetChart.tsx).
const LABEL = 14;
const WORD_W = 8.2;
const FIGURE_W = 8.6;
const INK = "#2A1518";
const SHEET = "#FFFFFF";
const LIGHT = new Set(["#968A8C", "#EDA100", "#E87BA4", "#1BAF7A"]);
/** Inside the chart's box (p-3), between its parts (gap-2), the title's size and line, and the legend's line (14 at 1.5) and gaps. */
const PAD = 12;
const GAP = 8;
const TITLE_LINE = 16 * 1.3;
const LEGEND_LINE = 14 * 1.5;
const LEGEND_GAP_X = 16;
const LEGEND_GAP_Y = 4;
const SWATCH = 10;
const SWATCH_GAP = 6;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
const n = (v: number) => (Number.isFinite(v) ? Number(v.toFixed(2)) : 0);
const wordsWide = (text: string) => text.length * WORD_W;
const figuresWide = (text: string) => text.length * FIGURE_W;

function fit(text: string, width: number): string {
  const chars = Math.floor(width / WORD_W);
  if (text.length <= chars) return text;
  return chars <= 1 ? "" : `${text.slice(0, chars - 1)}…`;
}

function barPath(x: number, y: number, w: number, h: number, end: "top" | "bottom" | "left" | "right"): string {
  const r = Math.max(0, Math.min(4, w / 2, h / 2, end === "top" || end === "bottom" ? h : w));
  [x, y, w, h] = [n(x), n(y), n(w), n(h)];
  const q = n(r);
  switch (end) {
    case "top":
      return `M${x},${n(y + h)}V${n(y + q)}Q${x},${y} ${n(x + q)},${y}H${n(x + w - q)}Q${n(x + w)},${y} ${n(x + w)},${n(y + q)}V${n(y + h)}Z`;
    case "bottom":
      return `M${x},${y}V${n(y + h - q)}Q${x},${n(y + h)} ${n(x + q)},${n(y + h)}H${n(x + w - q)}Q${n(x + w)},${n(y + h)} ${n(x + w)},${n(y + h - q)}V${y}Z`;
    case "right":
      return `M${x},${y}H${n(x + w - q)}Q${n(x + w)},${y} ${n(x + w)},${n(y + q)}V${n(y + h - q)}Q${n(x + w)},${n(y + h)} ${n(x + w - q)},${n(y + h)}H${x}Z`;
    case "left":
      return `M${n(x + w)},${y}H${n(x + q)}Q${x},${y} ${x},${n(y + q)}V${n(y + h - q)}Q${x},${n(y + h)} ${n(x + q)},${n(y + h)}H${n(x + w)}Z`;
  }
}

/** How many lines a legend of these names takes in a row this wide, as the flex row wraps them. */
export function legendLines(names: string[], width: number): number {
  let lines = 1;
  let used = 0;
  for (const name of names) {
    const item = Math.min(width, SWATCH + SWATCH_GAP + wordsWide(name));
    if (used > 0 && used + LEGEND_GAP_X + item > width) {
      lines += 1;
      used = item;
    } else used += (used > 0 ? LEGEND_GAP_X : 0) + item;
  }
  return lines;
}

type Draw = { data: ChartData; width: number; height: number; text: (s: number, i: number) => string };

function range(data: ChartData) {
  let low = 0;
  let high = 0;
  for (const s of data.series) {
    for (const v of s.values) {
      if (v === null) continue;
      low = Math.min(low, v);
      high = Math.max(high, v);
    }
  }
  return axisSteps(low, high, 4);
}

const tickText = (data: ChartData, t: number) => formatValue(t, data.formats[0] === "date" ? undefined : data.formats[0]);
const muted = (x: number, y: number, words: string, anchor: string, extra = "") =>
  `<text x="${n(x)}" y="${n(y)}"${extra} text-anchor="${anchor}" class="chart-muted">${esc(words)}</text>`;
const ink = (x: number, y: number, words: string, anchor: string, extra = "") =>
  `<text x="${n(x)}" y="${n(y)}"${extra} text-anchor="${anchor}" class="chart-ink">${esc(words)}</text>`;
const rule = (x1: number, x2: number, y1: number, y2: number, zero: boolean) =>
  `<line x1="${n(x1)}" x2="${n(x2)}" y1="${n(y1)}" y2="${n(y2)}" stroke-width="1" class="${zero ? "chart-edge" : "chart-rule"}"/>`;

function columnOrLine({ data, width, height, text }: Draw, line: boolean): string {
  const steps = range(data);
  const ticks = steps.ticks.map((t) => tickText(data, t));
  const left = Math.min(width * 0.3, Math.max(...ticks.map(figuresWide)) + 10);
  const top = LABEL + 6;
  const bottom = height - (LABEL + 10);
  const right = width - (line ? 12 : 4);
  const count = data.series.length;
  const band = (right - left) / Math.max(1, data.categories.length);
  const y = (v: number) => bottom - ((v - steps.min) / (steps.max - steps.min)) * (bottom - top);
  const zero = y(0);
  const group = band * (count === 1 ? 0.64 : 0.8);
  const gap = count > 1 ? 2 : 0;
  const barW = Math.max(1, (group - gap * (count - 1)) / count);
  const stride = Math.max(1, Math.ceil(36 / band));
  const xOf = (i: number) => left + band * i + band / 2;
  const roomFor = (label: string) => figuresWide(label) <= (count === 1 ? band - 2 : barW + gap);
  let out = "";
  steps.ticks.forEach((t, i) => {
    out += rule(left, right, y(t), y(t), t === 0) + muted(left - 8, y(t), ticks[i]!, "end", ' dy="0.35em"');
  });
  data.categories.forEach((c, i) => {
    if (i % stride === 0) out += muted(xOf(i), bottom + LABEL + 4, fit(c, band * stride - 4), "middle");
  });
  data.series.forEach((s, si) => {
    if (line) {
      let d = "";
      s.values.forEach((v, i) => {
        if (v === null) return;
        d += `${d && s.values[i - 1] !== null ? "L" : "M"}${n(xOf(i))},${n(y(v))}`;
      });
      const last = s.values.reduce<number>((at, v, i) => (v === null ? at : i), -1);
      const every = count === 1 && data.categories.every((_, i) => roomFor(text(si, i)));
      out += `<path d="${d}" fill="none" stroke="${s.colour}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
      s.values.forEach((v, i) => {
        if (v === null) return;
        out += `<circle cx="${n(xOf(i))}" cy="${n(y(v))}" r="5" fill="${s.colour}" stroke-width="2" class="chart-ring"/>`;
        if (every || i === last) out += ink(xOf(i), y(v) - 10, text(si, i), i === last && !every ? "end" : "middle");
      });
    } else {
      s.values.forEach((v, i) => {
        if (v === null) return;
        const x = left + band * i + (band - group) / 2 + si * (barW + gap);
        const top0 = Math.min(y(v), zero);
        const h = Math.max(v === 0 ? 0 : 1, Math.abs(zero - y(v)));
        const label = text(si, i);
        out += `<path d="${barPath(x, top0, barW, h, v < 0 ? "bottom" : "top")}" fill="${s.colour}"/>`;
        if (roomFor(label)) out += ink(x + barW / 2, v < 0 ? top0 + h + LABEL + 2 : top0 - 5, label, "middle");
      });
    }
  });
  return out;
}

function bars({ data, width, height, text }: Draw): string {
  const steps = range(data);
  const ticks = steps.ticks.map((t) => tickText(data, t));
  const left = Math.min(width * 0.35, Math.max(...data.categories.map(wordsWide), 0) + 10);
  const widest = Math.max(...data.series.flatMap((s, si) => s.values.map((_, i) => figuresWide(text(si, i)))), 0);
  const right = width - Math.min(width * 0.2, widest + 8);
  const top = 2;
  const bottom = height - (LABEL + 10);
  const band = (bottom - top) / Math.max(1, data.categories.length);
  const x = (v: number) => left + ((v - steps.min) / (steps.max - steps.min)) * (right - left);
  const zero = x(0);
  const count = data.series.length;
  const group = band * (count === 1 ? 0.64 : 0.8);
  const gap = count > 1 ? 2 : 0;
  const barH = Math.max(1, (group - gap * (count - 1)) / count);
  const stride = Math.max(1, Math.ceil((LABEL + 4) / band));
  const roomFor = barH >= LABEL - 2 || (count === 1 && band >= LABEL + 2);
  let out = "";
  steps.ticks.forEach((t, i) => {
    out += rule(x(t), x(t), top, bottom, t === 0) + muted(x(t), bottom + LABEL + 4, ticks[i]!, "middle");
  });
  data.categories.forEach((c, i) => {
    if (i % stride === 0) out += muted(left - 8, top + band * i + band / 2, fit(c, left - 10), "end", ' dy="0.35em"');
  });
  data.series.forEach((s, si) =>
    s.values.forEach((v, i) => {
      if (v === null) return;
      const yTop = top + band * i + (band - group) / 2 + si * (barH + gap);
      const x0 = Math.min(x(v), zero);
      const w = Math.max(v === 0 ? 0 : 1, Math.abs(x(v) - zero));
      out += `<path d="${barPath(x0, yTop, w, barH, v < 0 ? "left" : "right")}" fill="${s.colour}"/>`;
      if (roomFor) out += ink(v < 0 ? x0 - 5 : x0 + w + 5, yTop + barH / 2, text(si, i), v < 0 ? "end" : "start", ' dy="0.35em"');
    }),
  );
  return out;
}

function pieChart({ data, width, height }: Omit<Draw, "text">): string {
  const slices = pieSlices(data, SHEET_WORDS.chartOther);
  const total = slices.reduce((t, s) => t + s.value, 0);
  const listed = width >= 320;
  const size = Math.max(40, Math.min(height, listed ? width * 0.5 : width));
  const r = size / 2 - 2;
  const c = size / 2;
  const format = data.formats[0] === "date" ? undefined : data.formats[0];
  const share = (v: number) => `${Math.round((v / total) * 100)}%`;
  let angle = -Math.PI / 2;
  let svg = "";
  for (const s of slices) {
    const turn = (s.value / total) * Math.PI * 2;
    const from = angle;
    angle += turn;
    const mid = from + turn / 2;
    const big = turn > Math.PI ? 1 : 0;
    svg +=
      slices.length === 1
        ? `<circle cx="${n(c)}" cy="${n(c)}" r="${n(r)}" fill="${s.colour}"/>`
        : `<path d="M${n(c)},${n(c)}L${n(c + r * Math.cos(from))},${n(c + r * Math.sin(from))}A${n(r)},${n(r)} 0 ${big} 1 ${n(c + r * Math.cos(angle))},${n(c + r * Math.sin(angle))}Z" fill="${s.colour}" stroke-width="2" stroke-linejoin="round" class="chart-ring"/>`;
    if (turn * r * 0.62 >= figuresWide(share(s.value)) && r >= 40) {
      svg += `<text x="${n(c + r * 0.62 * Math.cos(mid))}" y="${n(c + r * 0.62 * Math.sin(mid))}" dy="0.35em" text-anchor="middle" fill="${LIGHT.has(s.colour) ? INK : SHEET}" class="chart-share">${share(s.value)}</text>`;
    }
  }
  const list = listed
    ? `<ul class="chart-slices">${slices
        .map(
          (s) =>
            `<li><span class="chart-swatch" style="background:${s.colour}"></span><span class="chart-slice">${esc(s.name)}</span><span class="chart-value">${esc(`${formatValue(s.value, format)} · ${share(s.value)}`)}</span></li>`,
        )
        .join("")}</ul>`
    : "";
  return `<div class="chart-pie"><svg width="${n(size)}pt" height="${n(size)}pt" viewBox="0 0 ${n(size)} ${n(size)}">${svg}</svg>${list}</div>`;
}

/** The room the plot has inside a chart box this many points wide and high, as the drawing's spacing leaves it. */
export function plotRoom(chart: SlideChart, w: number, h: number): { w: number; h: number } {
  const pie = chart.type === "pie";
  const series = pie ? chart.series.slice(0, 1) : chart.series;
  const title = chart.title ?? (series.length === 1 ? series[0]!.name : "");
  const legend = !pie && series.length > 1;
  const inner = { w: Math.max(0, w - 2 * PAD), h: Math.max(0, h - 2 * PAD) };
  let used = 0;
  if (title) used += TITLE_LINE + GAP;
  if (legend) {
    const lines = legendLines(series.map((s) => s.name), inner.w);
    used += lines * LEGEND_LINE + (lines - 1) * LEGEND_GAP_Y + GAP;
  }
  return { w: inner.w, h: Math.max(0, inner.h - used) };
}

/** A chart box's drawing for the PDF's page, at the box's size in points, in the theme's colours. */
export function chartHtml(chart: SlideChart, w: number, h: number, look: ThemeLook): string {
  const data = drawnChart(chart);
  const pie = chart.type === "pie";
  const series = pie ? data.series.slice(0, 1) : data.series;
  const title = chart.title ?? (series.length === 1 ? series[0]!.name : "");
  const empty = data.problem === "no_numbers";
  const text = (s: number, i: number) => {
    const v = data.series[s]?.values[i];
    return v === null || v === undefined ? "" : formatValue(v, data.formats[s]);
  };
  const colours = [
    `color:${look.text}`,
    `--chart-muted:color-mix(in srgb, ${look.text} 78%, ${look.background})`,
    `--chart-rule:color-mix(in srgb, ${look.text} 18%, ${look.background})`,
    `--chart-edge:color-mix(in srgb, ${look.text} 45%, ${look.background})`,
    `--chart-paper:${look.background}`,
  ].join(";");
  const room = plotRoom(chart, w, h);
  let plot: string;
  if (empty) plot = `<p class="chart-empty">${esc(SHEET_WORDS.chartNoNumbers)}</p>`;
  else if (room.w <= 0 || room.h <= 0) plot = "";
  else if (pie) plot = pieChart({ data, width: room.w, height: room.h });
  else {
    const draw = { data, width: room.w, height: room.h, text };
    const body = chart.type === "bar" ? bars(draw) : columnOrLine(draw, chart.type === "line");
    plot = `<svg class="chart-svg" viewBox="0 0 ${n(room.w)} ${n(room.h)}">${body}</svg>`;
  }
  const legend =
    !pie && !empty && series.length > 1
      ? `<ul class="chart-legend">${series.map((s) => `<li><span class="chart-swatch" style="background:${s.colour}"></span><span class="chart-slice">${esc(s.name)}</span></li>`).join("")}</ul>`
      : "";
  return `<div class="chart" style="${colours}">${title ? `<p class="chart-title">${esc(title)}</p>` : ""}${legend}<div class="chart-plot">${plot}</div></div>`;
}

/** The chart's style, for the presentation's page (print.ts): the sheet's drawing's look in points. */
export const CHART_CSS = `
.chart { display: flex; flex-direction: column; gap: ${GAP}pt; padding: ${PAD}pt; width: 100%; height: 100%; line-height: 1.5; overflow: hidden; }
.chart-title { margin: 0; font-size: 16pt; font-weight: 600; line-height: 1.3; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.chart-legend, .chart-slices { margin: 0; padding: 0; list-style: none; font-size: 14pt; }
.chart-legend { display: flex; flex-wrap: wrap; gap: ${LEGEND_GAP_Y}pt ${LEGEND_GAP_X}pt; color: var(--chart-muted); }
.chart-legend li, .chart-slices li { display: flex; align-items: center; gap: ${SWATCH_GAP}pt; min-width: 0; }
.chart-swatch { width: ${SWATCH}pt; height: ${SWATCH}pt; border-radius: 2pt; flex-shrink: 0; }
.chart-slice { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.chart-plot { position: relative; flex: 1; min-height: 0; }
.chart-svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
.chart-svg text, .chart-pie text { font-size: 14px; font-variant-numeric: tabular-nums; }
.chart-muted { fill: var(--chart-muted); }
.chart-ink { fill: currentColor; font-weight: 500; }
.chart-share { font-weight: 600; }
.chart-rule { stroke: var(--chart-rule); }
.chart-edge { stroke: var(--chart-edge); }
.chart-ring { stroke: var(--chart-paper); }
.chart-pie { display: flex; height: 100%; align-items: center; gap: 16pt; }
.chart-pie svg { display: block; flex-shrink: 0; }
.chart-slices { flex: 1; min-width: 0; }
.chart-slices li + li { margin-top: 4pt; }
.chart-value { margin-left: auto; flex-shrink: 0; font-variant-numeric: tabular-nums; color: var(--chart-muted); }
.chart-empty { position: absolute; inset: 0; margin: 0; display: flex; align-items: center; justify-content: center; padding: 0 16pt; text-align: center; font-size: 15pt; color: var(--chart-muted); }
`;
