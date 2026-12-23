"use client";

/**
 * The charts of a sheet's tab, sitting on the grid beside their cells as in
 * Excel and Google Sheets (the owner's choice of 9 November 2026). Each is
 * drawn by SheetChart.tsx where its corner cell puts it; the grid works out
 * those places and keeps every change as a step of Undo (SheetGrid.tsx).
 *
 * Where the sheet can be changed, a press on a chart selects it: it can then
 * be dragged to move it, resized from its corner, given another kind, a
 * title or other cells from the bar above it, moved with the arrow keys, or
 * taken away with Delete. Ctrl+Z and Ctrl+Y (Cmd on a Mac) undo and redo
 * there as they do on the cells. Elsewhere a chart is only looked at.
 */

import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { ChartBar, ChartColumn, ChartLine, ChartPie, Trash2 } from "lucide-react";
import { ConfirmDelete, useDeleteConfirm } from "@/components/app/ConfirmDelete";
import { CHART_MAX_H, CHART_MAX_W, CHART_MIN_H, CHART_MIN_W, CHART_TYPES, MAX_CHART_TITLE, type Chart, type ChartData, type ChartType } from "@/lib/sheets/chart";
import { SHEET_WORDS as sw } from "@/lib/sheets/words";
import SheetChart from "./SheetChart";

export type PlacedChart = { chart: Chart; data: ChartData; x: number; y: number };
export type ChartChange = { type?: ChartType; title?: string; range?: string };

const ICONS = { column: ChartColumn, bar: ChartBar, line: ChartLine, pie: ChartPie } satisfies Record<ChartType, unknown>;
/** How far one press of an arrow moves a chart, in pixels. */
const NUDGE = 8;
const BAR_H = 52;

const ICON_BUTTON =
  "inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-md text-text hover:bg-text/[0.06] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary";

type Gesture = { id: string; kind: "move" | "size"; startX: number; startY: number; chart: PlacedChart };

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));

