import { describe, expect, it } from "vitest";
import { checkDeck, MAX_TABLE_CELL_CHARS, MAX_TABLE_COLS, MAX_TABLE_ROWS, type TableBox } from "./model";
import { addColumn, addRow, deleteColumn, deleteRow, nextCell, setCell, setHeader, tableShape } from "./table";
import { emptyDeck, addBox } from "./edit";

/** A table's changes: each a new table, the old one untouched, the limits kept. */

const table = (rows: number, cols: number): TableBox => ({
  id: "t1",
  kind: "table",
  x: 5,
  y: 22,
  w: 90,
  h: 67,
  header: true,
  size: 18,
  cells: Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => `${r}${c}`)),
});

describe("a table's cells", () => {
  it("take words, line breaks kept and cut at the limit", () => {
    const t = table(2, 2);
    const changed = setCell(t, 1, 0, "Saturday\r\n10 am");
    expect(changed.cells[1]![0]).toBe("Saturday\n10 am");
    expect(t.cells[1]![0]).toBe("10");
    expect(setCell(t, 0, 0, "x".repeat(MAX_TABLE_CELL_CHARS + 20)).cells[0]![0]).toHaveLength(MAX_TABLE_CELL_CHARS);
    expect(setCell(t, 0, 0, "00")).toBe(t);
    expect(setCell(t, 5, 0, "x")).toBe(t);
    expect(setCell(t, 0, 9, "x")).toBe(t);
  });

  it("move along the row with Tab, then to the next row, and back with Shift+Tab", () => {
    const t = table(2, 3);
    expect(nextCell(t, { r: 0, c: 1 }, false)).toEqual({ r: 0, c: 2 });
    expect(nextCell(t, { r: 0, c: 2 }, false)).toEqual({ r: 1, c: 0 });
    expect(nextCell(t, { r: 1, c: 2 }, false)).toBeNull();
    expect(nextCell(t, { r: 1, c: 0 }, true)).toEqual({ r: 0, c: 2 });
    expect(nextCell(t, { r: 0, c: 0 }, true)).toBeNull();
  });
});

describe("a table's rows and columns", () => {
  it("are added where asked, empty", () => {
    const t = table(2, 2);
    expect(addRow(t, 1).cells).toEqual([["00", "01"], ["", ""], ["10", "11"]]);
    expect(addRow(t, 2).cells.at(-1)).toEqual(["", ""]);
    expect(addColumn(t, 0).cells).toEqual([["", "00", "01"], ["", "10", "11"]]);
    expect(addColumn(t, 2).cells[1]).toEqual(["10", "11", ""]);
    expect(t.cells).toEqual([["00", "01"], ["10", "11"]]);
    expect(addRow(t, 3)).toBe(t);
    expect(addColumn(t, -1)).toBe(t);
  });

  it("stop at 20 rows and 10 columns", () => {
    const tall = table(MAX_TABLE_ROWS, 2);
    expect(addRow(tall, 0)).toBe(tall);
    const wide = table(2, MAX_TABLE_COLS);
    expect(addColumn(wide, 0)).toBe(wide);
  });

  it("are deleted, never the last one", () => {
    const t = table(2, 2);
    expect(deleteRow(t, 0).cells).toEqual([["10", "11"]]);
    expect(deleteColumn(t, 1).cells).toEqual([["00"], ["10"]]);
    const one = table(1, 1);
    expect(deleteRow(one, 0)).toBe(one);
    expect(deleteColumn(one, 0)).toBe(one);
    expect(deleteRow(t, 4)).toBe(t);
  });

  it("can have the first row as headings, or not", () => {
    const t = table(2, 2);
    expect(setHeader(t, false).header).toBe(false);
    expect(setHeader(t, true)).toBe(t);
  });

  it("leave a deck that still passes its check", () => {
    let t = table(3, 3);
    t = addColumn(addRow(deleteColumn(deleteRow(setCell(t, 0, 0, "Class"), 2), 1), 0), 2);
    expect(tableShape(t)).toEqual({ rows: 3, cols: 3 });
    let n = 0;
    const deck = emptyDeck(() => `id-${(n += 1)}`);
    expect(checkDeck(addBox(deck, deck.slides[0]!.id, t)).ok).toBe(true);
  });
});
