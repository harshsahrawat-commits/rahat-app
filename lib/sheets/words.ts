/**
 * The words of a Rahat sheet's page (components/documents/sheet): the
 * formula bar, the tabs, the rows and columns menu, the cells' look, sorting,
 * the filter, charts and what the page says when something cannot be done.
 * Settled here so every part says the same.
 */

import { MAX_COLS, MAX_ROWS } from "./address";
import { MAX_CATEGORIES, MAX_CHART_TITLE, MAX_CHARTS, MAX_SERIES, type ChartType } from "./chart";
import { MAX_TAB_NAME, MAX_TABS } from "./model";

/** The kinds of chart, also named inside a chart's own label. */
const chartTypeWords: Record<ChartType, string> = { column: "Column", bar: "Bar", line: "Line", pie: "Pie" };

export const SHEET_WORDS = {
  gridLabel: (title: string) => `${title}, a sheet`,
  /** The box left of the formula bar names the cell, or the cells selected. */
  cellBox: "Selected cells",
  /** The formula bar's name, heard by a screen reader, with what it takes as its description. */
  formulaBar: "Cell contents",
  formulaBarHint: "A value, or a formula starting with =",
  undo: "Undo",
  redo: "Redo",
  linesMenu: "Rows & columns",
  insertRowsAbove: (n: number) => (n === 1 ? "Add above" : `Add above (${n})`),
  insertRowsBelow: (n: number) => (n === 1 ? "Add below" : `Add below (${n})`),
  deleteRows: (from: number, to: number) => (from === to ? `Delete row (${from})` : `Delete rows (${from}–${to})`),
  /** When the filter hides some of the rows selected, only those in view are deleted. */
  deleteShownRows: (n: number) => (n === 1 ? "Delete shown row" : `Delete shown rows (${n})`),
  insertColsLeft: (n: number) => (n === 1 ? "Add left" : `Add left (${n})`),
  insertColsRight: (n: number) => (n === 1 ? "Add right" : `Add right (${n})`),
  deleteCols: (from: string, to: string) => (from === to ? `Delete column (${from})` : `Delete columns (${from}–${to})`),
  clearCells: "Clear cells",
  addRows: (n: number) => `Add rows (${n})`,
  rowCount: (rows: number) => `This tab has ${rows.toLocaleString("en-IN")} rows.`,
  // Tabs.
  tabsLabel: "Tabs",
  addTab: "Add tab",
  tabMenu: (name: string) => `More for the tab ${name}`,
  renameTab: "Rename",
  renameTabLabel: "Name",
  deleteTab: "Delete",
  deleteTabWhat: (name: string) => `the tab ${name} and everything in it`,
  // What the box before a delete names (components/app/ConfirmDelete.tsx).
  undoNote: "Undo brings it back.",
  deleteRowsWhat: (from: number, to: number) => (from === to ? `row ${from}` : `rows ${from} to ${to}`),
  deleteShownWhat: (n: number) => (n === 1 ? "the one row shown of those selected" : `the ${n} rows shown of those selected`),
  deleteColsWhat: (from: string, to: string) => (from === to ? `column ${from}` : `columns ${from} to ${to}`),
  clearWhat: "what is in the cells selected",
  chartWhat: "this chart",
  cancel: "Cancel",
  save: "Save",
  // A cell's look, the heading row and sorting.
  formatting: "The look of the cells selected",
  bold: "Bold",
  alignLeft: "Words to the left",
  alignCenter: "Words in the middle",
  alignRight: "Words to the right",
  numberFormat: "Number format",
  numberFormats: {
    automatic: "As typed",
    whole: "Whole number: 82",
    decimal1: "One decimal: 82.5",
    decimal2: "Two decimals: 82.50",
    grouped: "Grouped: 1,23,456",
    percent: "Per cent: 85%",
    percent1: "Decimal per cent: 85.5%",
    date: "Date: 15/11/2026",
  },
  freeze: "Freeze row",
  freezeHint: "Row 1 stays at the top while you scroll, and sorting leaves it in place.",
  sortAsc: "A–Z",
  sortDesc: "Z–A",
  sortAscLabel: (letter: string) => `Sort the rows by column ${letter}, A to Z, smallest number first`,
  sortDescLabel: (letter: string) => `Sort the rows by column ${letter}, Z to A, largest number first`,
  // The filter, on the person's own screen only.
  filter: "Filter",
  filterHint: "Hide rows on your screen only, by what a column shows. Anyone else opening the sheet still sees every row.",
  filterColumn: (letter: string) => `Filter column ${letter}`,
  filterColumnOn: (letter: string) => `Column ${letter} is filtered: change what it shows`,
  filterMenu: (letter: string) => `Show the rows where column ${letter} shows`,
  filterFind: "Find",
  filterAll: "Select all",
  filterNone: "Clear",
  filterBlank: "(Blank)",
  filterNoMatch: "No value matches.",
  filterApply: "OK",
  filterShowing: (shown: number, total: number) =>
    `The filter shows ${shown.toLocaleString("en-IN")} of ${total.toLocaleString("en-IN")} rows, on your screen only. Anyone else opening the sheet sees every row.`,
  filterOff: "Clear filter",
  // Charts, drawn on the grid beside their cells.
  addChart: "Add chart",
  addChartHint: "Draw a chart from the cells selected, or from the block of cells around the one selected",
  chartLabel: (title: string, type: ChartType, cells: string) => `${title || "Chart"}: ${chartTypeWords[type].toLowerCase()} chart of ${cells}`,
  chartTypes: chartTypeWords,
  chartType: "Kind of chart",
  chartTitle: "Title",
  chartTitlePlaceholder: "Add a title",
  chartCells: "Cells",
  chartCellsHint: "The cells the chart draws, written like A1:C7",
  chartDelete: "Delete the chart",
  chartDone: "Done",
  chartMove: "Drag to move the chart. Delete takes it away.",
  chartResize: "Drag to change the chart's size",
  chartOther: "Other",
  chartTable: (title: string) => `The values the chart ${title ? `"${title}" ` : ""}draws`,
  chartNoNumbers: "These cells hold no numbers to draw. Choose cells with numbers in the chart's Cells.",
  chartTooManySeries: `Only the first ${MAX_SERIES} columns of numbers are drawn.`,
  chartTooManyRows: `Only the first ${MAX_CATEGORIES} rows are drawn.`,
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
    sortNothing: "There is nothing to sort yet: fill in two or more rows, or select the rows to sort.",
    chartNoNumbers: "Select cells with numbers first, such as the names and marks of a test, then press Add chart.",
    chartsFull: `A tab holds up to ${MAX_CHARTS} charts.`,
    chartCells: "Write the cells as two cell names inside this tab, like A1:C7.",
    chartTitleLong: `A chart's title is up to ${MAX_CHART_TITLE} characters.`,
    pasteHidden: "Nothing was pasted: the filter hides some of the rows it would go into. Paste where every row shows, or turn off the filter first.",
    tabName: {
      empty: "Give the tab a name.",
      long: `A tab's name is up to ${MAX_TAB_NAME} characters.`,
      characters: "A tab's name can't have \\ / ? * [ ] : or start or end with '.",
      taken: "Another tab has that name.",
    },
  },
} as const;