export default function SheetCharts({
  charts,
  selected,
  editable,
  seen,
  onSelect,
  onMove,
  onResize,
  onChange,
  onRemove,
  onDone,
  onUndo,
  onRedo,
}: {
  charts: PlacedChart[];
  /** The chart selected, by its id. */
  selected: string | null;
  editable: boolean;
  /** The part of the grid in sight, below the headings and right of the row numbers, in the grid's own pixels: a chart's bar stays inside it. */
  seen: { top: number; left: number; right: number };
  onSelect: (id: string) => void;
  /** A chart dragged or nudged: its corner's new place in the grid's own pixels. */
  onMove: (id: string, x: number, y: number) => void;
  onResize: (id: string, w: number, h: number) => void;
  /** A change made in the chart's bar; answers why it can't be kept, or null. */
  onChange: (id: string, change: ChartChange) => string | null;
  onRemove: (id: string) => void;
  /** Done with the chart: back to the cells. */
  onDone: () => void;
  /** The grid's own Undo and Redo, so the keys work with a chart selected as they do on the cells. */
  onUndo: () => void;
  onRedo: () => void;
}) {
  const gesture = useRef<Gesture | null>(null);
  const [live, setLive] = useState<{ id: string; x: number; y: number; w: number; h: number } | null>(null);

  const { askDelete, deleteDialog } = useDeleteConfirm(editable);

  function start(e: ReactPointerEvent<HTMLElement>, placed: PlacedChart, kind: Gesture["kind"]) {
    if (!editable || e.button !== 0) return;
    e.stopPropagation();
    onSelect(placed.chart.id);
    e.currentTarget.setPointerCapture(e.pointerId);
    gesture.current = { id: placed.chart.id, kind, startX: e.clientX, startY: e.clientY, chart: placed };
  }

  function follow(e: ReactPointerEvent<HTMLElement>) {
    const g = gesture.current;
    if (!g) return;
    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    const { x, y, chart } = g.chart;
    setLive(
      g.kind === "move"
        ? { id: g.id, x: Math.max(0, x + dx), y: Math.max(0, y + dy), w: chart.w, h: chart.h }
        : { id: g.id, x, y, w: clamp(chart.w + dx, CHART_MIN_W, CHART_MAX_W), h: clamp(chart.h + dy, CHART_MIN_H, CHART_MAX_H) },
    );
  }

  function end() {
    const g = gesture.current;
    gesture.current = null;
    if (!g || !live || live.id !== g.id) return setLive(null);
    const moved = Math.abs(live.x - g.chart.x) + Math.abs(live.y - g.chart.y) >= 3;
    const sized = live.w !== g.chart.chart.w || live.h !== g.chart.chart.h;
    if (g.kind === "move" && moved) onMove(g.id, live.x, live.y);
    if (g.kind === "size" && sized) onResize(g.id, live.w, live.h);
    setLive(null);
  }

  function onKey(e: KeyboardEvent<HTMLDivElement>, placed: PlacedChart) {
    if (e.target !== e.currentTarget || !editable) return;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if ((e.ctrlKey || e.metaKey) && (key === "z" || key === "y")) {
      e.preventDefault();
      if (key === "y" || e.shiftKey) onRedo();
      else onUndo();
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      // The key takes the whole chart away, so it asks as the chart's Delete button does.
      askDelete({ what: sw.chartWhat, note: sw.undoNote, onConfirm: () => onRemove(placed.chart.id) });
    } else if (e.key === "Escape") {
      e.preventDefault();
      onDone();
    } else if (e.key.startsWith("Arrow")) {
      e.preventDefault();
      const step = e.shiftKey ? 1 : NUDGE;
      const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
      const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
      onMove(placed.chart.id, Math.max(0, placed.x + dx), Math.max(0, placed.y + dy));
    }
  }

  return (
    <>
      {charts.map((placed) => {
        const { chart } = placed;
        const now = live?.id === chart.id ? live : { x: placed.x, y: placed.y, w: chart.w, h: chart.h };
        const on = editable && selected === chart.id;
        return (
          <div
            key={chart.id}
            role="figure"
            aria-label={sw.chartLabel(chart.title ?? "", chart.type, chart.range)}
            tabIndex={editable ? 0 : -1}
            title={editable && !on ? sw.chartMove : undefined}
            data-chart={chart.id}
            // The grid's own presses select cells: a press on a chart is the chart's.
            onMouseDown={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.stopPropagation()}
            onPointerDown={(e) => start(e, placed, "move")}
            onPointerMove={follow}
            onPointerUp={end}
            onPointerCancel={end}
            onFocus={() => editable && onSelect(chart.id)}
            onKeyDown={(e) => onKey(e, placed)}
            className={`absolute z-[8] overflow-hidden rounded-md border bg-sheet shadow-sm focus:outline-none ${on ? "border-primary outline outline-2 outline-primary" : "border-border"} ${editable ? "cursor-move" : ""}`}
            style={{ left: now.x, top: now.y, width: now.w, height: now.h }}
          >
            <SheetChart chart={chart} data={placed.data} />
            {on ? (
              <span
                aria-label={sw.chartResize}
                title={sw.chartResize}
                onPointerDown={(e) => start(e, placed, "size")}
                onPointerMove={follow}
                onPointerUp={end}
                onPointerCancel={end}
                className="absolute bottom-0 right-0 size-4 cursor-nwse-resize rounded-tl-sm border-l-2 border-t-2 border-sheet bg-primary"
              />
            ) : null}
          </div>
        );
      })}
      {charts.map((placed) =>
        editable && selected === placed.chart.id && live?.id !== placed.chart.id ? (
          <ChartBarOf
            key={`${placed.chart.id}:${placed.chart.title ?? ""}:${placed.chart.range}`}
            placed={placed}
            seen={seen}
            at={{ x: placed.x, y: placed.y - BAR_H - 6 >= seen.top ? placed.y - BAR_H - 6 : placed.y + placed.chart.h + 6 }}
            onChange={onChange}
            onRemove={onRemove}
            onDone={onDone}
          />
        ) : null,
      )}
      {deleteDialog}
    </>
  );
}

