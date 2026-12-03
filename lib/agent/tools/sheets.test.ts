import { describe, expect, it, vi } from "vitest";
import type { DocumentView } from "@/lib/documents/reads";
import type { ServerSupabase, StaffToolContext } from "./context";
import type { DocumentReads } from "./documents";
import { sheetTools } from "./sheets";

vi.mock("server-only", () => ({}));

/**
 * Rahat's changes to the sheet open on screen (edit_cells, add_chart): only
 * that sheet, only while the person edits it, each cell only while it holds
 * what Rahat read, made at once with Undo. The cards' server half is tested
 * in ../changes/sheets.test.ts, the sheet's own reading and changing in
 * lib/sheets/rahat.test.ts.
 */

const SHEET_ID = "dddddddd-0000-4000-8000-0000000000e1";
const DOC_ID = "dddddddd-0000-4000-8000-0000000000e2";
const UPLOAD_ID = "dddddddd-0000-4000-8000-0000000000e3";

const ctx = (place: string | null): StaffToolContext => ({
  db: {} as ServerSupabase,
  userId: "user-sharma",
  schoolId: "school-dev",
  slug: "dev-school",
  today: "2026-11-09",
  sections: async () => [],
  who: { admin: false, codes: [] },
  place,
});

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
    { id: "t2", name: "Grades", rows: 20, cols: 10, cells: {} },
  ],
};

function view(id: string, o: Partial<DocumentView> = {}): DocumentView {
  return {
    id,
    schoolId: "school-dev",
    title: "Unit Test 2, 4-A",
    kind: "sheet",
    isTemplate: false,
    ownerId: "user-sharma",
    ownerName: "You",
    access: "own",
    versionNo: 7,
    body: SHEET,
    savedAt: "2026-11-09T04:30:00Z",
    savedByName: "You",
    lock: { byMe: true, name: "You", until: "2026-11-09T04:32:00Z" },
    deletedAt: null,
    file: null,
    layoutId: null,
    studentId: null,
    staffId: null,
    shares: [],
    comments: [],
    ...o,
  };
}

