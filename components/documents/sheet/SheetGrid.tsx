"use client";

/**
 * A Rahat sheet on its page (the sheet plan,
 * /mnt/project-files/step-4/sheet-plan.md, pull request 2): a grid like
 * Excel's or Google Sheets', columns A to AZ and rows 1 to 1,000, with the
 * formula bar above it and the tabs under it.
 *
 * It behaves as Excel does wherever it can, because that is what teachers
 * know: click or drag to select, Shift to extend, Ctrl (Cmd on a Mac) with
 * an arrow to jump to the edge of the filled cells; type to replace a cell,
 * F2 or a double-click to change it, Enter or Tab to keep it and move on,
 * Escape to leave it as it was; Delete empties the cells selected; Ctrl+Z
 * and Ctrl+Y undo and redo. Copy and paste carry tab-separated text to and
 * from Excel and Google Sheets (lib/sheets/clipboard.ts), and keep formulas
 * as formulas within Rahat. Right-clicking the grid or its headings, or the
 * toolbar's Rows & columns, adds and deletes rows and columns with every
 * formula following (lib/sheets/shift.ts); a heading's edge is dragged to
 * set a column's width. The toolbar sets the cells' look (bold, alignment,
 * a number format: per cent, decimals, dates written day first), keeps row
 * 1 in view while the rest scroll, and sorts the rows by a column, as
 * Google Sheets does: the rows selected, or every row below a kept row 1.
 *
 * The toolbar's Filter puts a button on each column heading that hides the
 * rows whose cell shows a value left unticked (lib/sheets/filter.ts), on the
 * person's own screen only: it is never saved, and it works on a version only
 * looked at too. While rows are hidden the keyboard passes over them, and
 * clearing, the cells' look, copying, cutting and deleting rows touch only
 * the rows in view, as in Excel; a paste that would land on a hidden row is
 * refused, rather than write over what the person cannot see.
 *
 * Formulas are worked out in the browser after every change
 * (lib/sheets/calc.ts) and never saved. Only the rows in view are drawn, so
 * a tab of 1,000 rows scrolls as smoothly as one of ten.
 *
 * The keyboard's focus lives in one box that sits over the cell selected:
 * invisible until the person types, so typing (Hindi input included) starts
 * editing the cell as it does in Excel, and copy and paste reach the page.
 *
 * The document page (app/[school]/workspace/[documentId]/DocumentPage.tsx)
 * drives it through SheetHandle, as it drives the document's editor: it
 * reads the sheet to save it, shows a colleague's or an older version, and
 * holds it still while Rahat answers. Each change the person makes is one
 * step of Undo, and calls onChange, which the saving line counts as typing.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent, type MouseEvent as ReactMouseEvent } from "react";
import { ArrowDownAZ, ArrowDownZA, Bold, ChartColumn, Funnel, ListFilter, PanelTop, Redo2, Rows3, TextAlignCenter, TextAlignEnd, TextAlignStart, Undo2 } from "lucide-react";
import { useDeleteConfirm } from "@/components/app/ConfirmDelete";
import { areaName, cellName, columnName, MAX_ROWS, parseAreaName, type CellArea, type CellPlace } from "@/lib/sheets/address";
import { calculate } from "@/lib/sheets/calc";
import { addChart, anchorAt, blockAround, changeChart, chartData, CHART_MAX_H, CHART_MAX_W, CHART_MIN_H, CHART_MIN_W, MAX_CHARTS, newChart, removeChart, scrollToShow } from "@/lib/sheets/chart";
import { areaText, blockFromText } from "@/lib/sheets/clipboard";
import { addRows, addTab, areaBetween, blockOf, clearArea, inArea, pasteBlock, setCells, setFreeze, setWidth, styleArea, typedCell, widthOf, type Block, type StyleChange } from "@/lib/sheets/edit";
import { conditionsOn, filterChoices, hiddenRows, hidesPartOf, layoutRows, moveInView, nextShown, setColumnFilter, shiftFilter, shiftHidden, shownRuns, unshiftFilter, type Filter } from "@/lib/sheets/filter";
import { formatValue, NUMBER_FORMATS, type Alignment, type NumberFormat } from "@/lib/sheets/format";
import { MAX_FORMULA_CHARS } from "@/lib/sheets/formula";
import { entryFromInput, inputFromCell } from "@/lib/sheets/input";
import { checkSheet, emptySheet, MAX_CELL_CHARS, MAX_WIDTH, MIN_WIDTH, tabNameProblem, type Sheet, type Tab } from "@/lib/sheets/model";
import { clampPlace, filledPlaces, lastUsed, type Direction } from "@/lib/sheets/navigate";
import { insertLines, linesOffered, removeLines, removeTab, renameTab, sortRows, type ShiftResult } from "@/lib/sheets/shift";
import { isError, type Value } from "@/lib/sheets/values";
import { SHEET_WORDS as sw } from "@/lib/sheets/words";
import FilterMenu from "./FilterMenu";
import LinesMenu, { type LinesAction } from "./LinesMenu";
import SheetCharts, { type ChartChange, type PlacedChart } from "./SheetCharts";
import SheetTabs from "./SheetTabs";

/** What the document page asks of the sheet, as of the document's editor (EditorHandle). */
export type SheetHandle = {
  /** The sheet as it stands, to save it. */
  getBody: () => Sheet;
  /** Shows another version (an older one, or a colleague's newest), leaving Undo empty. */
  setBody: (body: unknown) => void;
  /** Takes in a version saved already, as one step Undo takes back; false when it is not a sheet. */
  takeBody: (body: unknown) => boolean;
  /** Holds the cells still while Rahat answers, keeping a cell being typed first; or lets go. */
  hold: (on: boolean) => void;
  /** The cells selected, for a comment: the tab and cells as the anchor, and their name to show. */
  selection: () => { block?: string; quote: string } | null;
  /** The id of the tab in view, whose cells a CSV download holds. */
  tabInView: () => string;
  focus: () => void;
};

const ROW_H = 32;
const HEAD_H = 32;
const ROW_HEAD_W = 56;
/** Rows drawn beyond those in view, so a quick scroll shows no gap. */
const OVERSCAN = 8;
const HISTORY = 100;
const ADD_ROWS = 100;

/** No row hidden. */
const NONE: ReadonlySet<number> = new Set();

const ARROWS: Record<string, Direction> = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };

/** The last cells copied on a sheet page, so pasting them on a sheet keeps their formulas. */
let lastCopy: { text: string; block: Block } | null = null;
const sameText = (a: string, b: string) => a.replace(/\r\n?/g, "\n").replace(/\n$/, "") === b.replace(/\r\n?/g, "\n").replace(/\n$/, "");

type Editing = { text: string; mode: "enter" | "edit"; from: "cell" | "bar" };
type Selection = { anchor: CellPlace; focus: CellPlace };
type Drag = { kind: "cells" | "cols" | "rows" } | { kind: "width"; col: number; startX: number; startWidth: number };

const TOOL =
  "inline-flex min-h-[40px] items-center gap-2 rounded-md px-3 text-[15px] font-medium text-text hover:bg-text/[0.06] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 cursor-pointer disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent";

/** How a value sits in its cell, as in Excel: numbers right, TRUE, FALSE and errors centred, words left; or as the person set it. */
function alignOf(v: Value, set?: Alignment): string {
  if (set) return set === "left" ? "text-left" : set === "center" ? "text-center" : "text-right";
  if (typeof v === "number") return "text-right";
  if (typeof v === "boolean" || isError(v)) return "text-center";
  return "text-left";
}

const ALIGN_TOOLS: { al: Alignment; Icon: typeof TextAlignStart; label: string }[] = [
  { al: "left", Icon: TextAlignStart, label: sw.alignLeft },
  { al: "center", Icon: TextAlignCenter, label: sw.alignCenter },
  { al: "right", Icon: TextAlignEnd, label: sw.alignRight },
];

/** The top-left cells of the open comments on one tab, by address ("tabId!B2:C4" anchors). */
function commentedOn(anchors: string[], tabId: string): Set<string> {
  const marked = new Set<string>();
  for (const anchor of anchors) {
    const cut = anchor.lastIndexOf("!");
    if (cut < 0 || anchor.slice(0, cut) !== tabId) continue;
    const area = parseAreaName(anchor.slice(cut + 1));
    if (area) marked.add(cellName({ row: area.top, col: area.left }));
  }
  return marked;
}

