import { describe, expect, it } from "vitest";
import { calculate } from "./calc";
import { areaText, blockFromText, readTsv, writeTsv } from "./clipboard";
import { addRows, addTab, blockOf, clearArea, pasteBlock, setCells, setWidth, widthOf } from "./edit";
import { checkSheet, emptySheet, type Sheet } from "./model";
import { clampPlace, lastUsed, moveFrom } from "./navigate";

const marks = (): Sheet => ({
  type: "sheet",
  version: 1,
  tabs: [
    {
      id: "t1",
      name: "Marks",
      rows: 10,
      cols: 4,
      cells: { A1: { v: "Name" }, B1: { v: "Total" }, A2: { v: "Aarav" }, B2: { v: 80 }, A3: { v: "Diya" }, B3: { v: 90 }, C2: { f: "=B2/100" } },
    },
  ],
});

describe("typing and emptying cells", () => {
  it("sets and empties cells, growing the grid to hold them, and leaves the sheet given alone", () => {
    const s = marks();
    const before = JSON.stringify(s);
    const next = setCells(s, "t1", { B2: { v: 85 }, A3: null, F20: { v: "x" }, BA1: { v: "past AZ" }, b4: { v: "small" } });
    const tab = next.tabs[0]!;
    expect(tab.cells.B2).toEqual({ v: 85 });
    expect(tab.cells.A3).toBeUndefined();
    expect(tab.cells.F20).toEqual({ v: "x" });
    expect([tab.rows, tab.cols]).toEqual([20, 6]);
    expect(Object.keys(tab.cells)).not.toContain("BA1");
    expect(Object.keys(tab.cells)).not.toContain("b4");
    expect(checkSheet(next).ok).toBe(true);
    expect(JSON.stringify(s)).toBe(before);
  });

  it("empties an area", () => {
    const tab = clearArea(marks(), "t1", { top: 1, left: 0, bottom: 2, right: 1 }).tabs[0]!;
    expect(Object.keys(tab.cells).sort()).toEqual(["A1", "B1", "C2"]);
  });
});

describe("pasting a block", () => {
  it("moves a copied formula's references by the distance pasted, as Excel does", () => {
    const s = marks();
    const copied = blockOf(s.tabs[0]!, { top: 1, left: 2, bottom: 1, right: 2 });
    const r = pasteBlock(s, "t1", { row: 2, col: 2 }, copied);
    expect(r.sheet.tabs[0]!.cells.C3).toEqual({ f: "=B3/100" });
    expect(calculate(r.sheet).get("t1")!.get("C3")).toBe(0.9);
    expect(r.area).toEqual({ top: 2, left: 2, bottom: 2, right: 2 });
  });

  it("repeats one copied cell over the cells selected, and pastes a cut formula as it was", () => {
    const s = marks();
    const one = blockOf(s.tabs[0]!, { top: 1, left: 2, bottom: 1, right: 2 });
    const filled = pasteBlock(s, "t1", { row: 2, col: 3 }, one, { top: 2, left: 3, bottom: 4, right: 3 });
    expect(["D3", "D4", "D5"].map((a) => filled.sheet.tabs[0]!.cells[a])).toEqual([{ f: "=C3/100" }, { f: "=C4/100" }, { f: "=C5/100" }]);
    const moved = pasteBlock(s, "t1", { row: 5, col: 0 }, { cells: [[{ f: "=B2/100" }]] });
    expect(moved.sheet.tabs[0]!.cells.A6).toEqual({ f: "=B2/100" });
  });

  it("empties the cells an empty piece lands on, and leaves out what falls past the limits", () => {
    const s = marks();
    const r = pasteBlock(s, "t1", { row: 1, col: 0 }, { cells: [[null, { v: 1 }]] });
    expect(r.sheet.tabs[0]!.cells.A2).toBeUndefined();
    expect(r.sheet.tabs[0]!.cells.B2).toEqual({ v: 1 });
    const past = pasteBlock(s, "t1", { row: 999, col: 51 }, { cells: [[{ v: 1 }, { v: 2 }], [{ v: 3 }, { v: 4 }]] });
    expect(past.cut).toBe(true);
    expect(past.sheet.tabs[0]!.cells.AZ1000).toEqual({ v: 1 });
    expect([past.sheet.tabs[0]!.rows, past.sheet.tabs[0]!.cols]).toEqual([1000, 52]);
  });
});

