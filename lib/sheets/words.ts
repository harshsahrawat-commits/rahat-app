/**
 * The words of a Rahat sheet's page (components/documents/sheet): the
 * formula bar, the tabs, the rows and columns menu and what the page says
 * when something cannot be done. Settled here so every part says the same.
 */

import { MAX_COLS, MAX_ROWS } from "./address";
import { MAX_TAB_NAME, MAX_TABS } from "./model";

export const SHEET_WORDS = {
  gridLabel: (title: string) => `${title}, a sheet`,
  /** The box left of the formula bar names the cell, or the cells selected. */
  cellBox: "Selected cells",
  formulaBar: "What the cell holds: a value, or a formula starting with =",
  undo: "Undo",
  redo: "Redo",
  linesMenu: "Rows and columns",
  insertRowsAbove: (n: number) => (n === 1 ? "Add a row above" : `Add ${n} rows above`),
  insertRowsBelow: (n: number) => (n === 1 ? "Add a row below" : `Add ${n} rows below`),
  deleteRows: (from: number, to: number) => (from === to ? `Delete row ${from}` : `Delete rows ${from} to ${to}`),
  insertColsLeft: (n: number) => (n === 1 ? "Add a column to the left" : `Add ${n} columns to the left`),
  insertColsRight: (n: number) => (n === 1 ? "Add a column to the right" : `Add ${n} columns to the right`),
  deleteCols: (from: string, to: string) => (from === to ? `Delete column ${from}` : `Delete columns ${from} to ${to}`),
  clearCells: "Clear the cells",
  addRows: (n: number) => `Add ${n} rows at the bottom`,
  rowCount: (rows: number) => `This tab has ${rows.toLocaleString("en-IN")} rows.`,
  // Tabs.
  tabsLabel: "Tabs",
  addTab: "Add a tab",
  tabMenu: (name: string) => `More for the tab ${name}`,
  renameTab: "Rename",
  renameTabLabel: "The tab's name",
  deleteTab: "Delete",
  deleteTabSure: (name: string) => `Delete the tab ${name} and everything in it? Undo brings it back.`,
  deleteTabYes: "Yes, delete the tab",
  cancel: "Cancel",
  save: "Save",
  // What cannot be done, in words.
  problems: {
    rowsFull: `A tab holds up to ${MAX_ROWS.toLocaleString("en-IN")} rows.`,
    colsFull: `A tab holds up to ${MAX_COLS} columns, A to AZ.`,
    lastRow: "A tab keeps at least one row.",
    lastCol: "A tab keeps at least one column.",
    lastTab: "A sheet keeps at least one tab.",
    tabsFull: `A sheet holds up to ${MAX_TABS} tabs.`,
    pasteCut: `Some cells didn't fit: a tab holds ${MAX_ROWS.toLocaleString("en-IN")} rows and ${MAX_COLS} columns.`,
    formulaLong: "A formula is up to 2,000 characters.",
    tabName: {
      empty: "Give the tab a name.",
      long: `A tab's name is up to ${MAX_TAB_NAME} characters.`,
      characters: "A tab's name can't have \\ / ? * [ ] : or start or end with '.",
      taken: "Another tab has that name.",
    },
  },
} as const;
