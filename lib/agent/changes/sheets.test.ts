import { describe, expect, it, vi } from "vitest";
import type { ServerSupabase } from "../tools/context";
import type { EditTextActions } from "./documents-run";
import { addChartChange, cellsSummary, chartSummary, editCellsChange, type AddChart, type EditCells } from "./sheets";
import { addChartRuntime, editCellsRuntime, SHEET_REFUSED } from "./sheets-run";

// The real actions sit behind the secret key's server-only module; the tests hand theirs in.
vi.mock("server-only", () => ({}));

const DOC = "dddddddd-0000-4000-8000-0000000000e1";
const db = {} as ServerSupabase;
const ctx = { slug: "dev-school", db, cardId: "cccccccc-0000-4000-8000-0000000000c1" };

const SHEET = {
  type: "sheet",
  version: 1,
  tabs: [
    {
      id: "t1",
      name: "Marks",
      rows: 20,
      cols: 10,
      cells: { A1: { v: "Name", s: { b: true } }, B1: { v: "UT1", s: { b: true } }, A2: { v: "Aarav" }, B2: { v: 18 }, A3: { v: "Diya" }, B3: { v: 20 } },
    },
  ],
};

const CELLS: EditCells = {
  documentId: DOC,
  title: "Unit Test 2, 4-A",
  tabId: "t1",
  tabName: "Marks",
  cells: [
    { cell: "B2", typed: "19", was: "18" },
    { cell: "C1", typed: "Total", was: null },
    { cell: "C2", typed: "=B2*5", was: null },
    { cell: "A3", typed: "", was: "Diya" },
  ],
};

const CHART: AddChart = { documentId: DOC, title: "Unit Test 2, 4-A", tabId: "t1", tabName: "Marks", type: "bar", range: "A1:B3", chartTitle: "Unit Test 2" };

describe("a change to the sheet on screen, on its card", () => {
  it("reads which sheet, which tab, the first cells and how many more", () => {
    expect(editCellsChange.lines(CELLS)).toEqual([
      "Unit Test 2, 4-A",
      "On the tab Marks: 4 cells",
      "B2: 19 (was 18)",
      "C1: Total",
      "C2: =B2*5",
      "and 1 more cell",
      "Saved as a new version, on your page at once; the page's Undo takes it back too",
    ]);
    expect(editCellsChange.lines({ ...CELLS, cells: [CELLS.cells[3]!] }).slice(1, 3)).toEqual(["On the tab Marks: 1 cell", "A3: emptied (was Diya)"]);
    expect(cellsSummary(CELLS)).toBe("Changed cells of Unit Test 2, 4-A");
  });

  it("reads a chart's kind, cells, tab and title", () => {
    expect(addChartChange.lines(CHART)).toEqual([
      "Unit Test 2, 4-A",
      "A bar chart of A1:B3 on the tab Marks",
      'Titled "Unit Test 2"',
      "Saved as a new version, on your page at once; the page's Undo takes it back too",
    ]);
    expect(addChartChange.lines({ ...CHART, chartTitle: null })).toHaveLength(3);
    expect(chartSummary(CHART)).toBe("Added a bar chart to Unit Test 2, 4-A");
    expect(chartSummary({ ...CHART, title: "x".repeat(400) }).length).toBeLessThanOrEqual(300);
  });

  it("refuses a card with no cells, too many, or a chart of another kind", () => {
    expect(editCellsChange.schema.safeParse(CELLS).success).toBe(true);
    expect(editCellsChange.schema.safeParse({ ...CELLS, cells: [] }).success).toBe(false);
    expect(editCellsChange.schema.safeParse({ ...CELLS, cells: Array.from({ length: 501 }, (_, i) => ({ cell: `A${i + 1}`, typed: "1", was: null })) }).success).toBe(false);
    expect(addChartChange.schema.safeParse(CHART).success).toBe(true);
    expect(addChartChange.schema.safeParse({ ...CHART, type: "scatter" }).success).toBe(false);
  });
});

