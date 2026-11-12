/**
 * Rahat's changes to the Rahat sheet open on the person's screen (the sheet
 * plan, /mnt/project-files/step-4/sheet-plan.md, pull request 6; read_file
 * and create_file read and make sheets in ./documents.ts):
 *
 * - edit_cells: "Put 19 in Diya's UT1", "Add a Total column", "Fill in the
 *   grades": cells of one tab typed into as the person would type them.
 * - add_chart: "Make a bar chart of the marks": a chart of cells on one tab,
 *   beside them as the page's Add chart puts it.
 *
 * Both follow edit_text's settled rules (docs/documents-plan.md, "The
 * helper's four document tools"): only the sheet open on screen, only while
 * the person holds its lock, made at once and saved as a new version with
 * Undo for 30 minutes (../changes/sheets.ts), and shown on the page at once
 * as one step Ctrl+Z takes back. A cell is typed into only while it still
 * holds what Rahat read (lib/sheets/rahat.ts, changeCells), so a cell the
 * person changed after Rahat read it is never written over. A sheet is a
 * copy: changing it never changes a mark, which only the marks tools do.
 *
 * The reads are handed in, so the tests run without a database.
 */

import { z } from "zod";
import { CHART_TYPES, MAX_CHART_TITLE, type ChartType } from "@/lib/sheets/chart";
import { MAX_CELL_CHARS, MAX_TAB_NAME, checkSheet, type Sheet } from "@/lib/sheets/model";
import { CHANGE_CELLS_MAX, changeCells, findTab, placeChart, type ChangeRefusal } from "@/lib/sheets/rahat";
import { CARD_WAITING } from "../cards";
import { ADD_CHART_TOOL, AddChart, addChartChange, EDIT_CELLS_TOOL, EditCells, editCellsChange } from "../changes/sheets";
import type { StaffToolContext } from "./context";
import { documentOnScreen, REAL_DOCUMENT_READS, type DocumentReads } from "./documents";
import type { AnyRahatTool, RahatTool } from "./shape";

type EditCellsInput = { tab: string | null; cells: { cell: string; typed: string; was: string | null }[] };
type AddChartInput = { tab: string | null; type: ChartType; cells: string; title: string | null };

/** What the model is told when cells could not be changed as asked. */
const CELLS_NOT_CHANGED: Record<ChangeRefusal, (cells: string[]) => string> = {
  outside: (c) => `"${c[0] ?? ""}" is not a cell Rahat can write to: name cells like B4, inside A1 to AZ1000.`,
  twice: (c) => `${c[0] ?? "A cell"} is named twice. Name each cell once.`,
  too_long: (c) => `What goes into ${c[0] ?? "the cell"} is longer than a cell holds (${MAX_CELL_CHARS.toLocaleString("en-IN")} characters, and 2,000 for a formula).`,
  changed: (c) =>
    `${c.slice(0, 10).join(", ")}${c.length > 10 ? ` and ${c.length - 10} more` : ""} no longer hold what you gave as was: the person may have typed in them. Read the sheet again with read_file, then make the change.`,
};

