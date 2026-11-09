import { describe, expect, it } from "vitest";
import { calculate } from "./calc";
import { areaText } from "./clipboard";
import { blockOf, pasteBlock } from "./edit";
import {
  conditionsOn,
  filterChoices,
  hiddenRows,
  hidesPartOf,
  layoutRows,
  moveInView,
  nextShown,
  setColumnFilter,
  shiftFilter,
  shiftHidden,
  shownRuns,
  shownText,
  unshiftFilter,
} from "./filter";
import type { Sheet } from "./model";
import { filledPlaces } from "./navigate";

// Unit Test 2 for 4-A: names, sections, marks with one decimal, and a total worked out by a formula.
const unitTest = (): Sheet => ({
  type: "sheet",
  version: 1,
  tabs: [
    {
      id: "t1",
      name: "Unit Test 2",
      rows: 20,
      cols: 4,
      cells: {
        A1: { v: "Name" },
        B1: { v: "Section" },
        C1: { v: "Marks" },
        D1: { v: "Double" },
        A2: { v: "Aarav" },
        B2: { v: "4-A" },
        C2: { v: 82, s: { nf: "decimal1" } },
        D2: { f: "=C2*2" },
        A3: { v: "Diya" },
        B3: { v: "4-B" },
        C3: { v: 9, s: { nf: "decimal1" } },
        D3: { f: "=C3*2" },
        A4: { v: "Ishaan" },
        B4: { v: "4-A" },
        C4: { v: 82, s: { nf: "decimal1" } },
        D4: { f: "=C4*2" },
        A5: { v: "Meera" },
        D5: { f: "=C5*2" },
        A6: { v: "Zoya" },
        B6: { v: "4-a" },
        C6: { v: 100, s: { nf: "decimal1" } },
        D6: { f: "=C6*2" },
      },
    },
  ],
});

describe("what the filter lists and hides", () => {
  it("compares each cell as it shows on the sheet", () => {
    const s = unitTest();
    const values = calculate(s);
    const tab = s.tabs[0]!;
    expect(shownText(tab, values, 1, 2)).toBe("82.0");
    expect(shownText(tab, values, 1, 3)).toBe("164");
    expect(shownText(tab, values, 4, 1)).toBe("");
  });

  it("lists a column's values below row 1 once each with their count: numbers by size, then words, then the blank", () => {
    const s = unitTest();
    const values = calculate(s);
    const tab = s.tabs[0]!;
    expect(filterChoices(tab, values, 2)).toEqual([
      { text: "9.0", count: 1 },
      { text: "82.0", count: 2 },
      { text: "100.0", count: 1 },
      { text: "", count: 1 },
    ]);
    // Words differing only by case stay apart, as the cells show them.
    expect(filterChoices(tab, values, 1).map((c) => c.text)).toEqual(["4-A", "4-a", "4-B", ""]);
  });

  it("hides the rows showing a value not ticked, never row 1 and never the empty rows below those in use", () => {
    const s = unitTest();
    const values = calculate(s);
    const tab = s.tabs[0]!;
    expect([...hiddenRows(tab, values, { 1: ["4-A"] })].sort()).toEqual([2, 4, 5]);
    // Two columns: a row shows only when both show a value ticked.
    expect([...hiddenRows(tab, values, { 1: ["4-A", ""], 2: ["82.0"] })].sort()).toEqual([2, 4, 5]);
    // A formula's result is filtered as it shows.
    expect([...hiddenRows(tab, values, { 3: ["164"] })].sort()).toEqual([2, 4, 5]);
    expect(hiddenRows(tab, values, {}).size).toBe(0);
    // A column past the tab's edge is left out.
    expect(hiddenRows(tab, values, { 9: ["x"] }).size).toBe(0);
  });

  it("takes a column out of the filter when every value shows, and keeps a column's values once each", () => {
    const f = setColumnFilter({}, 2, ["82.0", "82.0", ""]);
    expect(f).toEqual({ 2: ["82.0", ""] });
    expect(setColumnFilter(f, 2, null)).toEqual({});
  });
});

describe("the filter as rows and columns are added and deleted", () => {
  it("keeps each condition on its column, and drops the condition of a column deleted", () => {
    const f = { 0: ["a"], 2: ["b"], 4: ["c"] };
    expect(shiftFilter(f, 1, 2)).toEqual({ 0: ["a"], 4: ["b"], 6: ["c"] });
    expect(shiftFilter(f, 2, -1)).toEqual({ 0: ["a"], 3: ["c"] });
    expect(shiftFilter(f, 1, -2)).toEqual({ 0: ["a"], 2: ["c"] });
  });

  it("puts each condition back on its column when the columns added or deleted are undone", () => {
    const f = { 0: ["a"], 2: ["b"], 4: ["c"] };
    // Undo of two columns added before B: the conditions go back where they were.
    expect(unshiftFilter(shiftFilter(f, 1, 2), 1, 2, {})).toEqual(f);
    // Undo of columns B and C deleted brings back the condition C had.
    const taken = conditionsOn(f, 1, 2);
    expect(taken).toEqual({ 2: ["b"] });
    expect(unshiftFilter(shiftFilter(f, 1, -2), 1, -2, taken)).toEqual(f);
    // A condition set after the step moves back with its column too.
    expect(unshiftFilter({ ...shiftFilter(f, 1, 2), 7: ["d"] }, 1, 2, {})).toEqual({ ...f, 5: ["d"] });
  });

  it("moves the hidden rows with rows added, which show, and with rows deleted", () => {
    const hidden = new Set([2, 5, 7]);
    expect([...shiftHidden(hidden, 5, 2)].sort((a, b) => a - b)).toEqual([2, 7, 9]);
    expect([...shiftHidden(hidden, 3, -2)].sort((a, b) => a - b)).toEqual([2, 3, 5]);
    // A hidden row inside the rows deleted goes with them.
    expect([...shiftHidden(hidden, 5, -1)].sort((a, b) => a - b)).toEqual([2, 6]);
    // Row 1 deleted: the hidden row that becomes row 1 shows, as row 1 always does.
    expect([...shiftHidden(new Set([1, 4]), 0, -1)].sort((a, b) => a - b)).toEqual([3]);
  });
});

