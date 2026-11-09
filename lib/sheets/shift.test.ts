import { describe, expect, it } from "vitest";
import { calculate } from "./calc";
import type { Cell, Sheet, Tab } from "./model";
import { insertLines, linesOffered, removeLines, removeTab, renameTab, sortRows, translateFormula } from "./shift";

function tab(id: string, name: string, cells: Record<string, string | number>, extra: Partial<Tab> = {}): Tab {
  const c: Record<string, Cell> = {};
  for (const [k, v] of Object.entries(cells)) c[k] = typeof v === "string" && v.startsWith("=") ? { f: v } : { v };
  return { id, name, rows: 50, cols: 10, cells: c, ...extra };
}

const sheet = (...tabs: Tab[]): Sheet => ({ type: "sheet", version: 1, tabs });

/** A tab's cells written back as typed. */
function typed(s: Sheet, id = "t1"): Record<string, string | number | boolean> {
  const t = s.tabs.find((x) => x.id === id)!;
  return Object.fromEntries(Object.entries(t.cells).map(([k, c]) => [k, (c.f ?? c.v)!]));
}

describe("translateFormula: a formula copied to another cell", () => {
  it("moves the parts without a dollar sign", () => {
    expect(translateFormula("=SUM(C2:F2)", 3, 0)).toBe("=SUM(C5:F5)");
    expect(translateFormula("=C2/$C$42", 1, 0)).toBe("=C3/$C$42");
    expect(translateFormula("=C$1*$B2", 2, 2)).toBe("=E$1*$B4");
    expect(translateFormula("=Marks!A1", 0, 1)).toBe("=Marks!B1");
  });

  it("turns a reference pushed off the grid into #REF!", () => {
    expect(translateFormula("=A1+1", -1, 0)).toBe("=#REF!+1");
    expect(translateFormula("=SUM(A1:A3)", 0, -1)).toBe("=SUM(#REF!)");
  });

  it("leaves a formula it cannot read as it is", () => {
    expect(translateFormula("=SUM(", 1, 0)).toBe("=SUM(");
  });
});

describe("adding and removing rows and columns", () => {
  const marks = () =>
    sheet(
      tab("t1", "Marks", { A1: "Name", A2: "Aarav", B2: 80, A3: "Diya", B3: 90, A4: "Total", B4: "=SUM(B2:B3)", C2: "=B2/$B$4" }),
      tab("t2", "Summary", { A1: "=Marks!B4", A2: "=AVERAGE(Marks!B2:B3)" }),
    );

  it("moves cells down and every formula with them, ranges growing when rows go inside", () => {
    const r = insertLines(marks(), "t1", "rows", 2, 1);
    if (!r.ok) throw new Error(r.problem);
    expect(typed(r.sheet)).toEqual({
      A1: "Name",
      A2: "Aarav",
      B2: 80,
      C2: "=B2/$B$5",
      A4: "Diya",
      B4: 90,
      A5: "Total",
      B5: "=SUM(B2:B4)",
    });
    expect(typed(r.sheet, "t2")).toEqual({ A1: "=Marks!B5", A2: "=AVERAGE(Marks!B2:B4)" });
    expect(r.sheet.tabs[0]!.rows).toBe(51);
    expect(calculate(r.sheet).get("t2")!.get("A1")).toBe(170);
  });

  it("removes rows, shrinking ranges and turning lost cells into #REF!", () => {
    const r = removeLines(marks(), "t1", "rows", 1, 1);
    if (!r.ok) throw new Error(r.problem);
    expect(typed(r.sheet)).toEqual({ A1: "Name", A2: "Diya", B2: 90, A3: "Total", B3: "=SUM(B2:B2)" });
    expect(typed(r.sheet, "t2")).toEqual({ A1: "=Marks!B3", A2: "=AVERAGE(Marks!B2:B2)" });
    const all = removeLines(marks(), "t1", "rows", 1, 2);
    if (!all.ok) throw new Error(all.problem);
    expect(typed(all.sheet)).toEqual({ A1: "Name", A2: "Total", B2: "=SUM(#REF!)" });
  });

  it("does the same for columns, carrying their widths", () => {
    const s = marks();
    s.tabs[0]!.widths = { A: 180, B: 60 };
    const r = insertLines(s, "t1", "cols", 1, 2);
    if (!r.ok) throw new Error(r.problem);
    expect(typed(r.sheet).D4).toBe("=SUM(D2:D3)");
    expect(typed(r.sheet).E2).toBe("=D2/$D$4");
    expect(r.sheet.tabs[0]!.widths).toEqual({ A: 180, D: 60 });
    const gone = removeLines(r.sheet, "t1", "cols", 3, 1);
    if (!gone.ok) throw new Error(gone.problem);
    expect(typed(gone.sheet).D2).toBe("=#REF!/#REF!");
    expect(gone.sheet.tabs[0]!.widths).toEqual({ A: 180 });
  });

  it("refuses to pass the tab's limits or remove its last row", () => {
    expect(insertLines(sheet(tab("t1", "A", {}, { rows: 1000 })), "t1", "rows", 0, 1)).toEqual({ ok: false, problem: "full" });
    expect(insertLines(sheet(tab("t1", "A", {}, { cols: 52 })), "t1", "cols", 0, 1)).toEqual({ ok: false, problem: "full" });
    expect(removeLines(sheet(tab("t1", "A", {}, { rows: 2 })), "t1", "rows", 0, 5)).toEqual({ ok: false, problem: "last" });
  });

  it("leaves the sheet it was given untouched, for Undo", () => {
    const s = marks();
    const before = JSON.stringify(s);
    insertLines(s, "t1", "rows", 0, 3);
    removeLines(s, "t1", "cols", 0, 1);
    expect(JSON.stringify(s)).toBe(before);
  });
});