/** The sheet open on screen, as the person may change it now, or what the model is told instead. */
async function sheetOnScreen(
  ctx: StaffToolContext,
  reads: DocumentReads,
): Promise<{ ok: true; id: string; title: string; sheet: Sheet } | { ok: false; output: unknown; line: string }> {
  const id = documentOnScreen(ctx);
  if (!id) {
    return {
      ok: false,
      output: { notProposed: "You change only the sheet open on the person's screen, while they edit it. Ask them to open it and press Edit, or offer to make a new sheet with create_file." },
      line: "No sheet on screen",
    };
  }
  const view = await reads.document(ctx, id);
  if (!view || view.deletedAt) return { ok: false, output: { notProposed: "The person cannot open the sheet on their screen any more." }, line: "Can't open it" };
  if (view.kind === "document") return { ok: false, output: { notProposed: "The document on screen is not a sheet: change its words with edit_text." }, line: "Not a sheet" };
  if (view.kind === "slides") return { ok: false, output: { notProposed: "The file on screen is a presentation, not a sheet. The person changes its slides on its page." }, line: "Not a sheet" };
  if (view.kind !== "sheet") return { ok: false, output: { notProposed: "An uploaded file is not changed in Rahat. Offer to make a Rahat sheet from its rows with create_file." }, line: "An uploaded file" };
  if (view.access === "view") return { ok: false, output: { notProposed: "The person may only read this sheet, so it is not changed." }, line: "Only for reading" };
  if (!view.lock?.byMe) {
    const who = view.lock ? `${view.lock.name} is editing it now, so it is not changed.` : "The person is not editing it now. Ask them to press Edit on the page, then ask again.";
    return { ok: false, output: { notProposed: who }, line: "Not being edited" };
  }
  const checked = checkSheet(view.body);
  if (!checked.ok) return { ok: false, output: { notProposed: "Rahat couldn't read this sheet's cells." }, line: "Couldn't read it" };
  return { ok: true, id, title: view.title, sheet: checked.sheet };
}

/** The tab the model named, or what it is told: which tab, when the sheet has several. */
function whichTab(sheet: Sheet, asked: string | null): { ok: true; tabId: string; name: string } | { ok: false; output: unknown; line: string } {
  const found = findTab(sheet, asked);
  if (found.ok) return { ok: true, tabId: found.tab.id, name: found.tab.name };
  return {
    ok: false,
    output: {
      notProposed: found.why === "which" ? "The sheet has more than one tab. Name the tab, as read_file gave it." : `No tab called "${asked}" in the sheet. Name one of its tabs.`,
      tabs: found.tabs,
    },
    line: "Which tab?",
  };
}