export default function SheetGrid({
  body,
  editable,
  label,
  onChange,
  onReady,
  commented = [],
}: {
  /** The sheet it opens with. Later changes come through setBody. */
  body: unknown;
  editable: boolean;
  /** The sheet's title, so a screen reader names the grid. */
  label: string;
  onChange?: () => void;
  onReady?: (handle: SheetHandle) => void;
  /** The anchors of open comments ("tabId!B2"), marked on their cells. */
  commented?: string[];
}) {
  const [first] = useState<Sheet>(() => {
    const checked = checkSheet(body);
    return checked.ok ? checked.sheet : emptySheet("sheet-1");
  });
  const [sheet, setSheet] = useState<Sheet>(first);
  const current = useRef(sheet);
  const past = useRef<Sheet[]>([]);
  const future = useRef<Sheet[]>([]);
  // The steps that added or deleted columns, by the sheet each made, so Undo and Redo move the
  // filter's conditions with the columns ("taken" holds the conditions a deletion took).
  const colSteps = useRef(new WeakMap<Sheet, { tabId: string; at: number; count: number; taken: Filter }>());
  const [, setSteps] = useState(0);
  const [tabId, setTabId] = useState(first.tabs[0]!.id);
  const tab: Tab = sheet.tabs.find((t) => t.id === tabId) ?? sheet.tabs[0]!;
  // Row 1 kept in view: drawn with the column headings, which stay at the top.
  const frozen = tab.freeze === 1;
  const frozenH = frozen ? ROW_H : 0;
  const [sel, setSel] = useState<Selection>({ anchor: { row: 0, col: 0 }, focus: { row: 0, col: 0 } });
  const [editing, setEditing] = useState<Editing | null>(null);
  const [held, setHeld] = useState(false);
  const canEdit = editable && !held;
  const { askDelete, deleteDialog } = useDeleteConfirm(canEdit);
  const [notice, setNotice] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [liveWidth, setLiveWidth] = useState<{ col: number; width: number } | null>(null);
  const liveWidthNow = useRef<{ col: number; width: number } | null>(null);
  const [view, setView] = useState({ top: 0, left: 0, height: 640, width: 960 });
  // The filter, on this screen only and never saved: each tab's by its id ({} while it is on and
  // nothing is filtered yet), the rows it hides on the tab worked out last, and its menu when open.
  const [filters, setFilters] = useState<Record<string, Filter>>({});
  const filtersNow = useRef(filters);
  filtersNow.current = filters;
  const [hidden, setHidden] = useState<{ tabId: string; rows: ReadonlySet<number> }>({ tabId: "", rows: NONE });
  const [filterMenu, setFilterMenu] = useState<{ col: number; x: number; y: number } | null>(null);
  // The chart selected, by its id: moved, resized and changed from its own bar.
  const [chartId, setChartId] = useState<string | null>(null);
  /** A chart just added, to bring into sight once it is drawn. */
  const chartToShow = useRef<string | null>(null);
  const filter = filters[tab.id];
  const filtering = filter !== undefined;
  const filtered = filtering && Object.keys(filter).length > 0;
  const rowsHidden = hidden.tabId === tab.id ? hidden.rows : NONE;
  // Where each row sits, the hidden ones taking no room.
  const layout = useMemo(() => layoutRows(tab.rows, rowsHidden), [tab.rows, rowsHidden]);
  const topOf = (r: number) => HEAD_H + (layout.before[Math.min(Math.max(r, 0), tab.rows)] ?? 0) * ROW_H;

  const scroller = useRef<HTMLDivElement>(null);
  const cellBox = useRef<HTMLInputElement>(null);
  const barBox = useRef<HTMLInputElement>(null);
  const drag = useRef<Drag | null>(null);
  // Set by a move of the keyboard, a click on a cell or a paste: the cell moved to is brought into view.
  const reveal = useRef(false);
  const changed = useRef(onChange);
  changed.current = onChange;

  const values = useMemo(() => calculate(sheet), [sheet]);
  const shown = values.get(tab.id);
  const filled = useMemo(() => filledPlaces(tab), [tab]);
  const marked = useMemo(() => commentedOn(commented, tab.id), [commented, tab.id]);

  // The columns' widths and where each starts, the one being dragged at its new width.
  const widths = useMemo(() => {
    const w: number[] = [];
    for (let c = 0; c < tab.cols; c += 1) w.push(liveWidth?.col === c ? liveWidth.width : widthOf(tab, c));
    return w;
  }, [tab, liveWidth]);
  const lefts = useMemo(() => {
    const l = [0];
    for (const w of widths) l.push(l[l.length - 1]! + w);
    return l;
  }, [widths]);
  const totalWidth = lefts[lefts.length - 1]!;

  const active = clampPlace(tab, sel.anchor);
  const area = areaBetween(active, clampPlace(tab, sel.focus));
  const activeAddress = cellName(active);
  const activeCell = tab.cells[activeAddress];

  // The latest of everything, for the handle and the window's listeners, which outlive a render.
  const latest = useRef({ tab, sel, area, editing, canEdit, filled, layout });
  latest.current = { tab, sel, area, editing, canEdit, filled, layout };

  /** Works out again which rows the filter hides on a tab, as a sheet now stands (sorting, Undo, another version). */
  const refilter = useCallback((next: Sheet, id: string, f: Filter | undefined = filtersNow.current[id]) => {
    const t = next.tabs.find((x) => x.id === id);
    setHidden({ tabId: id, rows: t && f && Object.keys(f).length > 0 ? hiddenRows(t, calculate(next), f) : NONE });
  }, []);

  /** Sets a tab's filter, or turns it off (undefined), at once, so an Undo before the screen redraws reads it. */
  const putFilter = useCallback((id: string, f: Filter | undefined) => {
    const next = { ...filtersNow.current };
    if (f) next[id] = f;
    else delete next[id];
    filtersNow.current = next;
    setFilters(next);
  }, []);

  /** Moves the filter's conditions back (Undo) or forward again (Redo) with a step that added or deleted columns. */
  const filterThrough = useCallback(
    (made: Sheet, back: boolean) => {
      const step = colSteps.current.get(made);
      const f = step && filtersNow.current[step.tabId];
      if (!step || !f) return;
      if (back) putFilter(step.tabId, unshiftFilter(f, step.at, step.count, step.taken));
      else {
        if (step.count < 0) step.taken = conditionsOn(f, step.at, -step.count);
        putFilter(step.tabId, shiftFilter(f, step.at, step.count));
      }
    },
    [putFilter],
  );

  /** A change of the person's: one step of Undo, and counted as typing. */
  const apply = useCallback((next: Sheet, typing = true) => {
    past.current.push(current.current);
    if (past.current.length > HISTORY) past.current.shift();
    future.current = [];
    current.current = next;
    setSheet(next);
    setSteps((n) => n + 1);
    if (typing) changed.current?.();
  }, []);

  const undo = useCallback(() => {
    const before = past.current.pop();
    if (!before) return;
    filterThrough(current.current, true);
    future.current.push(current.current);
    current.current = before;
    setSheet(before);
    setSteps((n) => n + 1);
    refilter(before, latest.current.tab.id);
    changed.current?.();
  }, [refilter, filterThrough]);

  const redo = useCallback(() => {
    const after = future.current.pop();
    if (!after) return;
    filterThrough(after, false);
    past.current.push(current.current);
    current.current = after;
    setSheet(after);
    setSteps((n) => n + 1);
    refilter(after, latest.current.tab.id);
    changed.current?.();
  }, [refilter, filterThrough]);

  /**
   * Ends editing the cell: keeps what was typed (unless `keep` is false),
   * then moves on. Answers false when what was typed cannot be kept, and
   * editing carries on.
   */
  const finish = useCallback(
    (keep: boolean, move?: Direction, refocus = true): boolean => {
      const { editing: e, tab: t, sel: s, filled: f, layout: l } = latest.current;
      if (!e) return true;
      if (keep) {
        const entry = entryFromInput(e.text);
        if (entry.cell?.f !== undefined && entry.cell.f.length > MAX_FORMULA_CHARS) {
          setNotice(sw.problems.formulaLong);
          return false;
        }
        const address = cellName(clampPlace(t, s.anchor));
        const before = current.current.tabs.find((x) => x.id === t.id)?.cells[address];
        // What is typed replaces what the cell held; its look stays, as in Excel.
        const cell = typedCell(before, entry.cell, entry.nf);
        if (JSON.stringify(before ?? null) !== JSON.stringify(cell)) apply(setCells(current.current, t.id, { [address]: cell }));
      }
      setEditing(null);
      setNotice(null);
      if (move) {
        const to = clampPlace(t, moveInView(t, s.anchor, move, false, f, l));
        reveal.current = true;
        setSel({ anchor: to, focus: to });
      }
      if (refocus) cellBox.current?.focus({ preventScroll: true });
      return true;
    },
    [apply],
  );

  // The handle the document page drives the sheet with.
  const ready = useRef(onReady);
  useEffect(() => {
    ready.current?.({
      getBody: () => current.current,
      setBody: (next) => {
        const checked = checkSheet(next);
        if (!checked.ok) return;
        current.current = checked.sheet;
        past.current = [];
        future.current = [];
        setSheet(checked.sheet);
        setSteps((n) => n + 1);
        setEditing(null);
        refilter(checked.sheet, latest.current.tab.id);
      },
      takeBody: (next) => {
        const checked = checkSheet(next);
        if (!checked.ok) return false;
        apply(checked.sheet, false);
        refilter(checked.sheet, latest.current.tab.id);
        return true;
      },
      hold: (on) => {
        if (on) finish(true, undefined, false);
        setHeld(on);
      },
      selection: () => {
        const { tab: t, area: a } = latest.current;
        return { block: `${t.id}!${areaName(a)}`, quote: `${t.name}, ${areaName(a)}` };
      },
      tabInView: () => latest.current.tab.id,
      focus: () => cellBox.current?.focus(),
    });
  }, [apply, finish, refilter]);

  // A tab that went (Undo, a colleague's version) leaves the first tab shown, with its filter.
  useEffect(() => {
    if (sheet.tabs.some((t) => t.id === tabId)) return;
    setTabId(sheet.tabs[0]!.id);
    refilter(sheet, sheet.tabs[0]!.id);
  }, [sheet, tabId, refilter]);

  // A row the filter hides can't hold the cell selected: it moves to the nearest row in view.
  useEffect(() => {
    if (rowsHidden.size === 0) return;
    const { sel: s, tab: t } = latest.current;
    const near = (row: number) => {
      if (!rowsHidden.has(row)) return row;
      const down = nextShown(row, 1, rowsHidden, t.rows);
      return rowsHidden.has(down) ? nextShown(row, -1, rowsHidden, t.rows) : down;
    };
    const anchor = { row: near(s.anchor.row), col: s.anchor.col };
    const focus = { row: near(s.focus.row), col: s.focus.col };
    if (anchor.row !== s.anchor.row || focus.row !== s.focus.row) setSel({ anchor, focus });
  }, [rowsHidden]);

  // Editing ended (Done editing, a colleague took over): a cell half typed is left as it was.
  useEffect(() => {
    if (!canEdit && editing) setEditing(null);
  }, [canEdit, editing]);

  // The box follows what is typed into the cell from the formula bar, and the caret goes to its end.
  useEffect(() => {
    if (editing?.mode !== "edit" || editing.from !== "cell") return;
    const box = cellBox.current;
    if (box && document.activeElement === box) box.setSelectionRange(box.value.length, box.value.length);
  }, [editing?.mode, editing?.from]);

  // The rows in view, read as the person scrolls and as the box changes size.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const read = () => setView({ top: el.scrollTop, left: el.scrollLeft, height: el.clientHeight, width: el.clientWidth });
    read();
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  // The cell the keyboard moved to is brought into view (not a whole column chosen by its heading).
  useEffect(() => {
    const el = scroller.current;
    if (!el || !reveal.current) return;
    reveal.current = false;
    const place = clampPlace(tab, sel.focus);
    const top = topOf(place.row);
    const left = ROW_HEAD_W + (lefts[place.col] ?? 0);
    const width = widths[place.col] ?? 0;
    // A kept row 1 is always in view; the rest scroll under it.
    if (frozen && place.row === 0) {
      // Nothing to do up or down.
    } else if (top < el.scrollTop + HEAD_H + frozenH) el.scrollTop = top - HEAD_H - frozenH;
    else if (top + ROW_H > el.scrollTop + el.clientHeight) el.scrollTop = top + ROW_H - el.clientHeight;
    if (left < el.scrollLeft + ROW_HEAD_W) el.scrollLeft = left - ROW_HEAD_W;
    else if (left + width > el.scrollLeft + el.clientWidth) el.scrollLeft = Math.min(left - ROW_HEAD_W, left + width - el.clientWidth);
    // Only a move of the selection scrolls; a change of widths does not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel.focus.row, sel.focus.col, tabId]);

  /** The cell, heading or corner under the mouse, in the grid's own rows and columns. */
  const hit = useCallback(
    (clientX: number, clientY: number): { kind: "cell" | "col" | "row" | "corner" | "none"; row: number; col: number } => {
      const el = scroller.current;
      const t = latest.current.tab;
      if (!el) return { kind: "none", row: 0, col: 0 };
      const rect = el.getBoundingClientRect();
      const vx = clientX - rect.left;
      const vy = clientY - rect.top;
      const x = vx + el.scrollLeft - ROW_HEAD_W;
      const y = vy + el.scrollTop - HEAD_H;
      let col = 0;
      // The last column starting at or before x.
      let lo = 0;
      let hi = t.cols - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if ((lefts[mid] ?? 0) <= x) {
          col = mid;
          lo = mid + 1;
        } else hi = mid - 1;
      }
      // Under a kept row 1, the rows scrolled behind it cannot be reached; the filter's hidden rows take no room.
      const onFrozen = t.freeze === 1 && vy >= HEAD_H && vy < HEAD_H + ROW_H;
      const inView = layout.shown;
      const row = onFrozen ? 0 : (inView[Math.min(inView.length - 1, Math.max(0, Math.floor(y / ROW_H)))] ?? 0);
      if (vy < HEAD_H && vx < ROW_HEAD_W) return { kind: "corner", row: 0, col: 0 };
      if (vy < HEAD_H) return { kind: "col", row: 0, col };
      if (vx < ROW_HEAD_W) return { kind: "row", row, col: 0 };
      if (x > totalWidth || (!onFrozen && y > inView.length * ROW_H)) return { kind: "none", row, col };
      return { kind: "cell", row, col };
    },
    [lefts, totalWidth, layout],
  );

  /** The selection a heading or cell under the mouse makes, extended from the anchor with Shift. */
  const selectAt = useCallback((h: ReturnType<typeof hit>, extend: boolean) => {
    const t = latest.current.tab;
    const s = latest.current.sel;
    const lastRow = t.rows - 1;
    const lastCol = t.cols - 1;
    if (h.kind === "corner") setSel({ anchor: { row: 0, col: 0 }, focus: { row: lastRow, col: lastCol } });
    else if (h.kind === "col") setSel(extend ? { anchor: { row: 0, col: s.anchor.col }, focus: { row: lastRow, col: h.col } } : { anchor: { row: 0, col: h.col }, focus: { row: lastRow, col: h.col } });
    else if (h.kind === "row") setSel(extend ? { anchor: { row: s.anchor.row, col: 0 }, focus: { row: h.row, col: lastCol } } : { anchor: { row: h.row, col: 0 }, focus: { row: h.row, col: lastCol } });
    else if (h.kind === "cell") setSel(extend ? { anchor: s.anchor, focus: { row: h.row, col: h.col } } : { anchor: { row: h.row, col: h.col }, focus: { row: h.row, col: h.col } });
  }, []);

  // Dragging: extending the selection, or a column's width.
  useEffect(() => {
    const move = (e: MouseEvent) => {
      const d = drag.current;
      if (!d) return;
      if (d.kind === "width") {
        const w = { col: d.col, width: Math.round(Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, d.startWidth + e.clientX - d.startX))) };
        liveWidthNow.current = w;
        setLiveWidth(w);
        return;
      }
      const h = hit(e.clientX, e.clientY);
      const t = latest.current.tab;
      const s = latest.current.sel;
      if (d.kind === "cells" && (h.kind === "cell" || h.kind === "row" || h.kind === "col")) setSel({ anchor: s.anchor, focus: { row: h.row, col: h.col } });
      if (d.kind === "cols") setSel({ anchor: s.anchor, focus: { row: t.rows - 1, col: h.col } });
      if (d.kind === "rows") setSel({ anchor: s.anchor, focus: { row: h.row, col: t.cols - 1 } });
    };
    const up = () => {
      const d = drag.current;
      drag.current = null;
      if (d?.kind === "width") {
        const w = liveWidthNow.current;
        liveWidthNow.current = null;
        setLiveWidth(null);
        if (w && w.width !== d.startWidth) apply(setWidth(current.current, latest.current.tab.id, w.col, w.width));
      }
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
    return () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
  }, [hit, apply]);

  function onGridMouseDown(e: ReactMouseEvent<HTMLDivElement>) {
    const el = scroller.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    // A press on the scroll bars scrolls, and nothing more.
    if (e.clientX - rect.left > el.clientWidth || e.clientY - rect.top > el.clientHeight) return;
    if (e.target instanceof HTMLElement && e.target.dataset.widthOf !== undefined) return;
    // The box with the cell being typed into keeps its own clicks.
    if (e.target === cellBox.current && editing) return;
    e.preventDefault();
    if (editing && !finish(true, undefined, false)) return;
    setChartId(null);
    const h = hit(e.clientX, e.clientY);
    if (h.kind === "none") return;
    // Only a cell clicked is brought into view: a heading, left- or right-clicked, never scrolls the grid to its far end (#683).
    reveal.current = h.kind === "cell";
    // A right-click inside the cells selected keeps them, for the menu; on a heading, inside whole columns or rows selected.
    if (e.button === 2) {
      const wholeCols = area.top === 0 && area.bottom === tab.rows - 1;
      const wholeRows = area.left === 0 && area.right === tab.cols - 1;
      const inside =
        h.kind === "cell"
          ? inArea(area, h.row, h.col)
          : h.kind === "col"
            ? wholeCols && h.col >= area.left && h.col <= area.right
            : h.kind === "row"
              ? wholeRows && h.row >= area.top && h.row <= area.bottom
              : false;
      if (!inside) selectAt(h, false);
    } else if (e.button === 0) {
      selectAt(h, e.shiftKey);
      drag.current = { kind: h.kind === "col" ? "cols" : h.kind === "row" ? "rows" : "cells" };
    }
    cellBox.current?.focus({ preventScroll: true });
  }

  /** Starts changing the cell selected, with what it holds and the caret at the end (F2, a double-click). */
  function editHere() {
    if (!canEdit) return;
    setEditing({ text: inputFromCell(activeCell), mode: "edit", from: "cell" });
    cellBox.current?.focus({ preventScroll: true });
  }

  function moveBy(direction: Direction, extend: boolean, jump: boolean) {
    reveal.current = true;
    if (extend) {
      const to = moveInView(tab, clampPlace(tab, sel.focus), direction, jump, filled, layout);
      setSel({ anchor: sel.anchor, focus: to });
    } else {
      const to = moveInView(tab, active, direction, jump, filled, layout);
      setSel({ anchor: to, focus: to });
    }
  }

  /** The cell selected moved to a place, or to the nearest row in view above it when the filter hides that row. */
  const goTo = (place: CellPlace) => {
    reveal.current = true;
    const p = clampPlace(tab, place);
    const to = { row: nextShown(p.row, -1, rowsHidden, tab.rows), col: p.col };
    setSel({ anchor: to, focus: to });
  };

  /** A change made to each run of rows in view inside the cells selected, so a row the filter hides is never touched. */
  const inViewOf = (from: Sheet, change: (s: Sheet, run: CellArea) => Sheet) => shownRuns(area, rowsHidden).reduce(change, from);
  // How many of the rows selected are in view, and whether the filter hides any of them.
  const rowsInView = Math.max(1, (layout.before[area.bottom + 1] ?? 0) - (layout.before[area.top] ?? 0));
  const partHidden = hidesPartOf(area, rowsHidden);

  /** What a change that moves rows or columns answered: kept, or why not in words. */
  function shifted(r: ShiftResult, rows: boolean, after?: (next: Sheet) => void) {
    if (r.ok) {
      apply(r.sheet);
      after?.(r.sheet);
      setNotice(null);
      return;
    }
    setNotice(r.problem === "full" ? (rows ? sw.problems.rowsFull : sw.problems.colsFull) : r.problem === "last" ? (rows ? sw.problems.lastRow : sw.problems.lastCol) : null);
  }

  /** An action from the Rows & columns menu; one that deletes is asked about first. */
  function onLines(action: LinesAction) {
    setMenu(null);
    cellBox.current?.focus({ preventScroll: true });
    if (!canEdit) return;
    const what =
      action === "deleteRows"
        ? partHidden
          ? sw.deleteShownWhat(rowsInView)
          : sw.deleteRowsWhat(area.top + 1, area.bottom + 1)
        : action === "deleteCols"
          ? sw.deleteColsWhat(columnName(area.left), columnName(area.right))
          : action === "clear"
            ? sw.clearWhat
            : null;
    if (what === null) return doLines(action);
    askDelete({ what, note: sw.undoNote, onConfirm: () => doLines(action) });
  }

  function doLines(action: LinesAction) {
    cellBox.current?.focus({ preventScroll: true });
    // Rows added are as many as are selected in view, and show; the rows hidden move with them.
    const rows = rowsInView;
    const cols = area.right - area.left + 1;
    const now = current.current;
    const id = tab.id;
    const rowsAdded = (at: number) => () => setHidden({ tabId: id, rows: shiftHidden(rowsHidden, at, rows) });
    // The filter's conditions move with their columns; a filtered column deleted takes its condition
    // with it, kept with the step so Undo puts it back.
    const colsMoved = (at: number, count: number) => (next: Sheet) => {
      colSteps.current.set(next, { tabId: id, at, count, taken: filter && count < 0 ? conditionsOn(filter, at, -count) : {} });
      if (!filter) return;
      const moved = shiftFilter(filter, at, count);
      putFilter(id, moved);
      if (Object.keys(moved).length !== Object.keys(filter).length) refilter(next, id, moved);
    };
    switch (action) {
      case "rowsAbove":
        return shifted(insertLines(now, id, "rows", area.top, rows), true, rowsAdded(area.top));
      case "rowsBelow":
        return shifted(insertLines(now, id, "rows", area.bottom + 1, rows), true, rowsAdded(area.bottom + 1));
      case "deleteRows": {
        // Only the rows in view go, the lowest run first so the rows above keep their places.
        let next = now;
        let stillHidden = rowsHidden;
        for (const run of shownRuns(area, rowsHidden).reverse()) {
          const count = run.bottom - run.top + 1;
          const r = removeLines(next, id, "rows", run.top, count);
          if (!r.ok) return shifted(r, true);
          next = r.sheet;
          stillHidden = shiftHidden(stillHidden, run.top, -count);
        }
        return shifted({ ok: true, sheet: next }, true, () => setHidden({ tabId: id, rows: stillHidden }));
      }
      case "colsLeft":
        return shifted(insertLines(now, id, "cols", area.left, cols), false, colsMoved(area.left, cols));
      case "colsRight":
        return shifted(insertLines(now, id, "cols", area.right + 1, cols), false, colsMoved(area.right + 1, cols));
      case "deleteCols":
        return shifted(removeLines(now, id, "cols", area.left, cols), false, colsMoved(area.left, -cols));
      case "clear":
        apply(inViewOf(now, (s, run) => clearArea(s, id, run)));
    }
  }

  const closeMenu = useCallback(() => setMenu(null), []);

  /** The cells selected given a look (the toolbar, Ctrl+B). */
  function restyle(change: StyleChange) {
    if (!canEdit) return;
    if (editing && !finish(true, undefined, false)) return;
    const next = inViewOf(current.current, (s, run) => styleArea(s, tab.id, run, change));
    if (next !== current.current) apply(next);
    cellBox.current?.focus({ preventScroll: true });
  }

  /**
   * Sorts the rows by the column of the cell selected, as Google Sheets does:
   * the rows selected when they are more than one, otherwise every row in
   * use, below row 1 when row 1 is kept in view. Whole rows move together, so
   * a child's marks stay with their name; Undo puts them back.
   */
  function sortBy(descending: boolean) {
    if (!canEdit) return;
    if (editing && !finish(true, undefined, false)) return;
    const used = lastUsed(tab).row;
    let fromRow = area.bottom > area.top ? area.top : 0;
    if (frozen && fromRow === 0) fromRow = 1;
    const toRow = area.bottom > area.top ? Math.min(area.bottom, used) : used;
    if (toRow <= fromRow) {
      setNotice(sw.problems.sortNothing);
      return;
    }
    const sorted = sortRows(current.current, values, { tabId: tab.id, fromRow, toRow, byCol: active.col, descending });
    apply(sorted);
    // The rows moved, so the filter is worked out again: the rows in view stay sorted among themselves.
    refilter(sorted, tab.id);
    setNotice(null);
    cellBox.current?.focus({ preventScroll: true });
  }

  function onCellKey(e: KeyboardEvent<HTMLInputElement>) {
    const ctrl = e.ctrlKey || e.metaKey;
    if (editing) {
      if (e.key === "Enter") {
        e.preventDefault();
        finish(true, e.shiftKey ? "up" : "down");
      } else if (e.key === "Tab") {
        e.preventDefault();
        finish(true, e.shiftKey ? "left" : "right");
      } else if (e.key === "Escape") {
        e.preventDefault();
        finish(false);
      } else if (editing.mode === "enter" && ARROWS[e.key] && !e.shiftKey && !ctrl) {
        // Typed over the cell: an arrow keeps it and moves on, as in Excel.
        e.preventDefault();
        finish(true, ARROWS[e.key]);
      }
      return;
    }
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (ctrl && key === "z") {
      e.preventDefault();
      if (canEdit) (e.shiftKey ? redo : undo)();
      return;
    }
    if (ctrl && key === "y") {
      e.preventDefault();
      if (canEdit) redo();
      return;
    }
    if (ctrl && key === "b") {
      e.preventDefault();
      if (canEdit) restyle({ b: !activeCell?.s?.b });
      return;
    }
    if (ctrl && key === "a") {
      e.preventDefault();
      setSel({ anchor: { row: 0, col: 0 }, focus: { row: tab.rows - 1, col: tab.cols - 1 } });
      return;
    }
    const arrow = ARROWS[e.key];
    if (arrow) {
      e.preventDefault();
      moveBy(arrow, e.shiftKey, ctrl);
      return;
    }
    const page = Math.max(1, Math.floor((view.height - HEAD_H) / ROW_H) - 1);
    switch (e.key) {
      case "Enter":
        e.preventDefault();
        moveBy(e.shiftKey ? "up" : "down", false, false);
        return;
      case "Tab":
        e.preventDefault();
        moveBy(e.shiftKey ? "left" : "right", false, false);
        return;
      case "F2":
        e.preventDefault();
        editHere();
        return;
      case "Delete":
      case "Backspace":
        e.preventDefault();
        if (canEdit) apply(inViewOf(current.current, (s, run) => clearArea(s, tab.id, run)));
        return;
      case "Home":
        e.preventDefault();
        goTo(ctrl ? { row: 0, col: 0 } : { row: active.row, col: 0 });
        return;
      case "End":
        if (ctrl) {
          e.preventDefault();
          goTo(lastUsed(tab));
        }
        return;
      case "PageDown":
      case "PageUp": {
        // A screen's worth of the rows in view.
        e.preventDefault();
        const at = (layout.before[active.row] ?? 0) + (e.key === "PageDown" ? page : -page);
        goTo({ row: layout.shown[Math.min(layout.shown.length - 1, Math.max(0, at))] ?? 0, col: active.col });
        return;
      }
      case "Escape":
        setNotice(null);
        return;
      case "ContextMenu": {
        e.preventDefault();
        const r = cellBox.current?.getBoundingClientRect();
        if (canEdit && r) setMenu({ x: r.left, y: r.bottom });
        return;
      }
    }
    // Anything else typed goes into the box, and starts editing the cell (onChange).
  }

  function onCopy(e: ClipboardEvent<HTMLInputElement>, cut: boolean) {
    if (editing) return;
    e.preventDefault();
    // Only the rows in view are copied, as Excel copies a filtered list.
    const text = areaText(tab, values, area, rowsHidden);
    const block = blockOf(tab, area, rowsHidden);
    e.clipboardData.setData("text/plain", text);
    // Cut cells move: their formulas paste as they were, and the cells empty now.
    lastCopy = { text, block: cut ? { cells: block.cells } : block };
    if (cut && canEdit) apply(inViewOf(current.current, (s, run) => clearArea(s, tab.id, run)));
  }

  function onPaste(e: ClipboardEvent<HTMLInputElement>) {
    if (editing) return;
    e.preventDefault();
    if (!canEdit) return;
    const text = e.clipboardData.getData("text/plain");
    if (text === "") return;
    const block = lastCopy && sameText(lastCopy.text, text) ? lastCopy.block : blockFromText(text);
    const pasted = pasteBlock(current.current, tab.id, { row: area.top, col: area.left }, block, area);
    // Never over a row the person cannot see.
    if (hidesPartOf(pasted.area, rowsHidden)) {
      setNotice(sw.problems.pasteHidden);
      return;
    }
    apply(pasted.sheet);
    reveal.current = true;
    setSel({ anchor: { row: pasted.area.top, col: pasted.area.left }, focus: { row: pasted.area.bottom, col: pasted.area.right } });
    setNotice(pasted.cut ? sw.problems.pasteCut : null);
  }

  function onRenameTab(id: string, name: string): string | null {
    const problem = tabNameProblem(current.current, name, id);
    if (problem) return sw.problems.tabName[problem];
    const trimmed = name.trim();
    if (current.current.tabs.find((t) => t.id === id)?.name !== trimmed) apply(renameTab(current.current, id, trimmed));
    return null;
  }

  function onDeleteTab(id: string) {
    const r = removeTab(current.current, id);
    if (!r.ok) {
      setNotice(sw.problems.lastTab);
      return;
    }
    apply(r.sheet);
    if (id === tabId) {
      setTabId(r.sheet.tabs[0]!.id);
      refilter(r.sheet, r.sheet.tabs[0]!.id);
    }
  }

  function onAddTab() {
    const r = addTab(current.current);
    if (!r) {
      setNotice(sw.problems.tabsFull);
      return;
    }
    apply(r.sheet);
    showTab(r.tabId);
  }

  function showTab(id: string) {
    if (editing) finish(true, undefined, false);
    setTabId(id);
    refilter(current.current, id);
    setSel({ anchor: { row: 0, col: 0 }, focus: { row: 0, col: 0 } });
    setMenu(null);
    setFilterMenu(null);
    setChartId(null);
  }

  /**
   * The toolbar's Add chart: a column chart of the cells selected, or of the
   * block of filled cells around the one selected, sitting beside them.
   */
  function onAddChart() {
    if (!canEdit) return;
    if (editing && !finish(true, undefined, false)) return;
    const cells = area.top === area.bottom && area.left === area.right ? blockAround(tab, active) : area;
    if ((tab.charts?.length ?? 0) >= MAX_CHARTS) return setNotice(sw.problems.chartsFull);
    if (chartData(tab, values, cells).problem === "no_numbers") return setNotice(sw.problems.chartNoNumbers);
    const chart = newChart(tab, cells);
    apply(addChart(current.current, tab.id, chart));
    setNotice(null);
    setChartId(chart.id);
    // Brought wholly into sight once it is drawn, when the grid has grown to hold it, with the keys on it (#695, #701).
    chartToShow.current = chart.id;
  }

  /** A chart moved: its corner's new cell, and how far into it, from where it was dropped. */
  function onMoveChart(id: string, x: number, y: number) {
    if (!canEdit) return;
    const corner = anchorAt(x - ROW_HEAD_W, y - HEAD_H, lefts, layout.shown, ROW_H);
    apply(changeChart(current.current, tab.id, id, corner));
  }

  function onResizeChart(id: string, w: number, h: number) {
    if (!canEdit) return;
    const size = { w: Math.round(Math.min(CHART_MAX_W, Math.max(CHART_MIN_W, w))), h: Math.round(Math.min(CHART_MAX_H, Math.max(CHART_MIN_H, h))) };
    apply(changeChart(current.current, tab.id, id, size));
  }

  /** A change from a chart's bar: its kind, its title, or its cells, which must lie inside the tab. */
  function onChangeChart(id: string, change: ChartChange): string | null {
    if (!canEdit) return null;
    if (change.range !== undefined) {
      const cells = /^[A-Z]{1,2}\d{1,4}:[A-Z]{1,2}\d{1,4}$/.test(change.range) ? parseAreaName(change.range) : null;
      if (!cells || cells.bottom >= tab.rows || cells.right >= tab.cols) return sw.problems.chartCells;
      change = { ...change, range: `${cellName({ row: cells.top, col: cells.left })}:${cellName({ row: cells.bottom, col: cells.right })}` };
    }
    apply(changeChart(current.current, tab.id, id, change));
    return null;
  }

  function onRemoveChart(id: string) {
    if (!canEdit) return;
    apply(removeChart(current.current, tab.id, id));
    setChartId(null);
    cellBox.current?.focus({ preventScroll: true });
  }

  const doneWithChart = useCallback(() => {
    setChartId(null);
    cellBox.current?.focus({ preventScroll: true });
  }, []);

  /** The toolbar's Filter: on puts a filter button on each column heading; off shows every row again. */
  function toggleFilter() {
    if (editing && !finish(true, undefined, false)) return;
    const id = tab.id;
    if (filtering) {
      putFilter(id, undefined);
      setHidden({ tabId: id, rows: NONE });
      setFilterMenu(null);
    } else putFilter(id, {});
    cellBox.current?.focus({ preventScroll: true });
  }

  /** A column's filter button: opens its menu under the heading, or closes it. */
  function openFilter(col: number, button: HTMLElement) {
    if (filterMenu?.col === col) {
      setFilterMenu(null);
      return;
    }
    if (editing && !finish(true, undefined, false)) return;
    const r = button.getBoundingClientRect();
    setFilterMenu({ col, x: r.right - 320, y: r.bottom + 4 });
  }

  /** What a column's menu set: the values to show, or null for every value. */
  function applyFilter(col: number, allowed: string[] | null) {
    const next = setColumnFilter(filter ?? {}, col, allowed);
    putFilter(tab.id, next);
    refilter(current.current, tab.id, next);
    setFilterMenu(null);
    cellBox.current?.focus({ preventScroll: true });
  }

  const closeFilterMenu = useCallback(() => {
    setFilterMenu(null);
    cellBox.current?.focus({ preventScroll: true });
  }, []);
  const menuCol = filterMenu?.col;
  const choices = useMemo(() => (menuCol === undefined ? [] : filterChoices(tab, values, menuCol)), [tab, values, menuCol]);
  // The rows below row 1 in use, for the line that says how many the filter shows.
  const rowsInUse = useMemo(() => lastUsed(tab).row, [tab]);

  // What is drawn: the rows in view (counting only those the filter shows), and every column of them.
  const firstAt = Math.max(0, Math.floor((view.top - HEAD_H) / ROW_H) - OVERSCAN);
  const lastAt = Math.min(layout.shown.length - 1, Math.ceil((view.top + view.height) / ROW_H) + OVERSCAN);
  const rowsDrawn: number[] = [];
  for (let i = firstAt; i <= lastAt; i += 1) {
    const r = layout.shown[i]!;
    if (!(frozen && r === 0)) rowsDrawn.push(r);
  }
  const columns = widths.map((w, c) => ({ c, w, letter: columnName(c) }));

  const boxText = editing ? editing.text : "";
  const barText = editing ? editing.text : inputFromCell(activeCell);
  const boxWidth = Math.max(widths[active.col] ?? 100, Math.min(600, boxText.length * 9 + 24));
  const areaLeft = ROW_HEAD_W + (lefts[area.left] ?? 0);
  const areaWidth = (lefts[area.right + 1] ?? totalWidth) - (lefts[area.left] ?? 0) + 1;
  // The selection's box: the part on a kept row 1 sits with it, the rest scrolls.
  const frozenPick = frozen && area.top === 0;
  const scrolledTop = frozen ? Math.max(1, area.top) : area.top;
  const pickRows = scrolledTop <= area.bottom ? (layout.before[area.bottom + 1] ?? 0) - (layout.before[scrolledTop] ?? 0) : 0;
  const scrolledPick = pickRows > 0;
  // The box the keyboard types into sits on a kept row 1 when its cell is there.
  const boxOnFrozen = frozen && active.row === 0;
  const shownValue = activeCell ? formatValue(shown?.get(activeAddress) ?? null, activeCell.s?.nf) : "";

  // The tab's charts, each where its corner cell puts it, drawn from what its cells show now and
  // leaving out the rows the filter hides on this screen, as Excel does.
  const placedCharts = useMemo<PlacedChart[]>(
    () =>
      (tab.charts ?? []).flatMap((chart) => {
        const cells = parseAreaName(chart.range);
        if (!cells) return [];
        return [{ chart, data: chartData(tab, values, cells, rowsHidden), x: ROW_HEAD_W + (lefts[chart.col] ?? 0) + chart.dx, y: HEAD_H + (layout.before[Math.min(chart.row, tab.rows)] ?? 0) * ROW_H + chart.dy }];
      }),
    [tab, values, lefts, layout, rowsHidden],
  );
  const chartOn = placedCharts.find((p) => p.chart.id === chartId) ?? null;
  // A selected chart that Undo or Redo took away, or another tab hides: back to the cells, so the keys go on working there.
  const chartGone = chartId !== null && chartOn === null;
  useEffect(() => {
    if (!chartGone) return;
    setChartId(null);
    cellBox.current?.focus({ preventScroll: true });
  }, [chartGone]);
  useEffect(() => {
    const el = scroller.current;
    const placed = placedCharts.find((p) => p.chart.id === chartToShow.current);
    if (!el || !placed) return;
    chartToShow.current = null;
    const to = scrollToShow(
      { left: el.scrollLeft, top: el.scrollTop, width: el.clientWidth, height: el.clientHeight },
      { x: placed.x, y: placed.y, w: placed.chart.w, h: placed.chart.h },
      { left: ROW_HEAD_W, top: HEAD_H + frozenH },
    );
    el.scrollLeft = to.left;
    el.scrollTop = to.top;
    const drawn = el.querySelector<HTMLElement>(`[data-chart="${CSS.escape(placed.chart.id)}"]`);
    if (!drawn) return;
    // The page scrolls too when the screen ends before the grid does, so the chart's
    // part inside the grid, resize corner included, is on the screen as well, and
    // so is its bar, which sits under a chart with no room above it (#706).
    const bar = el.querySelector<HTMLElement>(`[data-chart-bar="${CSS.escape(placed.chart.id)}"]`);
    const boxes = [drawn.getBoundingClientRect(), ...(bar ? [bar.getBoundingClientRect()] : [])];
    const gridBox = el.getBoundingClientRect();
    const top = Math.max(Math.min(...boxes.map((b) => b.top)), gridBox.top);
    const bottom = Math.min(Math.max(...boxes.map((b) => b.bottom)), gridBox.bottom);
    const page = scrollToShow(
      { left: 0, top: window.scrollY, width: window.innerWidth, height: window.innerHeight },
      { x: 0, y: window.scrollY + top, w: 0, h: Math.max(0, bottom - top) },
      { left: 0, top: 0 },
    );
    if (page.top !== window.scrollY) window.scrollTo({ top: page.top });
    // The keys go to the new chart, as a press on it would send them, so Delete and Ctrl+Z work at once.
    drawn.focus({ preventScroll: true });
  }, [placedCharts, frozenH]);
  const chartCells = chartOn && canEdit ? parseAreaName(chartOn.chart.range) : null;
  // The grid reaches far enough for every chart, with a little room past the last.
  const gridW = Math.max(ROW_HEAD_W + totalWidth, ...placedCharts.map((p) => p.x + p.chart.w + 24));
  const gridH = Math.max(HEAD_H + layout.shown.length * ROW_H, ...placedCharts.map((p) => p.y + p.chart.h + 24));

  /** One row of cells with its number: among the rows that scroll, or a kept row 1. */
  function drawRow(r: number, place: string, top?: number) {
    const rowOn = r >= area.top && r <= area.bottom;
    return (
      <div key={r} role="row" aria-rowindex={r + 2} className={`${place} flex`} style={{ top, height: ROW_H, width: ROW_HEAD_W + totalWidth }}>
        <div
          role="rowheader"
          className={`sticky left-0 z-10 flex shrink-0 items-center justify-center border-b border-r border-border text-[14px] font-medium ${rowOn ? "bg-primary-tint text-text" : filtered ? "bg-surface text-primary" : "bg-surface text-muted"} ${frozen && r === 0 ? "border-b-2 border-b-edge" : ""}`}
          style={{ width: ROW_HEAD_W }}
        >
          {r + 1}
        </div>
        {columns.map(({ c, w, letter }) => {
          const address = `${letter}${r + 1}`;
          const cell = tab.cells[address];
          const v = cell ? (shown?.get(address) ?? null) : null;
          return (
            <div
              key={c}
              role="gridcell"
              aria-colindex={c + 2}
              aria-selected={inArea(area, r, c)}
              className={`relative shrink-0 overflow-hidden whitespace-nowrap border-b border-r border-border px-1.5 text-[15px] leading-[31px] text-text ${cell ? alignOf(v, cell.s?.al) : ""} ${cell?.s?.b ? "font-semibold" : ""} ${frozen && r === 0 ? "border-b-2 border-b-edge" : ""}`}
              style={{ width: w }}
            >
              {cell ? formatValue(v, cell.s?.nf) : null}
              {marked.has(address) ? (
                <span aria-hidden="true" className="absolute right-0 top-0 size-0 border-l-[7px] border-t-[7px] border-l-transparent border-t-primary" />
              ) : null}
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-1" role="toolbar" aria-label={sw.gridLabel(label)}>
        <button type="button" className={TOOL} disabled={!canEdit || past.current.length === 0} onClick={undo}>
          <Undo2 aria-hidden="true" className="size-5" />
          {sw.undo}
        </button>
        <button type="button" className={TOOL} disabled={!canEdit || future.current.length === 0} onClick={redo}>
          <Redo2 aria-hidden="true" className="size-5" />
          {sw.redo}
        </button>
        <button
          type="button"
          className={TOOL}
          disabled={!canEdit}
          aria-haspopup="menu"
          aria-expanded={menu !== null}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setMenu(menu ? null : { x: r.left, y: r.bottom + 4 });
          }}
        >
          <Rows3 aria-hidden="true" className="size-5" />
          {sw.linesMenu}
        </button>
        <span aria-hidden="true" className="mx-1 h-6 w-px bg-border" />
        <div role="group" aria-label={sw.formatting} className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            className={`${TOOL} ${activeCell?.s?.b ? "bg-text/[0.08]" : ""}`}
            disabled={!canEdit}
            aria-pressed={activeCell?.s?.b === true}
            title="Ctrl+B"
            onClick={() => restyle({ b: !activeCell?.s?.b })}
          >
            <Bold aria-hidden="true" className="size-5" />
            {sw.bold}
          </button>
          {ALIGN_TOOLS.map(({ al, Icon, label: name }) => {
            const on = activeCell?.s?.al === al;
            return (
              <button
                key={al}
                type="button"
                className={`${TOOL} px-2.5 ${on ? "bg-text/[0.08]" : ""}`}
                disabled={!canEdit}
                aria-pressed={on}
                aria-label={name}
                title={name}
                onClick={() => restyle({ al: on ? null : al })}
              >
                <Icon aria-hidden="true" className="size-5" />
              </button>
            );
          })}
          <label htmlFor="sheet-number-format" className="sr-only">
            {sw.numberFormat}
          </label>
          <select
            id="sheet-number-format"
            value={activeCell?.s?.nf ?? ""}
            disabled={!canEdit}
            onChange={(e) => restyle({ nf: e.target.value === "" ? null : (e.target.value as NumberFormat) })}
            className="min-h-[40px] max-w-[15rem] cursor-pointer rounded-md border border-edge bg-bg px-2 text-[15px] text-text focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 disabled:cursor-default disabled:opacity-40"
          >
            <option value="">{sw.numberFormats.automatic}</option>
            {NUMBER_FORMATS.map((nf) => (
              <option key={nf} value={nf}>
                {sw.numberFormats[nf]}
              </option>
            ))}
          </select>
        </div>
        <span aria-hidden="true" className="mx-1 h-6 w-px bg-border" />
        <button
          type="button"
          className={`${TOOL} ${frozen ? "bg-text/[0.08]" : ""}`}
          disabled={!canEdit}
          aria-pressed={frozen}
          title={sw.freezeHint}
          onClick={() => {
            apply(setFreeze(current.current, tab.id, !frozen));
            cellBox.current?.focus({ preventScroll: true });
          }}
        >
          <PanelTop aria-hidden="true" className="size-5" />
          {sw.freeze}
        </button>
        <button type="button" className={TOOL} disabled={!canEdit} aria-label={sw.sortAscLabel(columnName(active.col))} title={sw.sortAscLabel(columnName(active.col))} onClick={() => sortBy(false)}>
          <ArrowDownAZ aria-hidden="true" className="size-5" />
          {sw.sortAsc}
        </button>
        <button type="button" className={TOOL} disabled={!canEdit} aria-label={sw.sortDescLabel(columnName(active.col))} title={sw.sortDescLabel(columnName(active.col))} onClick={() => sortBy(true)}>
          <ArrowDownZA aria-hidden="true" className="size-5" />
          {sw.sortDesc}
        </button>
        {/* The filter is the person's own view, so it works where the cells can't be changed too. */}
        <button type="button" className={`${TOOL} ${filtering ? "bg-text/[0.08]" : ""}`} aria-pressed={filtering} title={sw.filterHint} onClick={toggleFilter}>
          <Funnel aria-hidden="true" className="size-5" />
          {sw.filter}
        </button>
        <button type="button" className={TOOL} disabled={!canEdit} title={sw.addChartHint} onClick={onAddChart}>
          <ChartColumn aria-hidden="true" className="size-5" />
          {sw.addChart}
        </button>
      </div>

      <div className="flex items-stretch gap-2">
        <div
          aria-label={sw.cellBox}
          className="flex min-h-[44px] min-w-[7rem] items-center rounded-md border border-edge bg-surface px-3 text-[15px] font-medium text-text"
        >
          {areaName(area)}
        </div>
        <label htmlFor="sheet-formula-bar" className="sr-only">
          {sw.formulaBar}
        </label>
        <span id="sheet-formula-bar-hint" className="sr-only">
          {sw.formulaBarHint}
        </span>
        <input
          ref={barBox}
          id="sheet-formula-bar"
          aria-describedby="sheet-formula-bar-hint"
          value={barText}
          readOnly={!canEdit}
          maxLength={MAX_CELL_CHARS}
          spellCheck={false}
          autoComplete="off"
          onFocus={() => {
            if (!canEdit) return;
            setEditing((e) => (e ? { ...e, mode: "edit", from: "bar" } : { text: inputFromCell(activeCell), mode: "edit", from: "bar" }));
          }}
          onChange={(e) => setEditing({ text: e.target.value, mode: "edit", from: "bar" })}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              finish(true, e.shiftKey ? "up" : "down");
            } else if (e.key === "Tab") {
              e.preventDefault();
              finish(true, e.shiftKey ? "left" : "right");
            } else if (e.key === "Escape") {
              e.preventDefault();
              finish(false);
            }
          }}
          onBlur={(e) => {
            if (e.relatedTarget === cellBox.current) {
              setEditing((was) => (was ? { ...was, from: "cell" } : was));
              return;
            }
            finish(true, undefined, false);
          }}
          className="min-h-[44px] min-w-0 flex-1 rounded-md border border-edge bg-bg px-3 font-mono text-[15px] text-text read-only:bg-surface focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
        />
      </div>

      {notice ? (
        <p role="status" className="rounded-md bg-surface px-4 py-2 text-[15px] text-text">
          {notice}
        </p>
      ) : null}

      {filtered ? (
        <div role="status" className="flex flex-wrap items-center gap-3 rounded-md bg-primary-tint px-4 py-1 text-[15px] text-text">
          <Funnel aria-hidden="true" className="size-5 shrink-0 text-primary" />
          <p className="min-w-0 flex-1">{sw.filterShowing(Math.max(0, rowsInUse - rowsHidden.size), rowsInUse)}</p>
          {/* delete-confirm-allow: shows the filtered rows again; no cell changes. */}
          <button type="button" className={TOOL} onClick={toggleFilter}>
            {sw.filterOff}
          </button>
        </div>
      ) : null}

      <div
        ref={scroller}
        role="grid"
        aria-label={sw.gridLabel(label)}
        aria-rowcount={tab.rows + 1}
        aria-colcount={tab.cols + 1}
        aria-readonly={!canEdit}
        onMouseDown={onGridMouseDown}
        onDoubleClick={(e) => {
          if (hit(e.clientX, e.clientY).kind === "cell") editHere();
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          if (canEdit) setMenu({ x: e.clientX, y: e.clientY });
        }}
        onScroll={(e) => setView({ top: e.currentTarget.scrollTop, left: e.currentTarget.scrollLeft, height: e.currentTarget.clientHeight, width: e.currentTarget.clientWidth })}
        className="relative h-[calc(100vh-24rem)] min-h-[26rem] select-none overflow-auto rounded-md border border-edge bg-sheet"
      >
        <div className="relative" style={{ width: gridW, height: gridH }}>
          {/* The column headings stay at the top while the rows scroll, and a kept row 1 with them. */}
          <div className="sticky top-0 z-20" style={{ height: HEAD_H + frozenH, width: ROW_HEAD_W + totalWidth }}>
          <div role="row" aria-rowindex={1} className="flex" style={{ height: HEAD_H, width: ROW_HEAD_W + totalWidth }}>
            <div className="sticky left-0 z-30 shrink-0 border-b border-r border-edge bg-surface" style={{ width: ROW_HEAD_W }} />
            {columns.map(({ c, w, letter }) => {
              const on = c >= area.left && c <= area.right;
              return (
                <div
                  key={c}
                  role="columnheader"
                  aria-colindex={c + 2}
                  className={`relative flex shrink-0 items-center justify-center border-b border-r border-border text-[14px] font-medium ${on ? "bg-primary-tint text-text" : "bg-surface text-muted"}`}
                  style={{ width: w }}
                >
                  {letter}
                  {filtering ? (
                    <button
                      type="button"
                      data-filter-of={c}
                      aria-label={filter[c] ? sw.filterColumnOn(letter) : sw.filterColumn(letter)}
                      title={filter[c] ? sw.filterColumnOn(letter) : sw.filterColumn(letter)}
                      aria-haspopup="dialog"
                      aria-expanded={filterMenu?.col === c}
                      // The heading's own press selects the column; this button's press opens the menu only.
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => openFilter(c, e.currentTarget)}
                      className={`absolute right-1.5 top-1/2 inline-flex size-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded hover:bg-text/[0.08] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary ${filter[c] ? "text-primary" : "text-muted"}`}
                    >
                      {filter[c] ? <Funnel aria-hidden="true" className="size-4" fill="currentColor" /> : <ListFilter aria-hidden="true" className="size-4" />}
                    </button>
                  ) : null}
                  {canEdit ? (
                    <span
                      data-width-of={c}
                      aria-hidden="true"
                      className="absolute -right-1 top-0 z-10 h-full w-2 cursor-col-resize hover:bg-primary/40"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        drag.current = { kind: "width", col: c, startX: e.clientX, startWidth: w };
                      }}
                    />
                  ) : null}
                </div>
              );
            })}
          </div>
          {frozen ? drawRow(0, "relative bg-sheet") : null}
          </div>

          {rowsDrawn.map((r) => drawRow(r, "absolute left-0", topOf(r)))}

          {/* The cells selected, and the one the keyboard is on: on a kept row 1, and among the rows that scroll. */}
          {scrolledPick ? (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute z-[5] border-2 border-primary bg-primary/[0.08]"
              style={{ top: topOf(scrolledTop) - 1, left: areaLeft - 1, width: areaWidth, height: pickRows * ROW_H + 1 }}
            />
          ) : null}
          {frozenPick ? (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute z-[21] border-2 border-primary bg-primary/[0.08]"
              style={{ top: view.top + HEAD_H - 1, left: areaLeft - 1, width: areaWidth, height: ROW_H + 1 }}
            />
          ) : null}

          {/* The cells the selected chart draws, outlined as Excel outlines them. */}
          {chartCells ? (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute z-[6] border-2 border-dashed border-primary"
              style={{
                top: topOf(chartCells.top) - 1,
                left: ROW_HEAD_W + (lefts[chartCells.left] ?? 0) - 1,
                width: (lefts[chartCells.right + 1] ?? totalWidth) - (lefts[chartCells.left] ?? 0) + 1,
                height: ((layout.before[chartCells.bottom + 1] ?? 0) - (layout.before[chartCells.top] ?? 0)) * ROW_H + 1,
              }}
            />
          ) : null}

          <SheetCharts
            charts={placedCharts}
            selected={chartId}
            editable={canEdit}
            seen={{ top: view.top + HEAD_H + frozenH, left: view.left + ROW_HEAD_W, right: view.left + view.width }}
            onSelect={setChartId}
            onMove={onMoveChart}
            onResize={onResizeChart}
            onChange={onChangeChart}
            onRemove={onRemoveChart}
            onDone={doneWithChart}
            onUndo={undo}
            onRedo={redo}
          />

          {/* The box the keyboard types into: invisible over the cell selected until the person types. */}
          <input
            ref={cellBox}
            aria-label={`${activeAddress}${shownValue ? `, ${shownValue}` : ""}`}
            value={boxText}
            readOnly={!canEdit}
            maxLength={MAX_CELL_CHARS}
            spellCheck={false}
            autoComplete="off"
            onChange={(e) => {
              if (!canEdit) return;
              const text = e.target.value;
              setEditing((was) => (was ? { ...was, text } : { text, mode: "enter", from: "cell" }));
            }}
            onKeyDown={onCellKey}
            onCopy={(e) => onCopy(e, false)}
            onCut={(e) => onCopy(e, true)}
            onPaste={onPaste}
            onBlur={(e) => {
              if (e.relatedTarget === barBox.current) return;
              if (editing) finish(true, undefined, false);
            }}
            className={`absolute ${boxOnFrozen ? "z-[22]" : "z-[15]"} border-2 border-primary bg-sheet px-1.5 text-[15px] text-text outline-none ${editing ? "opacity-100" : "pointer-events-none opacity-0"}`}
            style={{ top: boxOnFrozen ? view.top + HEAD_H : topOf(active.row), left: ROW_HEAD_W + (lefts[active.col] ?? 0), width: boxWidth, height: ROW_H }}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <SheetTabs
          tabs={sheet.tabs}
          activeId={tab.id}
          canEdit={canEdit}
          onSelect={showTab}
          onAdd={onAddTab}
          onRename={onRenameTab}
          onDelete={onDeleteTab}
        />
        <div className="flex items-center gap-3 text-[15px] text-muted">
          <span>{sw.rowCount(tab.rows)}</span>
          {canEdit && tab.rows < MAX_ROWS ? (
            <button type="button" className={TOOL} onClick={() => apply(addRows(current.current, tab.id, ADD_ROWS))}>
              {sw.addRows(Math.min(ADD_ROWS, MAX_ROWS - tab.rows))}
            </button>
          ) : null}
        </div>
      </div>

      {menu && canEdit ? <LinesMenu area={area} lines={linesOffered(tab, area)} shownRows={partHidden ? rowsInView : undefined} at={menu} onAction={onLines} onClose={closeMenu} /> : null}
      {filterMenu && filtering ? (
        <FilterMenu
          key={`${tab.id}:${filterMenu.col}`}
          letter={columnName(filterMenu.col)}
          choices={choices}
          allowed={filter[filterMenu.col]}
          at={filterMenu}
          onApply={(allowed) => applyFilter(filterMenu.col, allowed)}
          onClose={closeFilterMenu}
        />
      ) : null}
      {/* Not drawn once editing has ended, so nothing is deleted after it. */}
      {deleteDialog}
    </div>
  );
}
