"use client";

/**
 * One chart of a sheet, drawn by Rahat in SVG from what its cells show
 * (lib/sheets/chart.ts works that out): a column, bar, line or pie chart in
 * the charts' own palette, as the owner chose on 9 November 2026.
 *
 * Every bar carries its value and every slice its share, in ink, where there
 * is room (the yellow, pink and aqua are too light to tell apart from white
 * alone); a line names its last value. Two or more series get a legend, a
 * pie lists its slices with their values, and each bar, point and slice
 * names itself when pointed at. A table of the same values, hidden from
 * sight, reads the chart out to a screen reader. Drawing only: moving,
 * resizing and changing a chart are the grid's (SheetGrid.tsx).
 */

import { useLayoutEffect, useRef, useState } from "react";
import { axisSteps, pieSlices, type Chart, type ChartData } from "@/lib/sheets/chart";
import { formatValue } from "@/lib/sheets/format";
import { SHEET_WORDS as sw } from "@/lib/sheets/words";

const LABEL = 14;
/** About how wide a character of the page's type is at 14px: words, then figures. */
const WORD_W = 8.2;
const FIGURE_W = 8.6;
const INK = "#2A1518";
const SHEET = "#FFFFFF";
/** What a point and a slice are ringed in to stand apart: the sheet's white, or a slide's background (lib/slides/chart.ts). */
const PAPER = `var(--chart-paper, ${SHEET})`;
/** The palette's light colours, which take ink rather than white on them. */
const LIGHT = new Set(["#968A8C", "#EDA100", "#E87BA4", "#1BAF7A"]);

const wordsWide = (text: string) => text.length * WORD_W;
const figuresWide = (text: string) => text.length * FIGURE_W;
/** Text cut to `width`, ending with an ellipsis when cut. */
function fit(text: string, width: number): string {
  const chars = Math.floor(width / WORD_W);
  if (text.length <= chars) return text;
  return chars <= 1 ? "" : `${text.slice(0, chars - 1)}…`;
}

/** A bar from its baseline to its value, rounded at the value's end only. */
function barPath(x: number, y: number, w: number, h: number, end: "top" | "bottom" | "left" | "right"): string {
  const r = Math.max(0, Math.min(4, w / 2, h / 2, end === "top" || end === "bottom" ? h : w));
  switch (end) {
    case "top":
      return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
    case "bottom":
      return `M${x},${y}V${y + h - r}Q${x},${y + h} ${x + r},${y + h}H${x + w - r}Q${x + w},${y + h} ${x + w},${y + h - r}V${y}Z`;
    case "right":
      return `M${x},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x}Z`;
    case "left":
      return `M${x + w},${y}H${x + r}Q${x},${y} ${x},${y + r}V${y + h - r}Q${x},${y + h} ${x + r},${y + h}H${x + w}Z`;
  }
}

/** The size of the box the plot is drawn in, measured as the chart is resized. */
function useSize() {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return { box, size };
}