/** The bar over a selected chart: its kind, its title, its cells, Delete and Done. */
function ChartBarOf({
  placed,
  seen,
  at,
  onChange,
  onRemove,
  onDone,
}: {
  placed: PlacedChart;
  seen: { top: number; left: number; right: number };
  at: { x: number; y: number };
  onChange: (id: string, change: ChartChange) => string | null;
  onRemove: (id: string) => void;
  onDone: () => void;
}) {
  const { chart } = placed;
  const [title, setTitle] = useState(chart.title ?? "");
  const [cells, setCells] = useState(chart.range);
  const [problem, setProblem] = useState<string | null>(null);
  const titleNow = useRef(title);
  titleNow.current = title;
  // The bar sits over the chart's left edge, moved left as far as it must be to stay in sight.
  const bar = useRef<HTMLDivElement>(null);
  const [barW, setBarW] = useState(0);
  useLayoutEffect(() => setBarW(bar.current?.offsetWidth ?? 0), []);
  const room = Math.max(0, seen.right - seen.left - 16);
  const left = Math.max(seen.left + 8, Math.min(at.x, seen.right - 8 - Math.min(barW, room)));

  // A title typed is kept on Enter or on leaving the box.
  const keepTitle = () => {
    if (titleNow.current.trim() === (chart.title ?? "")) return;
    setProblem(onChange(chart.id, { title: titleNow.current.trim() }));
  };
  const keepCells = () => {
    const next = cells.trim().toUpperCase();
    if (next === chart.range) return setProblem(null);
    const why = onChange(chart.id, { range: next });
    setProblem(why);
    if (why) setCells(chart.range);
  };

  return (
    <div
      ref={bar}
      role="toolbar"
      data-chart-bar={chart.id}
      aria-label={sw.chartLabel(chart.title ?? "", chart.type, chart.range)}
      onMouseDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.stopPropagation()}
      className="absolute z-[23] flex w-max flex-wrap items-center gap-2 rounded-md border border-edge bg-sheet px-2 py-1.5 shadow-sm"
      style={{ left, top: at.y, minHeight: BAR_H, maxWidth: room || undefined }}
    >
      <div role="group" aria-label={sw.chartType} className="flex items-center gap-0.5">
        {CHART_TYPES.map((type) => {
          const Icon = ICONS[type];
          const on = chart.type === type;
          return (
            <button
              key={type}
              type="button"
              aria-pressed={on}
              aria-label={sw.chartTypes[type]}
              title={sw.chartTypes[type]}
              onClick={() => !on && onChange(chart.id, { type })}
              className={`${ICON_BUTTON} ${on ? "bg-primary-tint text-primary" : ""}`}
            >
              <Icon aria-hidden="true" className="size-5" />
            </button>
          );
        })}
      </div>
      <label className="flex items-center gap-2 text-[15px] text-muted">
        <span className="sr-only">{sw.chartTitle}</span>
        <input
          value={title}
          maxLength={MAX_CHART_TITLE}
          placeholder={sw.chartTitlePlaceholder}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={keepTitle}
          onKeyDown={(e) => {
            if (e.key === "Enter") keepTitle();
            if (e.key === "Escape") onDone();
          }}
          className="h-10 w-44 rounded-md border border-edge bg-sheet px-2 text-[15px] text-text outline-none focus:border-primary"
        />
      </label>
      <label className="flex items-center gap-2 text-[15px] text-muted">
        {sw.chartCells}
        <input
          value={cells}
          title={sw.chartCellsHint}
          aria-invalid={problem !== null}
          maxLength={13}
          spellCheck={false}
          onChange={(e) => setCells(e.target.value)}
          onBlur={keepCells}
          onKeyDown={(e) => {
            if (e.key === "Enter") keepCells();
            if (e.key === "Escape") onDone();
          }}
          className="h-10 w-[7.5rem] rounded-md border border-edge bg-sheet px-2 font-mono text-[15px] uppercase text-text outline-none focus:border-primary aria-[invalid=true]:border-primary"
        />
      </label>
      <ConfirmDelete
        label={<Trash2 aria-hidden="true" className="size-5" />}
        ariaLabel={sw.chartDelete}
        title={sw.chartDelete}
        className={ICON_BUTTON}
        what={sw.chartWhat}
        note={sw.undoNote}
        onConfirm={() => onRemove(chart.id)}
      />
      <button
        type="button"
        onClick={onDone}
        className="inline-flex min-h-[40px] cursor-pointer items-center rounded-md px-3 text-[15px] font-medium text-text hover:bg-text/[0.06] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary"
      >
        {sw.chartDone}
      </button>
      {problem ? (
        <p role="alert" className="absolute left-0 top-full mt-1 w-max max-w-[480px] rounded-md bg-sheet px-2 py-1 text-[15px] text-primary shadow-sm">
          {problem}
        </p>
      ) : null}
    </div>
  );
}