function reads(over: Partial<DocumentView> = {}) {
  const views: Record<string, DocumentView> = {
    [SHEET_ID]: view(SHEET_ID, over),
    [DOC_ID]: view(DOC_ID, { kind: "document", title: "PTM circular", body: { type: "doc", content: [] } }),
    [UPLOAD_ID]: view(UPLOAD_ID, { kind: "upload", body: null, file: { id: "f", name: "fees.xlsx", contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", sizeBytes: 9000 } }),
  };
  return {
    now: () => new Date("2026-11-09T05:00:00Z"),
    workspace: vi.fn(async () => ({ mine: [], shared: [], deleted: [] })),
    document: vi.fn(async (_ctx: StaffToolContext, id: string) => views[id] ?? null),
    upload: vi.fn(async () => ({ ok: false as const, why: "gone" as const })),
  } satisfies DocumentReads;
}

const tools = (r = reads(), id: string | null = SHEET_ID) => {
  const all = sheetTools(ctx(id ? `/dev-school/workspace/${id}` : "/dev-school/home"), r);
  return { editCells: all.find((t) => t.name === "edit_cells")!, addChart: all.find((t) => t.name === "add_chart")! };
};

describe("edit_cells", () => {
  it("types into cells of the sheet open on screen, while the person edits it, at once with Undo", async () => {
    const done = await tools().editCells.run(
      {
        tab: "marks",
        cells: [
          { cell: "b2", typed: "19", was: "18" },
          { cell: "$C$1", typed: "Total", was: null },
          { cell: "C2", typed: "=B2*5", was: null },
        ],
      },
      undefined,
    );
    expect(done.output).toEqual({ waiting: expect.any(String) });
    expect(done.line).toBe("Cells to change");
    expect(done.card).toEqual({
      tool: "edit_cells",
      title: "Change the sheet",
      proposal: {
        documentId: SHEET_ID,
        title: "Unit Test 2, 4-A",
        tabId: "t1",
        tabName: "Marks",
        cells: [
          { cell: "B2", typed: "19", was: "18" },
          { cell: "C1", typed: "Total", was: null },
          { cell: "C2", typed: "=B2*5", was: null },
        ],
      },
      cannotUndo: false,
      setAtOnce: true,
    });
  });

  it("never writes over a cell the person changed since Rahat read it, and says to read again", async () => {
    const done = await tools().editCells.run({ tab: "Marks", cells: [{ cell: "B2", typed: "19", was: "17" }, { cell: "A2", typed: "Aarav Test", was: null }] }, undefined);
    expect(done.card).toBeUndefined();
    expect(done.line).toBe("Cells changed since");
    expect((done.output as { notProposed: string }).notProposed).toBe(
      "B2, A2 no longer hold what you gave as was: the person may have typed in them. Read the sheet again with read_file, then make the change.",
    );
  });

  it("asks which tab when the sheet has several and none was named, or the name fits none", async () => {
    const none = await tools().editCells.run({ tab: null, cells: [{ cell: "A1", typed: "x", was: "Name" }] }, undefined);
    expect(none.output).toEqual({ notProposed: "The sheet has more than one tab. Name the tab, as read_file gave it.", tabs: ["Marks", "Grades"] });
    const wrong = await tools().editCells.run({ tab: "Term 2", cells: [{ cell: "A1", typed: "x", was: "Name" }] }, undefined);
    expect((wrong.output as { notProposed: string }).notProposed).toBe('No tab called "Term 2" in the sheet. Name one of its tabs.');
    const outside = await tools().editCells.run({ tab: "Marks", cells: [{ cell: "BA1", typed: "x", was: null }] }, undefined);
    expect((outside.output as { notProposed: string }).notProposed).toMatch(/not a cell Rahat can write to/);
  });

  it("changes only a Rahat sheet open on screen that the person is editing themselves", async () => {
    const cells = [{ cell: "B2", typed: "19", was: "18" }];
    const elsewhere = await tools(reads(), null).editCells.run({ tab: "Marks", cells }, undefined);
    expect((elsewhere.output as { notProposed: string }).notProposed).toMatch(/only the sheet open on the person's screen/);
    const doc = await tools(reads(), DOC_ID).editCells.run({ tab: "Marks", cells }, undefined);
    expect((doc.output as { notProposed: string }).notProposed).toMatch(/not a sheet: change its words with edit_text/);
    const upload = await tools(reads(), UPLOAD_ID).editCells.run({ tab: "Marks", cells }, undefined);
    expect((upload.output as { notProposed: string }).notProposed).toMatch(/uploaded file is not changed/);
    const viewOnly = await tools(reads({ access: "view" })).editCells.run({ tab: "Marks", cells }, undefined);
    expect((viewOnly.output as { notProposed: string }).notProposed).toMatch(/only read this sheet/);
    const colleague = await tools(reads({ lock: { byMe: false, name: "Ritu Sharma", until: "2026-11-09T04:32:00Z" } })).editCells.run({ tab: "Marks", cells }, undefined);
    expect((colleague.output as { notProposed: string }).notProposed).toBe("Ritu Sharma is editing it now, so it is not changed.");
    const notEditing = await tools(reads({ lock: null })).editCells.run({ tab: "Marks", cells }, undefined);
    expect((notEditing.output as { notProposed: string }).notProposed).toMatch(/press Edit/);
    const deleted = await tools(reads({ deletedAt: "2026-11-09T04:00:00Z" })).editCells.run({ tab: "Marks", cells }, undefined);
    expect((deleted.output as { notProposed: string }).notProposed).toMatch(/cannot open the sheet/);
    for (const done of [elsewhere, doc, upload, viewOnly, colleague, notEditing, deleted]) expect(done.card).toBeUndefined();
  });
});

describe("add_chart", () => {
  it("adds a chart of the tab's cells to the sheet open on screen, at once with Undo", async () => {
    const done = await tools().addChart.run({ tab: "Marks", type: "bar", cells: "a1:b3", title: "Unit Test 2" }, undefined);
    expect(done.line).toBe("Chart to add");
    expect(done.card).toEqual({
      tool: "add_chart",
      title: "Add a chart",
      proposal: { documentId: SHEET_ID, title: "Unit Test 2, 4-A", tabId: "t1", tabName: "Marks", type: "bar", range: "A1:B3", chartTitle: "Unit Test 2" },
      cannotUndo: false,
      setAtOnce: true,
    });
  });

  it("says why when the cells hold no numbers, are not an area of the tab, or the sheet is not being edited", async () => {
    const words = await tools().addChart.run({ tab: "Marks", type: "pie", cells: "A1:A3", title: null }, undefined);
    expect((words.output as { notProposed: string }).notProposed).toMatch(/hold no numbers/);
    const nowhere = await tools().addChart.run({ tab: "Marks", type: "pie", cells: "A1:B99", title: null }, undefined);
    expect((nowhere.output as { notProposed: string }).notProposed).toBe("Write the cells as an area inside the tab Marks, like A1:C7.");
    const notEditing = await tools(reads({ lock: null })).addChart.run({ tab: "Marks", type: "pie", cells: "A1:B3", title: null }, undefined);
    expect((notEditing.output as { notProposed: string }).notProposed).toMatch(/press Edit/);
    for (const done of [words, nowhere, notEditing]) expect(done.card).toBeUndefined();
  });
});