function edits(over: Partial<EditTextActions> = {}) {
  return {
    open: vi.fn(async () => ({ versionNo: 7, body: SHEET, kind: "sheet", deletedAt: null, editing: true })),
    version: vi.fn(async () => SHEET),
    save: vi.fn(async () => ({ ok: true as const, value: 8 })),
    ...over,
  } as unknown as EditTextActions & { open: ReturnType<typeof vi.fn>; version: ReturnType<typeof vi.fn>; save: ReturnType<typeof vi.fn> };
}

describe("typing the cells in", () => {
  it("types them into the newest version and saves it as the next one under the person's lock, telling Rahat what they show", async () => {
    const a = edits();
    const done = await editCellsRuntime(a).carryOut(CELLS, ctx);
    expect(a.open).toHaveBeenCalledWith(db, DOC);
    const [slug, input] = a.save.mock.calls[0]!;
    expect(slug).toBe("dev-school");
    expect(input).toMatchObject({ documentId: DOC, seenVersion: 7, name: null });
    expect(input.body.tabs[0].cells).toMatchObject({ B2: { v: 19 }, C1: { v: "Total" }, C2: { f: "=B2*5" }, A1: { v: "Name", s: { b: true } } });
    expect(input.body.tabs[0].cells.A3).toBeUndefined();
    expect(done).toEqual({
      ok: true,
      summary: "Changed cells of Unit Test 2, 4-A",
      before: { versionNo: 7 },
      after: { documentId: DOC, versionNo: 8 },
      undoWith: { documentId: DOC, restore: 7, made: 8 },
      told: {
        documentId: DOC,
        versionNo: 8,
        tab: "Marks",
        cellsNow: [
          { cell: "B2", shows: "19" },
          { cell: "C1", shows: "Total" },
          { cell: "C2", shows: "95" },
          { cell: "A3", shows: "" },
        ],
        where: "On the person's page now.",
      },
    });
  });

  it("changes nothing when the person stopped editing, a cell changed since, the tab went, or the save was refused", async () => {
    const notEditing = edits({ open: vi.fn(async () => ({ versionNo: 7, body: SHEET, kind: "sheet", deletedAt: null, editing: false })) });
    expect(await editCellsRuntime(notEditing).carryOut(CELLS, ctx)).toEqual({ ok: false, reason: "not_editing", words: SHEET_REFUSED.not_editing });
    const typed = { ...SHEET, tabs: [{ ...SHEET.tabs[0]!, cells: { ...SHEET.tabs[0]!.cells, B2: { v: 17 } } }] };
    const since = edits({ open: vi.fn(async () => ({ versionNo: 8, body: typed, kind: "sheet", deletedAt: null, editing: true })) });
    expect(await editCellsRuntime(since).carryOut(CELLS, ctx)).toEqual({ ok: false, reason: "changed", words: SHEET_REFUSED.changed });
    const renamed = edits({ open: vi.fn(async () => ({ versionNo: 8, body: { ...SHEET, tabs: [{ ...SHEET.tabs[0]!, id: "t9" }] }, kind: "sheet", deletedAt: null, editing: true })) });
    expect(await editCellsRuntime(renamed).carryOut(CELLS, ctx)).toEqual({ ok: false, reason: "tab_gone", words: SHEET_REFUSED.tab_gone });
    const doc = edits({ open: vi.fn(async () => ({ versionNo: 7, body: { type: "doc", content: [] }, kind: "document", deletedAt: null, editing: true })) });
    expect(await editCellsRuntime(doc).carryOut(CELLS, ctx)).toEqual({ ok: false, reason: "gone", words: SHEET_REFUSED.gone });
    const stale = edits({ save: vi.fn(async () => ({ ok: false as const, error: "Someone saved this document after you opened it.", reason: "stale" as const })) });
    expect(await editCellsRuntime(stale).carryOut(CELLS, ctx)).toEqual({ ok: false, reason: "stale", words: "Someone saved this document after you opened it." });
    for (const a of [notEditing, since, renamed, doc]) expect(a.save).not.toHaveBeenCalled();
    expect(await editCellsRuntime(edits()).carryOut({ ...CELLS, cells: [] }, ctx)).toMatchObject({ ok: false, reason: "not_valid" });
  });
});