describe("tabs, rows and widths", () => {
  it("adds tabs up to ten, named Sheet N", () => {
    let s = emptySheet("t1");
    for (let i = 2; i <= 10; i += 1) {
      const r = addTab(s, `t${i}`);
      if (!r) throw new Error("refused early");
      s = r.sheet;
      expect(s.tabs.at(-1)!.name).toBe(`Sheet ${i}`);
    }
    expect(addTab(s)).toBeNull();
    expect(checkSheet(s).ok).toBe(true);
  });

  it("adds rows up to 1,000 and keeps a column's width within its limits", () => {
    expect(addRows(marks(), "t1", 100).tabs[0]!.rows).toBe(110);
    expect(addRows({ ...marks(), tabs: [{ ...marks().tabs[0]!, rows: 950 }] }, "t1", 100).tabs[0]!.rows).toBe(1000);
    const wide = setWidth(marks(), "t1", 1, 900);
    expect(wide.tabs[0]!.widths).toEqual({ B: 600 });
    expect(widthOf(wide.tabs[0]!, 1)).toBe(600);
    expect(widthOf(wide.tabs[0]!, 0)).toBe(100);
    expect(setWidth(wide, "t1", 1, 100).tabs[0]!.widths).toBeUndefined();
    expect(setWidth(marks(), "t1", 0, 3).tabs[0]!.widths).toEqual({ A: 24 });
  });
});

describe("copy and paste as text, to and from Excel and Google Sheets", () => {
  it("writes cells as tab-separated text, quoting what needs quotes", () => {
    expect(writeTsv([["Name", "Total"], ["Aarav", "80"]])).toBe("Name\tTotal\nAarav\t80");
    expect(writeTsv([['Roll "no"', "two\nlines", "a\tb"]])).toBe('"Roll ""no"""\t"two\nlines"\t"a\tb"');
  });

  it("reads what Excel puts on the clipboard, line breaks inside quotes included", () => {
    expect(readTsv("Name\tTotal\r\nAarav\t80\r\n")).toEqual([["Name", "Total"], ["Aarav", "80"]]);
    expect(readTsv('"two\nlines"\tx\n"Roll ""no"""')).toEqual([["two\nlines", "x"], ['Roll "no"']]);
    expect(readTsv('5" ruler\tx')).toEqual([['5" ruler', "x"]]);
    expect(readTsv('"half" open\tx')).toEqual([['"half" open', "x"]]);
    expect(readTsv("a\t\tb")).toEqual([["a", "", "b"]]);
    expect(readTsv("")).toEqual([]);
    for (const rows of [[["x"]], [["a", ""], ["", "b"]], [['say "hi"', "1\t2"]]]) expect(readTsv(writeTsv(rows))).toEqual(rows);
  });

  it("copies each cell as it shows, and reads pasted pieces as if typed", () => {
    const s = marks();
    expect(areaText(s.tabs[0]!, calculate(s), { top: 0, left: 0, bottom: 1, right: 3 })).toBe("Name\tTotal\t\t\nAarav\t80\t0.8\t");
    expect(blockFromText("Aarav\t82\tTRUE\n'007\t=SUM(B2)\t")).toEqual({
      cells: [
        [{ v: "Aarav" }, { v: 82 }, { v: true }],
        [{ v: "007" }, { f: "=SUM(B2)" }, null],
      ],
    });
  });
});

describe("moving with the keyboard, as in Excel", () => {
  // Column A filled in rows 1 to 3 and row 6; the grid is 10 rows by 4 columns.
  const tab = { ...marks().tabs[0]!, cells: { A1: { v: 1 }, A2: { v: 2 }, A3: { v: 3 }, A6: { v: 6 }, C1: { v: "x" } } };

  it("moves one cell, never off the grid", () => {
    expect(moveFrom(tab, { row: 0, col: 0 }, "up")).toEqual({ row: 0, col: 0 });
    expect(moveFrom(tab, { row: 0, col: 0 }, "right")).toEqual({ row: 0, col: 1 });
    expect(moveFrom(tab, { row: 9, col: 3 }, "down")).toEqual({ row: 9, col: 3 });
  });

  it("jumps to the edge of the block, then to the next filled cell, then to the grid's edge", () => {
    expect(moveFrom(tab, { row: 0, col: 0 }, "down", true)).toEqual({ row: 2, col: 0 });
    expect(moveFrom(tab, { row: 2, col: 0 }, "down", true)).toEqual({ row: 5, col: 0 });
    expect(moveFrom(tab, { row: 5, col: 0 }, "down", true)).toEqual({ row: 9, col: 0 });
    expect(moveFrom(tab, { row: 0, col: 0 }, "right", true)).toEqual({ row: 0, col: 2 });
    expect(moveFrom(tab, { row: 0, col: 2 }, "right", true)).toEqual({ row: 0, col: 3 });
    expect(moveFrom(tab, { row: 9, col: 0 }, "up", true)).toEqual({ row: 5, col: 0 });
  });

  it("finds the last cell in use and keeps a place inside the grid", () => {
    expect(lastUsed(tab)).toEqual({ row: 5, col: 2 });
    expect(lastUsed({ ...tab, cells: {} })).toEqual({ row: 0, col: 0 });
    expect(clampPlace(tab, { row: 40, col: -2 })).toEqual({ row: 9, col: 0 });
  });
});