describe("charts as rows and columns are added and removed", () => {
  const chart = { id: "c1", type: "column" as const, range: "A1:C7", row: 2, col: 5, dx: 10, dy: 4, w: 480, h: 300 };
  const charted = () => sheet(tab("t1", "Marks", { A1: "Name", B1: "Marks", A2: "Aarav", B2: 82 }, { charts: [chart] }));
  const chartOf = (r: ReturnType<typeof insertLines>) => (r.ok ? r.sheet.tabs[0]!.charts : "refused");

  it("grows a chart's cells with rows added inside them and moves its corner with its cell", () => {
    expect(chartOf(insertLines(charted(), "t1", "rows", 3, 2))).toEqual([{ ...chart, range: "A1:C9", row: 2 }]);
    expect(chartOf(insertLines(charted(), "t1", "rows", 0, 1))).toEqual([{ ...chart, range: "A2:C8", row: 3 }]);
    expect(chartOf(insertLines(charted(), "t1", "cols", 1, 1))).toEqual([{ ...chart, range: "A1:D7", col: 6 }]);
  });

  it("shrinks a chart's cells with rows removed, and takes the chart away with all of them", () => {
    expect(chartOf(removeLines(charted(), "t1", "rows", 1, 2))).toEqual([{ ...chart, range: "A1:C5", row: 1 }]);
    expect(chartOf(removeLines(charted(), "t1", "cols", 0, 1))).toEqual([{ ...chart, range: "A1:B7", col: 4 }]);
    // The chart's corner row removed: it sits on the row after.
    expect(chartOf(removeLines(charted(), "t1", "rows", 2, 1))).toEqual([{ ...chart, range: "A1:C6", row: 2 }]);
    // Every one of its columns removed: the chart goes, and the tab keeps no empty list.
    const r = removeLines(charted(), "t1", "cols", 0, 3);
    expect(r.ok && "charts" in r.sheet.tabs[0]!).toBe(false);
  });

  it("keeps a chart's corner on the tab when the rows under it are removed", () => {
    const r = removeLines(sheet(tab("t1", "Marks", {}, { rows: 10, charts: [{ ...chart, range: "A1:A2", row: 9 }] })), "t1", "rows", 5, 5);
    expect(r.ok && r.sheet.tabs[0]!.charts).toEqual([{ ...chart, range: "A1:A2", row: 4 }]);
  });
});