describe("the rows in view", () => {
  it("lays out the rows with the hidden ones taking no room", () => {
    const layout = layoutRows(8, new Set([2, 3, 6]));
    expect(layout.shown).toEqual([0, 1, 4, 5, 7]);
    // Row 4 sits two rows down; rows 2 to 5 hold two rows in view.
    expect(layout.before[4]).toBe(2);
    expect(layout.before[6] - layout.before[2]).toBe(2);
    expect(layout.before[8]).toBe(5);
  });

  it("finds the next row in view, and the runs of rows in view inside an area", () => {
    const hidden = new Set([2, 3, 6]);
    expect(nextShown(2, 1, hidden, 8)).toBe(4);
    expect(nextShown(3, -1, hidden, 8)).toBe(1);
    expect(nextShown(6, 1, new Set([6, 7]), 8)).toBe(6);
    expect(shownRuns({ top: 1, left: 0, bottom: 7, right: 2 }, hidden)).toEqual([
      { top: 1, left: 0, bottom: 1, right: 2 },
      { top: 4, left: 0, bottom: 5, right: 2 },
      { top: 7, left: 0, bottom: 7, right: 2 },
    ]);
    expect(shownRuns({ top: 2, left: 0, bottom: 3, right: 0 }, hidden)).toEqual([]);
    expect(shownRuns({ top: 0, left: 0, bottom: 5, right: 0 }, new Set())).toEqual([{ top: 0, left: 0, bottom: 5, right: 0 }]);
    expect(hidesPartOf({ top: 4, left: 0, bottom: 5, right: 3 }, hidden)).toBe(false);
    expect(hidesPartOf({ top: 4, left: 0, bottom: 6, right: 3 }, hidden)).toBe(true);
  });

  it("moves with the keyboard over the rows in view only, Ctrl+arrow jumping as if the hidden rows were not there", () => {
    const tab = unitTest().tabs[0]!;
    const filled = filledPlaces(tab);
    // Diya's and Meera's rows hidden: Ishaan's is the next row in view below Aarav's.
    const layout = layoutRows(tab.rows, new Set([2, 4]));
    expect(moveInView(tab, { row: 1, col: 0 }, "down", false, filled, layout)).toEqual({ row: 3, col: 0 });
    expect(moveInView(tab, { row: 3, col: 0 }, "up", false, filled, layout)).toEqual({ row: 1, col: 0 });
    // Ctrl+Down from the Section heading stops above Meera's blank cell, unless her row is hidden:
    // then Aarav's, Ishaan's and Zoya's sections are one block in view, and it stops at Zoya.
    expect(moveInView(tab, { row: 0, col: 1 }, "down", true, filled, layoutRows(tab.rows, new Set()))).toEqual({ row: 3, col: 1 });
    expect(moveInView(tab, { row: 0, col: 1 }, "down", true, filled, layout)).toEqual({ row: 5, col: 1 });
    // Sideways is as always.
    expect(moveInView(tab, { row: 3, col: 0 }, "right", false, filled, layout)).toEqual({ row: 3, col: 1 });
    // The last row stays where it is.
    expect(moveInView(tab, { row: 19, col: 0 }, "down", false, filled, layout)).toEqual({ row: 19, col: 0 });
  });
});

describe("copying and pasting while rows are hidden", () => {
  it("copies only the rows in view, and their formulas paste as if copied from where they were", () => {
    const s = unitTest();
    const values = calculate(s);
    const tab = s.tabs[0]!;
    const hidden = new Set([2, 4]);
    const area = { top: 1, left: 0, bottom: 5, right: 3 };
    expect(areaText(tab, values, area, hidden)).toBe("Aarav\t4-A\t82.0\t164\nIshaan\t4-A\t82.0\t164\nZoya\t4-a\t100.0\t200");
    const block = blockOf(tab, area, hidden);
    expect(block.rows).toEqual([1, 3, 5]);
    // Pasted at row 11, each formula keeps pointing at its own row's marks.
    const pasted = pasteBlock(s, "t1", { row: 10, col: 0 }, block).sheet.tabs[0]!;
    expect([pasted.cells.D11?.f, pasted.cells.D12?.f, pasted.cells.D13?.f]).toEqual(["=C11*2", "=C12*2", "=C13*2"]);
    // With nothing hidden, the block is as before.
    expect(blockOf(tab, area).rows).toBeUndefined();
  });
});