export default function SheetChart({ chart, data }: { chart: Pick<Chart, "type" | "title">; data: ChartData }) {
  const { box, size } = useSize();
  const pie = chart.type === "pie";
  const series = pie ? data.series.slice(0, 1) : data.series;
  // One series needs no legend: the title names it, or its own name stands in for one.
  const title = chart.title ?? (series.length === 1 ? series[0]!.name : "");
  const empty = data.problem === "no_numbers";
  const note = data.problem === "too_many_series" ? sw.chartTooManySeries : data.problem === "too_many_rows" ? sw.chartTooManyRows : null;
  const text = (s: number, i: number) => {
    const v = data.series[s]?.values[i];
    return v === null || v === undefined ? "" : formatValue(v, data.formats[s]);
  };

  return (
    <div className="flex h-full w-full flex-col gap-2 p-3">
      {title ? <p className="truncate font-heading text-[16px] font-semibold leading-[1.3] text-text">{title}</p> : null}
      {!pie && !empty && series.length > 1 ? (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[14px] text-muted">
          {series.map((s) => (
            <li key={s.name + s.colour} className="flex min-w-0 items-center gap-1.5">
              <span aria-hidden="true" className="size-2.5 shrink-0 rounded-sm" style={{ background: s.colour }} />
              <span className="truncate">{s.name}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <div ref={box} className="relative min-h-0 flex-1" aria-hidden="true">
        {empty ? (
          <p className="absolute inset-0 flex items-center justify-center px-4 text-center text-[15px] text-muted">{sw.chartNoNumbers}</p>
        ) : size.w > 0 && size.h > 0 ? (
          pie ? (
            <PieChart data={data} width={size.w} height={size.h} />
          ) : chart.type === "bar" ? (
            <BarChart data={data} width={size.w} height={size.h} text={text} />
          ) : (
            <ColumnOrLineChart data={data} width={size.w} height={size.h} text={text} line={chart.type === "line"} />
          )
        ) : null}
      </div>
      {note ? <p className="text-[13px] text-muted">{note}</p> : null}
      {!empty ? (
        <table className="sr-only">
          <caption>{sw.chartTable(title)}</caption>
          <thead>
            <tr>
              <th scope="col" />
              {series.map((s) => (
                <th key={s.name + s.colour} scope="col">
                  {s.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.categories.map((c, i) => (
              <tr key={`${c}-${i}`}>
                <th scope="row">{c}</th>
                {series.map((s, si) => (
                  <td key={s.name + s.colour}>{text(si, i)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </div>
  );
}

type Draw = { data: ChartData; width: number; height: number; text: (s: number, i: number) => string };

/** The values drawn, for the value axis: every series' numbers. */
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

/** An axis tick's words, formatted as the first series' numbers are. */
const tickText = (data: ChartData, t: number) => formatValue(t, data.formats[0] === "date" ? undefined : data.formats[0]);

function ColumnOrLineChart({ data, width, height, text, line }: Draw & { line: boolean }) {
  const steps = range(data);
  const ticks = steps.ticks.map((t) => tickText(data, t));
  const left = Math.min(width * 0.3, Math.max(...ticks.map(figuresWide)) + 10);
  const top = LABEL + 6;
  const bottom = height - (LABEL + 10);
  const right = width - (line ? 12 : 4);
  const n = Math.max(1, data.categories.length);
  const band = (right - left) / n;
  const y = (v: number) => bottom - ((v - steps.min) / (steps.max - steps.min)) * (bottom - top);
  const zero = y(0);
  const count = data.series.length;
  const group = band * (count === 1 ? 0.64 : 0.8);
  const gap = count > 1 ? 2 : 0;
  const barW = Math.max(1, (group - gap * (count - 1)) / count);
  // A label every so many categories, so each has room for a few letters.
  const stride = Math.max(1, Math.ceil(36 / band));
  const xOf = (i: number) => left + band * i + band / 2;
  const roomFor = (label: string) => figuresWide(label) <= (count === 1 ? band - 2 : barW + gap);

  return (
    <svg width={width} height={height} className="block overflow-visible">
      {steps.ticks.map((t, i) => (
        <g key={t}>
          <line x1={left} x2={right} y1={y(t)} y2={y(t)} strokeWidth={1} className={t === 0 ? "stroke-edge" : "stroke-border"} />
          <text x={left - 8} y={y(t)} dy="0.35em" textAnchor="end" className="fill-muted text-[14px] tabular-nums">
            {ticks[i]}
          </text>
        </g>
      ))}
      {data.categories.map((c, i) =>
        i % stride === 0 ? (
          <text key={`${c}-${i}`} x={xOf(i)} y={bottom + LABEL + 4} textAnchor="middle" className="fill-muted text-[14px]">
            {fit(c, band * stride - 4)}
          </text>
        ) : null,
      )}
      {line
        ? data.series.map((s, si) => {
            // A gap in the numbers is a gap in the line.
            let d = "";
            s.values.forEach((v, i) => {
              if (v === null) return;
              d += `${d && s.values[i - 1] !== null ? "L" : "M"}${xOf(i)},${y(v)}`;
            });
            const last = s.values.reduce<number>((at, v, i) => (v === null ? at : i), -1);
            const every = count === 1 && data.categories.every((_, i) => roomFor(text(si, i)));
            return (
              <g key={s.name + s.colour}>
                <path d={d} fill="none" stroke={s.colour} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                {s.values.map((v, i) =>
                  v === null ? null : (
                    <g key={i}>
                      <circle cx={xOf(i)} cy={y(v)} r={5} fill={s.colour} strokeWidth={2} style={{ stroke: PAPER }}>
                        <title>{`${data.categories[i]}, ${s.name}: ${text(si, i)}`}</title>
                      </circle>
                      {every || i === last ? (
                        <text x={xOf(i)} y={y(v) - 10} textAnchor={i === last && !every ? "end" : "middle"} className="fill-text text-[14px] font-medium tabular-nums">
                          {text(si, i)}
                        </text>
                      ) : null}
                    </g>
                  ),
                )}
              </g>
            );
          })
        : data.series.map((s, si) =>
            s.values.map((v, i) => {
              if (v === null) return null;
              const x = left + band * i + (band - group) / 2 + si * (barW + gap);
              const top0 = Math.min(y(v), zero);
              const h = Math.max(v === 0 ? 0 : 1, Math.abs(zero - y(v)));
              const label = text(si, i);
              return (
                <g key={`${si}-${i}`}>
                  <path d={barPath(x, top0, barW, h, v < 0 ? "bottom" : "top")} fill={s.colour}>
                    <title>{`${data.categories[i]}, ${s.name}: ${label}`}</title>
                  </path>
                  {roomFor(label) ? (
                    <text x={x + barW / 2} y={v < 0 ? top0 + h + LABEL + 2 : top0 - 5} textAnchor="middle" className="fill-text text-[14px] font-medium tabular-nums">
                      {label}
                    </text>
                  ) : null}
                </g>
              );
            }),
          )}
    </svg>
  );
}

function BarChart({ data, width, height, text }: Draw) {
  const steps = range(data);
  const ticks = steps.ticks.map((t) => tickText(data, t));
  const left = Math.min(width * 0.35, Math.max(...data.categories.map(wordsWide), 0) + 10);
  const widest = Math.max(...data.series.flatMap((s, si) => s.values.map((_, i) => figuresWide(text(si, i)))), 0);
  const right = width - Math.min(width * 0.2, widest + 8);
  const top = 2;
  const bottom = height - (LABEL + 10);
  const n = Math.max(1, data.categories.length);
  const band = (bottom - top) / n;
  const x = (v: number) => left + ((v - steps.min) / (steps.max - steps.min)) * (right - left);
  const zero = x(0);
  const count = data.series.length;
  const group = band * (count === 1 ? 0.64 : 0.8);
  const gap = count > 1 ? 2 : 0;
  const barH = Math.max(1, (group - gap * (count - 1)) / count);
  const stride = Math.max(1, Math.ceil((LABEL + 4) / band));
  const roomFor = barH >= LABEL - 2 || (count === 1 && band >= LABEL + 2);

  return (
    <svg width={width} height={height} className="block overflow-visible">
      {steps.ticks.map((t, i) => (
        <g key={t}>
          <line x1={x(t)} x2={x(t)} y1={top} y2={bottom} strokeWidth={1} className={t === 0 ? "stroke-edge" : "stroke-border"} />
          <text x={x(t)} y={bottom + LABEL + 4} textAnchor="middle" className="fill-muted text-[14px] tabular-nums">
            {ticks[i]}
          </text>
        </g>
      ))}
      {data.categories.map((c, i) =>
        i % stride === 0 ? (
          <text key={`${c}-${i}`} x={left - 8} y={top + band * i + band / 2} dy="0.35em" textAnchor="end" className="fill-muted text-[14px]">
            {fit(c, left - 10)}
          </text>
        ) : null,
      )}
      {data.series.map((s, si) =>
        s.values.map((v, i) => {
          if (v === null) return null;
          const yTop = top + band * i + (band - group) / 2 + si * (barH + gap);
          const x0 = Math.min(x(v), zero);
          const w = Math.max(v === 0 ? 0 : 1, Math.abs(x(v) - zero));
          const label = text(si, i);
          return (
            <g key={`${si}-${i}`}>
              <path d={barPath(x0, yTop, w, barH, v < 0 ? "left" : "right")} fill={s.colour}>
                <title>{`${data.categories[i]}, ${s.name}: ${label}`}</title>
              </path>
              {roomFor ? (
                <text
                  x={v < 0 ? x0 - 5 : x0 + w + 5}
                  y={yTop + barH / 2}
                  dy="0.35em"
                  textAnchor={v < 0 ? "end" : "start"}
                  className="fill-text text-[14px] font-medium tabular-nums"
                >
                  {label}
                </text>
              ) : null}
            </g>
          );
        }),
      )}
    </svg>
  );
}

function PieChart({ data, width, height }: Omit<Draw, "text">) {
  const slices = pieSlices(data, sw.chartOther);
  const total = slices.reduce((t, s) => t + s.value, 0);
  const listed = width >= 320;
  const size = Math.max(40, Math.min(height, listed ? width * 0.5 : width));
  const r = size / 2 - 2;
  const cx = size / 2;
  const cy = size / 2;
  const format = data.formats[0] === "date" ? undefined : data.formats[0];
  const share = (v: number) => `${Math.round((v / total) * 100)}%`;
  let angle = -Math.PI / 2;

  return (
    <div className="flex h-full items-center gap-4">
      <svg width={size} height={size} className="block shrink-0">
        {slices.map((s) => {
          const turn = (s.value / total) * Math.PI * 2;
          const from = angle;
          angle += turn;
          const mid = from + turn / 2;
          const big = turn > Math.PI ? 1 : 0;
          const [x1, y1, x2, y2] = [cx + r * Math.cos(from), cy + r * Math.sin(from), cx + r * Math.cos(angle), cy + r * Math.sin(angle)];
          const label = `${s.name}: ${formatValue(s.value, format)} (${share(s.value)})`;
          // A slice wide enough carries its share, in ink on the light colours and in white on the dark.
          const room = turn * r * 0.62 >= figuresWide(share(s.value)) && r >= 40;
          return (
            <g key={s.name + s.colour}>
              {slices.length === 1 ? (
                <circle cx={cx} cy={cy} r={r} fill={s.colour}>
                  <title>{label}</title>
                </circle>
              ) : (
                <path d={`M${cx},${cy}L${x1},${y1}A${r},${r} 0 ${big} 1 ${x2},${y2}Z`} fill={s.colour} strokeWidth={2} strokeLinejoin="round" style={{ stroke: PAPER }}>
                  <title>{label}</title>
                </path>
              )}
              {room ? (
                <text
                  x={cx + r * 0.62 * Math.cos(mid)}
                  y={cy + r * 0.62 * Math.sin(mid)}
                  dy="0.35em"
                  textAnchor="middle"
                  fill={LIGHT.has(s.colour) ? INK : SHEET}
                  className="text-[14px] font-semibold tabular-nums"
                >
                  {share(s.value)}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
      {listed ? (
        <ul className="min-w-0 flex-1 space-y-1 text-[14px]">
          {slices.map((s) => (
            <li key={s.name + s.colour} className="flex min-w-0 items-center gap-2">
              <span aria-hidden="true" className="size-2.5 shrink-0 rounded-sm" style={{ background: s.colour }} />
              <span className="min-w-0 truncate text-text">{s.name}</span>
              <span className="ml-auto shrink-0 tabular-nums text-muted">{`${formatValue(s.value, format)} · ${share(s.value)}`}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
