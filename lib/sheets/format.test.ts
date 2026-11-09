import { describe, expect, it } from "vitest";
import { areaText, blockFromText } from "./clipboard";
import { calculate } from "./calc";
import { clearArea, pasteBlock, setFreeze, styleArea, STYLE_EMPTY_CELLS, typedCell } from "./edit";
import { dateText, dayNumber, formatValue, readDate } from "./format";
import { entryFromInput, inputFromCell } from "./input";
import { checkSheet, type Sheet } from "./model";
import { filledPlaces, lastUsed } from "./navigate";

const marks = (): Sheet => ({
  type: "sheet",
  version: 1,
  tabs: [{ id: "t1", name: "Marks", rows: 10, cols: 4, cells: { A1: { v: "Name" }, B1: { v: "Total" }, A2: { v: "Aarav" }, B2: { v: 0.856 }, C2: { v: 46341 } } }],
});

describe("dates, written day first as Indian schools write them", () => {
  it("counts days as Excel does", () => {
    expect(dayNumber(2026, 11, 15)).toBe(46341);
    expect(dayNumber(1900, 3, 1)).toBe(61);
    expect(dayNumber(2026, 2, 31)).toBeNull();
    expect(dayNumber(2024, 2, 29)).toBe(45351);
    expect(dateText(46341)).toBe("15/11/2026");
    expect(dateText(46341.75)).toBe("15/11/2026");
    expect(dateText(10)).toBeNull();
  });

  it("reads a date typed day first, in the ways a teacher writes one", () => {
    for (const t of ["15/11/2026", "15-11-2026", "15.11.2026", "15/11/26", "15 Nov 2026", "15-November-2026", "15 nov. 2026"]) expect(readDate(t)).toBe(46341);
    expect(readDate("5/1/2026")).toBe(dayNumber(2026, 1, 5));
    expect(readDate("1/2/35")).toBe(dayNumber(1935, 2, 1));
    // Marks out of 20, a month and a day missing, a day that does not exist, a mixed separator: words.
    for (const t of ["18/20", "15/11", "31/02/2026", "15/11-2026", "15 Novem 2026", "32/01/2026"]) expect(readDate(t)).toBeNull();
  });
});

describe("number formats", () => {
  it("writes a number as the format says, rounding halves away from zero", () => {
    expect(formatValue(82.456, "whole")).toBe("82");
    expect(formatValue(82.45, "decimal1")).toBe("82.5");
    expect(formatValue(1.005, "decimal2")).toBe("1.01");
    expect(formatValue(82, "decimal2")).toBe("82.00");
    expect(formatValue(1234567, "grouped")).toBe("12,34,567");
    expect(formatValue(-1234.5, "grouped")).toBe("-1,235");
    expect(formatValue(0.856, "percent")).toBe("86%");
    expect(formatValue(0.8555, "percent1")).toBe("85.6%");
    expect(formatValue(46341, "date")).toBe("15/11/2026");
    expect(formatValue(-0.4, "whole")).toBe("0");
  });

  it("leaves words, TRUE, errors and numbers a format cannot write as they are", () => {
    expect(formatValue("Absent", "decimal2")).toBe("Absent");
    expect(formatValue(true, "percent")).toBe("TRUE");
    expect(formatValue({ error: "#DIV/0!" }, "whole")).toBe("#DIV/0!");
    expect(formatValue(5, "date")).toBe("5");
    expect(formatValue(82.5, undefined)).toBe("82.5");
  });
});

describe("typing a date or a per cent", () => {
  it("keeps a date as its day number and a per cent as a fraction, each with its format", () => {
    expect(entryFromInput("15/11/2026")).toEqual({ cell: { v: 46341 }, nf: "date" });
    expect(entryFromInput("85%")).toEqual({ cell: { v: 0.85 }, nf: "percent" });
    expect(entryFromInput("85.5 %")).toEqual({ cell: { v: 0.855 }, nf: "percent1" });
    expect(entryFromInput("18/20")).toEqual({ cell: { v: "18/20" } });
    expect(entryFromInput("'15/11/2026")).toEqual({ cell: { v: "15/11/2026" } });
  });

  it("shows a date and a per cent back as typed, and words that look like one keep their apostrophe", () => {
    expect(inputFromCell({ v: 46341, s: { nf: "date" } })).toBe("15/11/2026");
    expect(inputFromCell({ v: 0.855, s: { nf: "percent1" } })).toBe("85.5%");
    expect(inputFromCell({ v: 0.07, s: { nf: "percent" } })).toBe("7%");
    expect(inputFromCell({ v: 46341 })).toBe("46341");
    expect(inputFromCell({ v: "15/11/2026" })).toBe("'15/11/2026");
    expect(inputFromCell({ v: "85%" })).toBe("'85%");
  });

  it("keeps a cell's look when something new is typed into it, and its own number format over a typed one", () => {
    expect(typedCell({ v: 1, s: { b: true } }, { v: 2 })).toEqual({ v: 2, s: { b: true } });
    expect(typedCell(undefined, { v: 46341 }, "date")).toEqual({ v: 46341, s: { nf: "date" } });
    expect(typedCell({ v: 1, s: { nf: "decimal2" } }, { v: 0.85 }, "percent")).toEqual({ v: 0.85, s: { nf: "decimal2" } });
    expect(typedCell({ v: 1, s: { b: true } }, null)).toEqual({ s: { b: true } });
    expect(typedCell({ v: 1 }, null)).toBeNull();
  });
});

