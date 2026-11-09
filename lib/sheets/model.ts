/**
 * A Rahat sheet as it is saved: Rahat's own JSON, never a spreadsheet
 * library's (docs/documents-plan.md, decision 3, applied to the sheet by the
 * sheet plan, /mnt/project-files/step-4/sheet-plan.md). One version of a
 * sheet is one `document_versions.body`, like a Rahat document's, and every
 * save is checked here first (checkSheet) before the database keeps it.
 *
 *   { type: "sheet", version: 1, tabs: [{ id, name, rows, cols, cells: { B4: { v | f, s? } }, widths, freeze, charts }] }
 *
 * A tab's cells are kept by address ("B4"), only the ones that hold
 * something. A cell holds a value (a number, words, TRUE or FALSE) or a
 * formula in Excel's spelling ("=SUM(C2:C41)"), and may have a look (bold,
 * alignment, a number format: ./format.ts), which an empty cell can have
 * too, as in Excel; a formula's result is worked
 * out each time the sheet opens (./calc.ts), never saved, so it can never be
 * out of date. A tab may hold charts drawn from its cells (./chart.ts): their
 * kind, cells, title and place, never what they show. Limits: 10 tabs, 1,000 rows and 52 columns (A to AZ) a tab,
 * 5,000 characters a cell, 2,000 a formula, 10 charts a tab; the database refuses a version
 * larger than 2 MB.
 *
 * Pure: the sheet page and Rahat's server check a sheet the same way.
 */

import { z } from "zod";
import { MAX_COLS, MAX_ROWS, parseAreaName, parseCellName } from "./address";
import { CHART_MAX_H, CHART_MAX_OFFSET, CHART_MAX_W, CHART_MIN_H, CHART_MIN_W, CHART_TYPES, MAX_CHART_TITLE, MAX_CHARTS } from "./chart";
import { ALIGNMENTS, NUMBER_FORMATS } from "./format";
import { MAX_FORMULA_CHARS } from "./formula";

export const MAX_TABS = 10;
export const MAX_CELL_CHARS = 5000;
/** A tab's name: one to 31 characters, none of the seven Excel refuses. */
export const MAX_TAB_NAME = 31;
const TAB_NAME_REFUSED = /[\\/?*[\]:]/;
/** A column's width on screen, in pixels. */
export const MIN_WIDTH = 24;
export const MAX_WIDTH = 600;
export const DEFAULT_WIDTH = 100;
/** A new tab's grid: 100 rows and 26 columns (A to Z), grown as the person needs. */
export const NEW_TAB_ROWS = 100;
export const NEW_TAB_COLS = 26;

/** A cell's look (./format.ts): kept only when it differs from the usual. */
const styleSchema = z
  .object({
    b: z.literal(true).optional(),
    al: z.enum(ALIGNMENTS).optional(),
    nf: z.enum(NUMBER_FORMATS).optional(),
  })
  .strict()
  .refine((s) => Object.keys(s).length > 0, "a style holds something");

const cellSchema = z
  .object({
    /** What the person typed, unless it is a formula. */
    v: z.union([z.number().refine(Number.isFinite), z.string().max(MAX_CELL_CHARS), z.boolean()]).optional(),
    /** A formula, with its leading "=". */
    f: z
      .string()
      .min(2)
      .max(MAX_FORMULA_CHARS)
      .refine((f) => f.startsWith("="))
      .optional(),
    /** How it looks. A cell can be formatted before anything is typed into it, as in Excel. */
    s: styleSchema.optional(),
  })
  .strict()
  .refine(
    (c) => (c.v === undefined) !== (c.f === undefined) || (c.v === undefined && c.f === undefined && c.s !== undefined),
    "a cell holds a value or a formula, or only its look",
  );

export type Cell = z.infer<typeof cellSchema>;

/** A chart on a tab (./chart.ts): its kind, its cells on this tab, a title, and its top-left cell, offset and size in pixels. */
const chartSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]{1,40}$/),
    type: z.enum(CHART_TYPES),
    // Two cell names, up to "AZ1000:AZ1000".
    range: z.string().max(13),
    title: z.string().min(1).max(MAX_CHART_TITLE).optional(),
    row: z.number().int().min(0),
    col: z.number().int().min(0),
    dx: z.number().int().min(0).max(CHART_MAX_OFFSET),
    dy: z.number().int().min(0).max(CHART_MAX_OFFSET),
    w: z.number().int().min(CHART_MIN_W).max(CHART_MAX_W),
    h: z.number().int().min(CHART_MIN_H).max(CHART_MAX_H),
  })
  .strict();

const tabSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]{1,40}$/),
    name: z
      .string()
      .min(1)
      .max(MAX_TAB_NAME)
      .refine((n) => n === n.trim() && !TAB_NAME_REFUSED.test(n) && !n.startsWith("'") && !n.endsWith("'")),
    rows: z.number().int().min(1).max(MAX_ROWS),
    cols: z.number().int().min(1).max(MAX_COLS),
    cells: z.record(z.string(), cellSchema),
    /** Columns given their own width, by letter ("B": 180). */
    widths: z.record(z.string(), z.number().int().min(MIN_WIDTH).max(MAX_WIDTH)).optional(),
    /** How many rows stay in view at the top while the rest scroll: 0, or 1 to keep the heading row in view. */
    freeze: z.number().int().min(0).max(1).optional(),
    /** Charts drawn from the tab's cells, sitting on its grid. */
    charts: z.array(chartSchema).min(1).max(MAX_CHARTS).optional(),
  })
  .strict();

export type Tab = z.infer<typeof tabSchema>;

const sheetSchema = z
  .object({
    type: z.literal("sheet"),
    version: z.literal(1),
    tabs: z.array(tabSchema).min(1).max(MAX_TABS),
  })
  .strict();

export type Sheet = z.infer<typeof sheetSchema>;

export type SheetProblem = "shape" | "tab_names" | "outside" | "widths" | "charts";

/** A saved or about-to-be-saved sheet, checked; what is wrong with it otherwise. */
export function checkSheet(body: unknown): { ok: true; sheet: Sheet } | { ok: false; problem: SheetProblem } {
  const parsed = sheetSchema.safeParse(body);
  if (!parsed.success) return { ok: false, problem: "shape" };
  const sheet = parsed.data;
  const names = new Set<string>();
  const ids = new Set<string>();
  for (const tab of sheet.tabs) {
    const key = tab.name.toLowerCase();
    if (names.has(key) || ids.has(tab.id)) return { ok: false, problem: "tab_names" };
    names.add(key);
    ids.add(tab.id);
    for (const address of Object.keys(tab.cells)) {
      const place = parseCellName(address);
      // Addresses are kept in capitals, inside the tab's own grid.
      if (!place || address !== address.toUpperCase() || place.row >= tab.rows || place.col >= tab.cols) {
        return { ok: false, problem: "outside" };
      }
    }
    for (const letter of Object.keys(tab.widths ?? {})) {
      if (!/^[A-Z]{1,2}$/.test(letter) || !parseCellName(`${letter}1`)) return { ok: false, problem: "widths" };
    }
    // A chart draws from cells of its own tab, written in capitals, and sits on its grid; each has its own id.
    const chartIds = new Set<string>();
    for (const chart of tab.charts ?? []) {
      const area = parseAreaName(chart.range);
      if (
        !area ||
        chart.range !== chart.range.toUpperCase() ||
        area.bottom >= tab.rows ||
        area.right >= tab.cols ||
        chart.row >= tab.rows ||
        chart.col >= tab.cols ||
        chartIds.has(chart.id)
      ) {
        return { ok: false, problem: "charts" };
      }
      chartIds.add(chart.id);
    }
  }
  return { ok: true, sheet };
}

/** A new tab's id: short, random, and only letters, digits and dashes. */
export function newTabId(): string {
  return globalThis.crypto.randomUUID().slice(0, 8);
}

/** The sheet a person gets from New sheet: one empty tab called "Sheet 1". */
export function emptySheet(tabId: string = newTabId()): Sheet {
  return {
    type: "sheet",
    version: 1,
    tabs: [{ id: tabId, name: "Sheet 1", rows: NEW_TAB_ROWS, cols: NEW_TAB_COLS, cells: {} }],
  };
}

/** The name for another tab: "Sheet 2", "Sheet 3"..., the first one not taken. */
export function nextTabName(sheet: Sheet): string {
  const taken = new Set(sheet.tabs.map((t) => t.name.toLowerCase()));
  for (let n = sheet.tabs.length + 1; ; n += 1) {
    const name = `Sheet ${n}`;
    if (!taken.has(name.toLowerCase())) return name;
  }
}

/** Whether a name can be a tab's: allowed characters and length, and not another tab's. */
export function tabNameProblem(sheet: Sheet, name: string, exceptTabId?: string): "empty" | "long" | "characters" | "taken" | null {
  const n = name.trim();
  if (n === "") return "empty";
  if (n.length > MAX_TAB_NAME) return "long";
  if (TAB_NAME_REFUSED.test(n) || n.startsWith("'") || n.endsWith("'")) return "characters";
  if (sheet.tabs.some((t) => t.id !== exceptTabId && t.name.toLowerCase() === n.toLowerCase())) return "taken";
  return null;
}

/** Whether a cell holds a value or a formula, not only a look. */
export function holdsContent(cell: Cell | undefined): boolean {
  return cell !== undefined && (cell.v !== undefined || cell.f !== undefined);
}
