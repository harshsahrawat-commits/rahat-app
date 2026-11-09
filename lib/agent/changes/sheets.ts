/**
 * A change Rahat makes to the Rahat sheet the person is editing on screen
 * (the sheet plan, /mnt/project-files/step-4/sheet-plan.md, pull request 6):
 *
 * - edit_cells: "Put 19 in Diya's UT1", "Add a Total column", "Fill in the
 *   grades": cells of one tab typed into as the person would type them,
 *   each only while it still holds what Rahat read (lib/sheets/rahat.ts,
 *   changeCells), so a cell the person changed since is never written over.
 * - add_chart: "Make a bar chart of the marks": a chart of cells on one tab,
 *   beside them as Add chart puts it, drawn from the cells and redrawn when
 *   they change, as one the person adds.
 *
 * Both are saved at once as a new version under the person's own lock, as
 * edit_text's change to a document is (./documents.ts): they change no
 * record (a sheet is a copy, and changing it never changes a mark), so the
 * card is carried out as soon as Rahat proposes it, with Undo for 30
 * minutes (CardProposal.setAtOnce), and the page shows it at once as one
 * step Ctrl+Z takes back.
 *
 * Pure: the card in the browser draws from this, and ./sheets-run.ts
 * carries it out.
 */

import { z } from "zod";
import { CHART_TYPES, MAX_CHART_TITLE, type ChartType } from "@/lib/sheets/chart";
import { MAX_CELL_CHARS, MAX_TAB_NAME } from "@/lib/sheets/model";
import { CHANGE_CELLS_MAX } from "@/lib/sheets/rahat";
import { TITLE_MAX } from "@/lib/documents/rules";
import type { ChangeSpec } from "./spec";

export const EDIT_CELLS_TOOL = "edit_cells";
export const ADD_CHART_TOOL = "add_chart";

const tabId = z.string().regex(/^[a-z0-9-]{1,40}$/);

export const EditCells = z.object({
  /** The sheet open on the person's screen. */
  documentId: z.uuid(),
  /** Its name, for the card. */
  title: z.string().trim().min(1).max(TITLE_MAX),
  /** The tab the cells are on, and its name for the card. */
  tabId,
  tabName: z.string().trim().min(1).max(MAX_TAB_NAME),
  /** Each cell: its address, what Rahat types (empty to empty it), and what it held when Rahat read it (null for empty), checked again when it is carried out. */
  cells: z
    .array(
      z.object({
        cell: z.string().trim().min(2).max(8),
        typed: z.string().max(MAX_CELL_CHARS),
        was: z.string().max(MAX_CELL_CHARS).nullable(),
      }),
    )
    .min(1)
    .max(CHANGE_CELLS_MAX),
});
export type EditCells = z.infer<typeof EditCells>;

/** A cell's words on one short line, for the card. */
function short(text: string, room = 40): string {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length <= room ? line : `${line.slice(0, room - 1).trimEnd()}…`;
}

/** "Marks" or "Marks, Term 2 (copy)…": a name cut to fit a summary of 300 characters. */
function fit(title: string, room: number): string {
  const t = title.replace(/\s+/g, " ").trim();
  return t.length <= room ? t : `${t.slice(0, room - 1).trimEnd()}…`;
}

/** What "What Rahat did for you" and the card say once the cells are changed. */
export function cellsSummary(p: Pick<EditCells, "title">): string {
  return `Changed cells of ${fit(p.title, 300 - "Changed cells of ".length)}`;
}

/** The card's lines for the first few cells: "B2: 19 (was 18)", "D2: emptied". */
function cellLines(p: EditCells): string[] {
  const lines = p.cells.slice(0, 3).map((c) => {
    const now = c.typed.trim() ? short(c.typed) : "emptied";
    return c.was && c.was.trim() ? `${c.cell.toUpperCase()}: ${now} (was ${short(c.was)})` : `${c.cell.toUpperCase()}: ${now}`;
  });
  if (p.cells.length > 3) lines.push(`and ${p.cells.length - 3} more ${p.cells.length - 3 === 1 ? "cell" : "cells"}`);
  return lines;
}

export const editCellsChange: ChangeSpec<EditCells> = {
  tool: EDIT_CELLS_TOOL,
  title: "Change the sheet",
  schema: EditCells,
  lines: (p) => [
    p.title,
    `On the tab ${p.tabName}: ${p.cells.length === 1 ? "1 cell" : `${p.cells.length} cells`}`,
    ...cellLines(p),
    "Saved as a new version, on your page at once; the page's Undo takes it back too",
  ],
  fields: [],
};

export const AddChart = z.object({
  documentId: z.uuid(),
  title: z.string().trim().min(1).max(TITLE_MAX),
  tabId,
  tabName: z.string().trim().min(1).max(MAX_TAB_NAME),
  type: z.enum(CHART_TYPES),
  /** The cells it draws, on that tab: "A1:C7". */
  range: z.string().trim().min(2).max(13),
  /** The chart's own title; null for none. */
  chartTitle: z.string().trim().min(1).max(MAX_CHART_TITLE).nullable(),
});
export type AddChart = z.infer<typeof AddChart>;

const TYPE_WORDS: Record<ChartType, string> = { column: "column", bar: "bar", line: "line", pie: "pie" };

/** What "What Rahat did for you" and the card say once the chart is added. */
export function chartSummary(p: Pick<AddChart, "title" | "type">): string {
  const lead = `Added a ${TYPE_WORDS[p.type]} chart to `;
  return `${lead}${fit(p.title, 300 - lead.length)}`;
}

export const addChartChange: ChangeSpec<AddChart> = {
  tool: ADD_CHART_TOOL,
  title: "Add a chart",
  schema: AddChart,
  lines: (p) =>
    [
      p.title,
      `A ${TYPE_WORDS[p.type]} chart of ${p.range.toUpperCase()} on the tab ${p.tabName}`,
      p.chartTitle ? `Titled "${short(p.chartTitle, 80)}"` : null,
      "Saved as a new version, on your page at once; the page's Undo takes it back too",
    ].filter((l): l is string => l !== null),
  fields: [],
};