export function sheetTools(ctx: StaffToolContext, reads: DocumentReads = REAL_DOCUMENT_READS): AnyRahatTool[] {
  const editCells: RahatTool<EditCellsInput> = {
    name: EDIT_CELLS_TOOL,
    does: "draft",
    description: `Types into cells of the Rahat sheet open on the person's screen, while they are editing it, as the person would type them: a number, words, a date written day first like 15/11/2026, a per cent like 85%, a formula in Excel's spelling starting with = (as create_file says), or nothing to empty a cell. Use it when the person asks you to fill in, correct, add to or work out cells of the sheet they are working on: "put 19 in Diya's UT1", "add a Total column", "fill in the grades". Read the sheet with read_file first; give each cell's address (B4) and, as was, what it held when you read it (what was typed in it, as read_file gave it), or null for a cell that was empty, so cells the person changed since are never written over. Up to ${CHANGE_CELLS_MAX} cells of one tab per call; a cell's look (bold, its number format) stays as it is. Put in only what the person gave, a tool read, or a formula works out, never a mark or name you made up. It is saved at once as a new version and shows on their page at once, with Undo on its card for 30 minutes (the page's own Undo, Ctrl+Z or ⌘Z on a Mac, takes it back too); its result gives what the changed cells show now, an error such as #NAME? included, to tell the person. Only the sheet open on screen, never another; changing a sheet never changes a mark in Rahat's records. Never share, send or delete it.`,
    input: z.object({
      tab: z.string().trim().min(1).max(MAX_TAB_NAME).nullable().describe("The tab's name or id, as read_file gave it; null only when the sheet has one tab"),
      cells: z
        .array(
          z.object({
            cell: z.string().trim().min(2).max(8).describe("The cell's address, like B4"),
            typed: z.string().max(MAX_CELL_CHARS).describe("What to type into it; empty to empty it"),
            was: z.string().max(MAX_CELL_CHARS).nullable().describe("What it held when you read it, as read_file gave it; null when it was empty"),
          }),
        )
        .min(1)
        .max(CHANGE_CELLS_MAX),
    }),
    async run(input) {
      const open = await sheetOnScreen(ctx, reads);
      if (!open.ok) return { output: open.output, line: open.line };
      const tab = whichTab(open.sheet, input.tab);
      if (!tab.ok) return { output: tab.output, line: tab.line };
      const changed = changeCells(open.sheet, tab.tabId, input.cells);
      if (!changed.ok) return { output: { notProposed: CELLS_NOT_CHANGED[changed.why](changed.cells) }, line: changed.why === "changed" ? "Cells changed since" : "Couldn't change them" };
      const proposal: EditCells = {
        documentId: open.id,
        title: open.title,
        tabId: tab.tabId,
        tabName: tab.name,
        // Checked again when it is carried out: each cell as Rahat read it.
        cells: input.cells.map((c) => ({ cell: c.cell.trim().replace(/\$/g, "").toUpperCase(), typed: c.typed, was: c.was })),
      };
      return {
        // Made at once, so the socket replaces this with what came of it, and what the cells show now.
        output: { waiting: CARD_WAITING },
        line: "Cells to change",
        card: { tool: EDIT_CELLS_TOOL, title: editCellsChange.title, proposal, cannotUndo: false, setAtOnce: true },
      };
    },
  };

  const addChart: RahatTool<AddChartInput> = {
    name: ADD_CHART_TOOL,
    does: "draft",
    description:
      "Adds a chart to the Rahat sheet open on the person's screen, while they are editing it: a column, bar, line or pie chart of cells on one tab, drawn by Rahat from the cells and redrawn when they change, sitting beside them; the person can drag it and change its size. Use it when the person asks for a chart or graph of the sheet's cells. Read the sheet with read_file first and give the cells as an area like A1:C7, best with names in the first column and headings in the first row; a pie draws one column of numbers. Give a short title, or null. It is saved at once as a new version and shows on their page at once, with Undo on its card for 30 minutes (the page's own Undo takes it back too). Only the sheet open on screen, never another; for a new sheet with a chart, use create_file.",
    input: z.object({
      tab: z.string().trim().min(1).max(MAX_TAB_NAME).nullable().describe("The tab's name or id, as read_file gave it; null only when the sheet has one tab"),
      type: z.enum(CHART_TYPES).describe("column, bar, line or pie"),
      cells: z.string().trim().min(2).max(13).describe("The cells it draws, like A1:C7"),
      title: z.string().trim().min(1).max(MAX_CHART_TITLE).nullable().describe("The chart's title; null for none"),
    }),
    async run(input) {
      const open = await sheetOnScreen(ctx, reads);
      if (!open.ok) return { output: open.output, line: open.line };
      const tab = whichTab(open.sheet, input.tab);
      if (!tab.ok) return { output: tab.output, line: tab.line };
      const placed = placeChart(open.sheet, tab.tabId, input.type, input.cells, input.title);
      if (!placed.ok) {
        const why =
          placed.why === "full"
            ? "That tab holds its ten charts already. The person can delete one on the page first."
            : placed.why === "numbers"
              ? "Those cells hold no numbers to draw. Choose cells with numbers, such as children's names and their marks."
              : `Write the cells as an area inside the tab ${tab.name}, like A1:C7.`;
        return { output: { notProposed: why }, line: "Couldn't add the chart" };
      }
      const proposal: AddChart = {
        documentId: open.id,
        title: open.title,
        tabId: tab.tabId,
        tabName: tab.name,
        type: input.type,
        range: placed.chart.range,
        chartTitle: placed.chart.title ?? null,
      };
      return {
        output: { waiting: CARD_WAITING },
        line: "Chart to add",
        card: { tool: ADD_CHART_TOOL, title: addChartChange.title, proposal, cannotUndo: false, setAtOnce: true },
      };
    },
  };

  return [addChart, editCells];
}