describe("adding the chart", () => {
  it("adds it beside its cells in the newest version and saves it as the next one", async () => {
    const a = edits();
    const done = await addChartRuntime(a).carryOut(CHART, ctx);
    const [, input] = a.save.mock.calls[0]!;
    expect(input.body.tabs[0].charts).toEqual([{ id: expect.stringMatching(/^[a-z0-9-]+$/), type: "bar", range: "A1:B3", title: "Unit Test 2", row: 0, col: 3, dx: 0, dy: 0, w: 480, h: 300 }]);
    expect(done).toMatchObject({
      ok: true,
      summary: "Added a bar chart to Unit Test 2, 4-A",
      undoWith: { documentId: DOC, restore: 7, made: 8 },
      told: { tab: "Marks", chart: { type: "bar", cells: "A1:B3", title: "Unit Test 2" } },
    });
  });

  it("adds nothing when the cells hold no numbers now, or the person stopped editing", async () => {
    const words = { ...SHEET, tabs: [{ ...SHEET.tabs[0]!, cells: { A1: { v: "Name" }, B1: { v: "UT1" }, A2: { v: "Aarav" }, B2: { v: "absent" } } }] };
    const a = edits({ open: vi.fn(async () => ({ versionNo: 8, body: words, kind: "sheet", deletedAt: null, editing: true })) });
    expect(await addChartRuntime(a).carryOut(CHART, ctx)).toEqual({ ok: false, reason: "numbers", words: SHEET_REFUSED.numbers });
    const closed = edits({ open: vi.fn(async () => ({ versionNo: 7, body: SHEET, kind: "sheet", deletedAt: null, editing: false })) });
    expect(await addChartRuntime(closed).carryOut(CHART, ctx)).toMatchObject({ ok: false, reason: "not_editing" });
    expect(a.save).not.toHaveBeenCalled();
  });
});

describe("Undo of a change to the sheet", () => {
  const change = { after: { documentId: DOC, versionNo: 8 }, undoWith: { documentId: DOC, restore: 7, made: 8 } };

  it("saves the sheet as it was as a newer version, while Rahat's is still the newest and the person edits", async () => {
    const a = edits({ open: vi.fn(async () => ({ versionNo: 8, body: {}, kind: "sheet", deletedAt: null, editing: true })) });
    expect(await editCellsRuntime(a).undo(change, ctx)).toEqual({ ok: true, outcome: "undone" });
    expect(a.version).toHaveBeenCalledWith(db, DOC, 7);
    expect(a.save).toHaveBeenCalledWith("dev-school", { documentId: DOC, seenVersion: 8, body: SHEET, name: null });
    expect(await addChartRuntime(a).undo(change, ctx)).toEqual({ ok: true, outcome: "undone" });
  });

  it("leaves it once saved again since, and asks for Edit on the sheet's page when the person is not editing", async () => {
    const since = edits({ open: vi.fn(async () => ({ versionNo: 9, body: {}, kind: "sheet", deletedAt: null, editing: true })) });
    expect(await editCellsRuntime(since).undo(change, ctx)).toEqual({ ok: true, outcome: "changed_since" });
    const closed = edits({ open: vi.fn(async () => ({ versionNo: 8, body: {}, kind: "sheet", deletedAt: null, editing: false })) });
    expect(await addChartRuntime(closed).undo(change, ctx)).toEqual({ ok: false, words: "Press Edit on the sheet's page first, then Undo again." });
    expect(since.save).not.toHaveBeenCalled();
  });
});