describe("sortRows", () => {
  const s = () =>
    sheet(
      tab("t1", "Marks", {
        A1: "Name",
        B1: "Total",
        C1: "Grade",
        A2: "Aarav",
        B2: 80,
        C2: '=IF(B2>=85,"A","B")',
        A3: "Diya",
        B3: 95,
        C3: '=IF(B3>=85,"A","B")',
        A4: "Kabir",
        A5: "myra",
        B5: 60,
        C5: '=IF(B5>=85,"A","B")',
        B6: "=SUM(B2:B5)",
      }),
    );

  it("sorts rows by a column, each formula moving with its row, empty cells last", () => {
    const sorted = sortRows(s(), calculate(s()), { tabId: "t1", fromRow: 1, toRow: 4, byCol: 1, descending: true });
    expect(typed(sorted)).toEqual({
      A1: "Name",
      B1: "Total",
      C1: "Grade",
      A2: "Diya",
      B2: 95,
      C2: '=IF(B2>=85,"A","B")',
      A3: "Aarav",
      B3: 80,
      C3: '=IF(B3>=85,"A","B")',
      A4: "myra",
      B4: 60,
      C4: '=IF(B4>=85,"A","B")',
      A5: "Kabir",
      B6: "=SUM(B2:B5)",
    });
    expect(calculate(sorted).get("t1")!.get("C2")).toBe("A");
  });

  it("sorts words ignoring capitals and keeps equal rows in their order", () => {
    const sorted = sortRows(s(), calculate(s()), { tabId: "t1", fromRow: 1, toRow: 4, byCol: 0, descending: false });
    expect([2, 3, 4, 5].map((r) => typed(sorted)[`A${r}`])).toEqual(["Aarav", "Diya", "Kabir", "myra"]);
  });
});

describe("renaming and removing tabs", () => {
  const s = () =>
    sheet(tab("t1", "Marks", { A1: 5, B1: "=Marks!A1+A1" }), tab("t2", "Summary", { A1: "=Marks!A1", A2: "='Marks'!A1*2", A3: "=A1" }));

  it("rewrites formulas that name the renamed tab", () => {
    const r = renameTab(s(), "t1", "Unit Test 2");
    expect(r.tabs[0]!.name).toBe("Unit Test 2");
    expect(typed(r)).toEqual({ A1: 5, B1: "='Unit Test 2'!A1+A1" });
    expect(typed(r, "t2")).toEqual({ A1: "='Unit Test 2'!A1", A2: "='Unit Test 2'!A1*2", A3: "=A1" });
    expect(calculate(r).get("t2")!.get("A2")).toBe(10);
  });

  it("turns references to a removed tab into #REF! and keeps the last tab", () => {
    const r = removeTab(s(), "t1");
    if (!r.ok) throw new Error(r.problem);
    expect(typed(r.sheet, "t2")).toEqual({ A1: "=#REF!", A2: "=#REF!*2", A3: "=A1" });
    expect(removeTab(sheet(tab("t1", "Only", {})), "t1")).toEqual({ ok: false, problem: "last" });
  });
});

describe("linesOffered: what the rows and columns menu offers (#688)", () => {
  const size = { rows: 100, cols: 26 };

  it("offers only the row actions for whole rows chosen by their numbers", () => {
    expect(linesOffered(size, { top: 2, bottom: 4, left: 0, right: 25 })).toEqual(["rows"]);
  });

  it("offers only the column actions for whole columns chosen by their letters", () => {
    expect(linesOffered(size, { top: 0, bottom: 99, left: 1, right: 2 })).toEqual(["cols"]);
  });

  it("offers both for a block of cells and for the whole tab", () => {
    expect(linesOffered(size, { top: 2, bottom: 4, left: 1, right: 3 })).toEqual(["rows", "cols"]);
    expect(linesOffered(size, { top: 0, bottom: 99, left: 0, right: 25 })).toEqual(["rows", "cols"]);
  });
});