describe("a cell's look on the sheet", () => {
  it("sets bold, alignment and a number format on every cell selected, empty ones too, and takes them back", () => {
    const area = { top: 0, left: 0, bottom: 2, right: 1 };
    const bold = styleArea(marks(), "t1", area, { b: true, al: "center" });
    const tab = bold.tabs[0]!;
    expect(tab.cells.A1).toEqual({ v: "Name", s: { b: true, al: "center" } });
    expect(tab.cells.B3).toEqual({ s: { b: true, al: "center" } });
    expect(checkSheet(bold).ok).toBe(true);
    const back = styleArea(bold, "t1", area, { b: false, al: null }).tabs[0]!;
    expect(back.cells.A1).toEqual({ v: "Name" });
    expect(back.cells.B3).toBeUndefined();
  });

  it("formats only the cells holding something across whole columns, so a tab cannot fill with empty cells", () => {
    const wide: Sheet = { ...marks(), tabs: [{ ...marks().tabs[0]!, rows: 1000, cols: 52 }] };
    const all = styleArea(wide, "t1", { top: 0, left: 0, bottom: 999, right: 51 }, { nf: "decimal2" }).tabs[0]!;
    expect(1000 * 52).toBeGreaterThan(STYLE_EMPTY_CELLS);
    expect(Object.keys(all.cells).sort()).toEqual(["A1", "A2", "B1", "B2", "C2"]);
    expect(all.cells.B2).toEqual({ v: 0.856, s: { nf: "decimal2" } });
  });

  it("keeps the look when cells are emptied, and a look alone is an empty cell for jumping and Ctrl+End", () => {
    const styled = styleArea(marks(), "t1", { top: 0, left: 0, bottom: 5, right: 3 }, { b: true });
    const cleared = clearArea(styled, "t1", { top: 1, left: 0, bottom: 1, right: 3 }).tabs[0]!;
    expect(cleared.cells.A2).toEqual({ s: { b: true } });
    expect(lastUsed(cleared)).toEqual({ row: 0, col: 1 });
    expect(filledPlaces(cleared).has("1:0")).toBe(false);
    expect(calculate({ ...marks(), tabs: [cleared] }).get("t1")!.get("A2")).toBeNull();
  });

  it("copies cells as they show and pastes a date as a date; a copied formula keeps its look", () => {
    const s = styleArea(marks(), "t1", { top: 1, left: 1, bottom: 1, right: 2 }, {});
    const formatted: Sheet = { ...s, tabs: [{ ...s.tabs[0]!, cells: { ...s.tabs[0]!.cells, B2: { v: 0.856, s: { nf: "percent" } }, C2: { v: 46341, s: { nf: "date" } }, D2: { f: "=B2*2", s: { b: true } } } }] };
    expect(areaText(formatted.tabs[0]!, calculate(formatted), { top: 1, left: 1, bottom: 1, right: 2 })).toBe("86%\t15/11/2026");
    expect(blockFromText("15/11/2026\t85%")).toEqual({ cells: [[{ v: 46341, s: { nf: "date" } }, { v: 0.85, s: { nf: "percent" } }]] });
    const pasted = pasteBlock(formatted, "t1", { row: 2, col: 3 }, { cells: [[{ f: "=B2*2", s: { b: true } }]], from: { row: 1, col: 3 } });
    expect(pasted.sheet.tabs[0]!.cells.D3).toEqual({ f: "=B3*2", s: { b: true } });
  });

  it("keeps row 1 in view, or lets it scroll again", () => {
    const kept = setFreeze(marks(), "t1", true);
    expect(kept.tabs[0]!.freeze).toBe(1);
    expect(checkSheet(kept).ok).toBe(true);
    expect("freeze" in setFreeze(kept, "t1", false).tabs[0]!).toBe(false);
  });

  it("refuses a look that is empty or unknown", () => {
    const bad = (s: unknown) => checkSheet({ ...marks(), tabs: [{ ...marks().tabs[0]!, cells: { A1: s } }] }).ok;
    expect(bad({ s: {} })).toBe(false);
    expect(bad({ v: 1, s: { nf: "currency" } })).toBe(false);
    expect(bad({ v: 1, s: { b: false } })).toBe(false);
    expect(bad({ s: { al: "center" } })).toBe(true);
  });
});
