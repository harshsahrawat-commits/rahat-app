/**
 * The server's half of a change Rahat makes to the sheet the person is
 * editing (./sheets.ts holds the cards' pure half): cells typed in
 * (edit_cells) or a chart added (add_chart), and Undo of each.
 *
 * Each is made to the sheet's newest saved version, read again as the
 * person when the card is carried out, and saved as the next one by the
 * Workspace's own save, saveWorkspaceDocument(), which the database lets
 * through only under the lock the person holds and only on the version it
 * was made to, exactly as edit_text's change to a document is
 * (./documents-run.ts). A cell is typed into only while it still holds
 * what Rahat read (lib/sheets/rahat.ts, changeCells), so the person's own
 * typing since is never written over. The page shows the new version as one
 * step Ctrl+Z takes back (lib/documents/rahat-writes.ts). Undo, for 30
 * minutes, saves the sheet as it was as a newer version again, while
 * Rahat's is still the newest and the person still editing.
 *
 * The actions are handed in, so the tests run without a database.
 */

import { checkSheet, type Sheet } from "@/lib/sheets/model";
import { changeCells, placeChart, shownCells, type ChangeRefusal } from "@/lib/sheets/rahat";
import type { ChangeContext, ChangeRuntime, Carried } from "./carry-out";
import { REAL_EDIT, undoPageSave, type EditTextActions } from "./documents-run";
import { AddChart, cellsSummary, chartSummary, EditCells } from "./sheets";

/** What the person reads on the card when the change could not be made. */
export const SHEET_REFUSED: Record<ChangeRefusal | "not_editing" | "gone" | "tab_gone" | "cells" | "numbers" | "full", string> = {
  not_editing: "You are not editing this sheet now. Press Edit on its page, then ask Rahat again.",
  gone: "Rahat can't open this sheet any more.",
  tab_gone: "That tab is no longer in the sheet, so Rahat left it as it is.",
  changed: "Some of those cells changed after Rahat read them, so Rahat left the sheet as it is.",
  outside: "Rahat couldn't tell which cells to change.",
  twice: "Rahat couldn't tell which cells to change.",
  too_long: "Those words are longer than a cell holds.",
  cells: "Those cells are not in the sheet any more.",
  numbers: "Those cells hold no numbers to draw now.",
  full: "That tab holds its ten charts already.",
};

/** The newest saved version of the sheet, while the person holds its lock, or the card's refusal. */
async function openSheet(actions: EditTextActions, ctx: ChangeContext, documentId: string): Promise<{ ok: true; versionNo: number; sheet: Sheet } | Extract<Carried, { ok: false }>> {
  const now = await actions.open(ctx.db, documentId);
  if (!now || now.deletedAt !== null || now.kind !== "sheet") return { ok: false, reason: "gone", words: SHEET_REFUSED.gone };
  if (!now.editing) return { ok: false, reason: "not_editing", words: SHEET_REFUSED.not_editing };
  const checked = checkSheet(now.body);
  if (!checked.ok) return { ok: false, reason: "gone", words: SHEET_REFUSED.gone };
  return { ok: true, versionNo: now.versionNo, sheet: checked.sheet };
}

/** The changed sheet saved as the next version, on the version it was made to. */
async function saveNext(actions: EditTextActions, ctx: ChangeContext, documentId: string, versionNo: number, sheet: Sheet): Promise<{ ok: true; versionNo: number } | Extract<Carried, { ok: false }>> {
  const saved = await actions.save(ctx.slug, { documentId, seenVersion: versionNo, body: sheet, name: null });
  return saved.ok ? { ok: true, versionNo: saved.value } : { ok: false, reason: saved.reason ?? "refused", words: saved.error };
}

export function editCellsRuntime(actions: EditTextActions = REAL_EDIT): ChangeRuntime {
  return {
    async carryOut(final, ctx) {
      const p = EditCells.safeParse(final);
      if (!p.success) return { ok: false, reason: "not_valid", words: "The change was not right." };
      const e = p.data;
      const open = await openSheet(actions, ctx, e.documentId);
      if (!open.ok) return open;
      if (!open.sheet.tabs.some((t) => t.id === e.tabId)) return { ok: false, reason: "tab_gone", words: SHEET_REFUSED.tab_gone };
      const changed = changeCells(open.sheet, e.tabId, e.cells);
      if (!changed.ok) return { ok: false, reason: changed.why, words: SHEET_REFUSED[changed.why] };
      const saved = await saveNext(actions, ctx, e.documentId, open.versionNo, changed.sheet);
      if (!saved.ok) return saved;
      return {
        ok: true,
        summary: cellsSummary(e),
        before: { versionNo: open.versionNo },
        after: { documentId: e.documentId, versionNo: saved.versionNo },
        undoWith: { documentId: e.documentId, restore: open.versionNo, made: saved.versionNo },
        // What the cells show now, so Rahat can tell the person (an error such as #NAME? included).
        told: { documentId: e.documentId, versionNo: saved.versionNo, tab: e.tabName, cellsNow: shownCells(changed.sheet, e.tabId, changed.cells), where: "On the person's page now." },
      };
    },
    undo: (change, ctx) => undoPageSave(actions, change, ctx, "sheet"),
  };
}

export function addChartRuntime(actions: EditTextActions = REAL_EDIT): ChangeRuntime {
  return {
    async carryOut(final, ctx) {
      const p = AddChart.safeParse(final);
      if (!p.success) return { ok: false, reason: "not_valid", words: "The chart was not right." };
      const c = p.data;
      const open = await openSheet(actions, ctx, c.documentId);
      if (!open.ok) return open;
      if (!open.sheet.tabs.some((t) => t.id === c.tabId)) return { ok: false, reason: "tab_gone", words: SHEET_REFUSED.tab_gone };
      const placed = placeChart(open.sheet, c.tabId, c.type, c.range, c.chartTitle);
      if (!placed.ok) return { ok: false, reason: placed.why, words: SHEET_REFUSED[placed.why] };
      const saved = await saveNext(actions, ctx, c.documentId, open.versionNo, placed.sheet);
      if (!saved.ok) return saved;
      return {
        ok: true,
        summary: chartSummary(c),
        before: { versionNo: open.versionNo },
        after: { documentId: c.documentId, versionNo: saved.versionNo, chartId: placed.chart.id },
        undoWith: { documentId: c.documentId, restore: open.versionNo, made: saved.versionNo },
        told: { documentId: c.documentId, versionNo: saved.versionNo, tab: c.tabName, chart: { id: placed.chart.id, type: placed.chart.type, cells: placed.chart.range, title: placed.chart.title ?? null }, where: "On the person's page now, beside its cells; they can drag it and change its size." },
      };
    },
    undo: (change, ctx) => undoPageSave(actions, change, ctx, "sheet"),
  };
}
