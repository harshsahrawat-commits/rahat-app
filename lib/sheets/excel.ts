/**
 * A Rahat sheet as an Excel file (the sheet plan, pull request 5;
 * docs/documents-plan.md, section 8). The owner chose on 9 November 2026 that
 * Rahat writes the file itself, charts included: free, at once, and the sheet
 * never leaves Rahat. Every tab becomes a worksheet of the same name, with
 * its values, its formulas in Excel's spelling with the results Rahat worked
 * out, its bold, alignment and number formats, its column widths, row 1 kept
 * in view, and its charts, which stay tied to their cells, so a mark changed
 * in Excel redraws the chart there too.
 *
 * exceljs (already Rahat's, for the marks export) writes the cells; it writes
 * no charts, so each chart is added to the file here as DrawingML, the XML
 * Excel itself writes for a chart: one drawing a worksheet, anchored to cells
 * as Excel anchors a chart, and one chart part each (ECMA-376, part 1,
 * sections 20 and 21). The chart reads its cells as Rahat's screen does
 * (chartLayout in ./chart.ts), in the charts' own palette, each bar and
 * slice labelled, and carries what it shows as well, so a reader that does
 * not work formulas out still draws it.
 *
 * A formula Excel could not read the same way is kept as its words instead,
 * so the file always opens cleanly: one Rahat cannot read (#ERROR!), one
 * that calls a function Rahat does not know, or one that names a tab the
 * sheet no longer has. Excel works every formula out again when the file
 * opens. Server only, as it loads exceljs.
 */

import { strFromU8, strToU8, unzipSync, zipSync, type Unzipped } from "fflate";
import { cellName, columnName, parseAreaName, type CellArea } from "./address";
import { calculate, type SheetValues } from "./calc";
import { axisSteps, CHART_COLOURS, chartData, chartLayout, pieSlices, type Chart, type ChartData } from "./chart";
import type { NumberFormat } from "./format";
import { parseFormula, tabPrefix, walk, writeFormula, type Node } from "./formula";
import { FUNCTIONS } from "./functions";
import { DEFAULT_WIDTH, type Sheet, type Tab } from "./model";
import { isError, type Value } from "./values";
import { SHEET_WORDS as sw } from "./words";

export const EXCEL_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** Each number format as Excel spells it. Indian grouping (1,23,456) takes Excel's own conditions, up to a crore and beyond. */
export const EXCEL_NUMBER_FORMATS: Record<NumberFormat, string> = {
  whole: "0",
  decimal1: "0.0",
  decimal2: "0.00",
  grouped: "[>=10000000]##\\,##\\,##\\,##0;[>=100000]##\\,##\\,##0;##,##0",
  percent: "0%",
  percent1: "0.0%",
  date: "dd/mm/yyyy",
};

/** Functions Excel added after 2007, which its files spell with "_xlfn." in front, or Excel shows #NAME?. */
const NEWER_FUNCTIONS = new Set(["CONCAT", "RANK.EQ"]);

/** The errors Excel itself has; Rahat's #ERROR! and #LOOP! are its own. */
type ExcelError = "#DIV/0!" | "#VALUE!" | "#REF!" | "#NAME?" | "#NUM!" | "#N/A";
const EXCEL_ERRORS: ReadonlySet<string> = new Set<ExcelError>(["#DIV/0!", "#VALUE!", "#REF!", "#NAME?", "#NUM!", "#N/A"]);

/** Excel's usual row, 15 points, in pixels; the screen's rows are 32 pixels tall. */
const EXCEL_ROW_PX = 20;
const SCREEN_ROW_PX = 32;
/** A column Excel's own width leaves alone: 8.43 characters, 64 pixels. */
const EXCEL_COLUMN_PX = 64;
const EMU_PER_PX = 9525;
const INK = "2A1518";
const RULE = "E5DCDD";

/** Characters XML cannot carry at all, which a pasted cell may hold: taken out, or Excel calls the file damaged. */
export function xmlSafe(text: string): string {
  // Control characters other than tab and line breaks, the two non-characters, and halves of a pair left alone.
  return text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "");
}

function esc(text: string): string {
  return xmlSafe(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/**
 * Each tab's name in the file: its own, except the one Excel keeps for itself
 * ("History"), which becomes "History 1" (or the first such name not taken).
 */
export function excelTabNames(sheet: Sheet): string[] {
  const taken = new Set(sheet.tabs.map((t) => t.name.toLowerCase()));
  return sheet.tabs.map((t) => {
    if (t.name.toLowerCase() !== "history") return t.name;
    for (let n = 1; ; n += 1) {
      const name = `${t.name} ${n}`;
      if (!taken.has(name.toLowerCase())) {
        taken.add(name.toLowerCase());
        return name;
      }
    }
  });
}

/**
 * A formula as an Excel file spells it, without its "=": newer functions with
 * "_xlfn.", tabs by their names in the file. Null when Excel could not read it
 * as Rahat does, and the cell keeps its words instead.
 */
export function excelFormula(formula: string, tabNames: ReadonlyMap<string, string>): string | null {
  const parsed = parseFormula(formula);
  if (!parsed.ok) return null;
  for (const n of walk(parsed.node)) {
    if (n.type === "call" && !Object.prototype.hasOwnProperty.call(FUNCTIONS, n.name)) return null;
    if ((n.type === "ref" || n.type === "range") && n.tab !== undefined && !tabNames.has(n.tab.toLowerCase())) return null;
    if (n.type === "error" && !EXCEL_ERRORS.has(n.value)) return null;
  }
  return writeFormula(forExcel(parsed.node, tabNames)).slice(1);
}

function forExcel(node: Node, tabNames: ReadonlyMap<string, string>): Node {
  switch (node.type) {
    case "ref":
    case "range":
      return node.tab === undefined ? node : { ...node, tab: tabNames.get(node.tab.toLowerCase())! };
    case "unary":
    case "percent":
    case "group":
      return { ...node, arg: forExcel(node.arg, tabNames) };
    case "binary":
      return { ...node, left: forExcel(node.left, tabNames), right: forExcel(node.right, tabNames) };
    case "call":
      return { ...node, name: NEWER_FUNCTIONS.has(node.name) ? `_xlfn.${node.name}` : node.name, args: node.args.map((a) => forExcel(a, tabNames)) };
    default:
      return node;
  }
}

/** A worked-out value as the file keeps a formula's last result; nothing for Rahat's own errors. */
function excelResult(v: Value | undefined): number | string | boolean | { error: ExcelError } | undefined {
  if (v === undefined || v === null) return undefined;
  if (isError(v)) return EXCEL_ERRORS.has(v.error) ? { error: v.error as ExcelError } : undefined;
  return typeof v === "string" ? xmlSafe(v) : v;
}

/** A column's width in Excel's own measure (characters of seven pixels, padding included), and back to pixels as Excel draws it. */
export function excelWidth(px: number): number {
  return Math.round((px / 7) * 256) / 256;
}
export function excelWidthPx(width: number): number {
  return Math.trunc(((256 * width + Math.trunc(128 / 7)) / 256) * 7);
}

/** The whole sheet as the bytes of an .xlsx file. */
export async function sheetExcel(sheet: Sheet, title?: string): Promise<Uint8Array> {
  const values = calculate(sheet);
  const names = excelTabNames(sheet);
  const byName = new Map(sheet.tabs.map((t, i) => [t.name.toLowerCase(), names[i]!]));

  // Imported here, so only a download pays for exceljs (as lib/xlsx.ts does).
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Rahat";
  wb.created = new Date();
  if (title) wb.title = xmlSafe(title);
  // Excel works every formula out again on opening, so its results are its own.
  wb.calcProperties.fullCalcOnLoad = true;

  sheet.tabs.forEach((tab, t) => {
    const ws = wb.addWorksheet(names[t]!, tab.freeze === 1 ? { views: [{ state: "frozen", ySplit: 1, topLeftCell: "A2" }] } : {});
    for (let c = 0; c < tab.cols; c += 1) ws.getColumn(c + 1).width = excelWidth(tab.widths?.[columnName(c)] ?? DEFAULT_WIDTH);
    const shown = values.get(tab.id);
    for (const [address, cell] of Object.entries(tab.cells)) {
      const target = ws.getCell(address);
      if (cell.f !== undefined) {
        const formula = excelFormula(cell.f, byName);
        const result = excelResult(shown?.get(address));
        target.value = formula === null ? xmlSafe(cell.f) : result === undefined ? { formula, date1904: false } : { formula, result, date1904: false };
      } else if (cell.v !== undefined) {
        target.value = typeof cell.v === "string" ? xmlSafe(cell.v) : cell.v;
      }
      if (cell.s?.b) target.font = { bold: true };
      if (cell.s?.al) target.alignment = { horizontal: cell.s.al };
      if (cell.s?.nf) target.numFmt = EXCEL_NUMBER_FORMATS[cell.s.nf];
    }
  });

  const written = unzipSync(new Uint8Array(await wb.xlsx.writeBuffer()));
  addCharts(written, sheet, values, names);
  return pack(written);
}

/** The parts packed again, [Content_Types].xml first as Office writes it, without the folders' own entries. */
function pack(files: Unzipped): Uint8Array {
  const ordered: Unzipped = {};
  const types = files["[Content_Types].xml"];
  if (types) ordered["[Content_Types].xml"] = types;
  for (const [name, bytes] of Object.entries(files)) {
    if (name === "[Content_Types].xml" || name.endsWith("/")) continue;
    ordered[name] = bytes;
  }
  return zipSync(ordered, { level: 6 });
}

/** Excel's later elements of a worksheet, which a drawing goes before (ECMA-376, CT_Worksheet). */
const AFTER_DRAWING = ["<legacyDrawing", "<legacyDrawingHF", "<picture", "<oleObjects", "<controls", "<webPublishItems", "<tableParts", "<extLst", "</worksheet>"];

/** Each tab's charts put into the file: a drawing a worksheet, a part a chart, and the relationships and types that tie them in. */
function addCharts(files: Unzipped, sheet: Sheet, values: SheetValues, names: string[]): void {
  const overrides: string[] = [];
  let chartNo = 0;
  let drawingNo = 0;
  sheet.tabs.forEach((tab, t) => {
    if (!tab.charts?.length) return;
    const sheetPath = `xl/worksheets/sheet${t + 1}.xml`;
    const sheetXml = files[sheetPath];
    if (!sheetXml) throw new Error(`excel: ${sheetPath} is missing`);
    drawingNo += 1;
    const anchors: string[] = [];
    const drawingRels: string[] = [];
    tab.charts.forEach((chart, i) => {
      chartNo += 1;
      files[`xl/charts/chart${chartNo}.xml`] = strToU8(chartXml(chart, tab, names[t]!, values));
      overrides.push(`<Override PartName="/xl/charts/chart${chartNo}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`);
      drawingRels.push(`<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart${chartNo}.xml"/>`);
      anchors.push(anchorXml(chart, tab, i));
    });
    files[`xl/drawings/drawing${drawingNo}.xml`] = strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">${anchors.join("")}</xdr:wsDr>`,
    );
    files[`xl/drawings/_rels/drawing${drawingNo}.xml.rels`] = strToU8(relationships(drawingRels));
    overrides.push(`<Override PartName="/xl/drawings/drawing${drawingNo}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`);

    // The worksheet points at its drawing.
    const relsPath = `xl/worksheets/_rels/sheet${t + 1}.xml.rels`;
    const rel = `<Relationship Id="rIdRahatDrawing" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing${drawingNo}.xml"/>`;
    const rels = files[relsPath];
    files[relsPath] = strToU8(rels ? strFromU8(rels).replace("</Relationships>", `${rel}</Relationships>`) : relationships([rel]));
    let xml = strFromU8(sheetXml);
    if (!/<worksheet[^>]*\sxmlns:r=/.test(xml)) {
      xml = xml.replace("<worksheet ", '<worksheet xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ');
    }
    const at = Math.min(...AFTER_DRAWING.map((tag) => xml.indexOf(tag)).filter((i) => i >= 0));
    files[sheetPath] = strToU8(`${xml.slice(0, at)}<drawing r:id="rIdRahatDrawing"/>${xml.slice(at)}`);
  });
  if (!overrides.length) return;
  const types = strFromU8(files["[Content_Types].xml"]!);
  files["[Content_Types].xml"] = strToU8(types.replace("</Types>", `${overrides.join("")}</Types>`));
}

function relationships(rels: string[]): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join("")}</Relationships>`;
}

/**
 * Where a chart sits: from its corner cell and the distance into it to the
 * cell its far corner reaches, at its size in pixels, over Excel's columns
 * (the tab's widths) and Excel's rows, which are shorter than the screen's.
 */
export function chartAnchor(chart: Chart, tab: Tab): { from: { col: number; colOff: number; row: number; rowOff: number }; to: { col: number; colOff: number; row: number; rowOff: number } } {
  const colPx = (c: number) => (c < tab.cols ? excelWidthPx(excelWidth(tab.widths?.[columnName(c)] ?? DEFAULT_WIDTH)) : EXCEL_COLUMN_PX);
  const dx = Math.min(chart.dx, colPx(chart.col) - 1);
  const dy = Math.min(Math.round((chart.dy * EXCEL_ROW_PX) / SCREEN_ROW_PX), EXCEL_ROW_PX - 1);
  let col = chart.col;
  let x = dx + chart.w;
  while (x >= colPx(col)) {
    x -= colPx(col);
    col += 1;
  }
  let row = chart.row;
  let y = dy + chart.h;
  while (y >= EXCEL_ROW_PX) {
    y -= EXCEL_ROW_PX;
    row += 1;
  }
  return { from: { col: chart.col, colOff: dx, row: chart.row, rowOff: dy }, to: { col, colOff: x, row, rowOff: y } };
}

function anchorXml(chart: Chart, tab: Tab, i: number): string {
  const { from, to } = chartAnchor(chart, tab);
  const corner = (tag: string, p: typeof from) =>
    `<xdr:${tag}><xdr:col>${p.col}</xdr:col><xdr:colOff>${p.colOff * EMU_PER_PX}</xdr:colOff><xdr:row>${p.row}</xdr:row><xdr:rowOff>${p.rowOff * EMU_PER_PX}</xdr:rowOff></xdr:${tag}>`;
  return (
    `<xdr:twoCellAnchor editAs="oneCell">${corner("from", from)}${corner("to", to)}` +
    `<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${i + 2}" name="${esc(chart.title ?? `Chart ${i + 1}`)}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>` +
    `<xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>` +
    `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="rId${i + 1}"/></a:graphicData></a:graphic>` +
    `</xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>`
  );
}

const fill = (hex: string) => `<a:solidFill><a:srgbClr val="${hex.replace("#", "")}"/></a:solidFill>`;
const flag = (tag: string, on: boolean) => `<c:${tag} val="${on ? 1 : 0}"/>`;
const pts = (items: (string | number | null)[]) =>
  items.map((v, i) => (v === null ? "" : `<c:pt idx="${i}"><c:v>${typeof v === "number" ? String(v) : esc(v)}</c:v></c:pt>`)).join("");
const strCache = (items: string[]) => `<c:strCache><c:ptCount val="${items.length}"/>${pts(items)}</c:strCache>`;
const numCache = (items: (number | null)[], format: string) => `<c:numCache><c:formatCode>${esc(format)}</c:formatCode><c:ptCount val="${items.length}"/>${pts(items)}</c:numCache>`;

/** Data labels: the value (or a pie's share) in ink, where Excel finds room. */
function labelsXml(kind: "value" | "line" | "share"): string {
  const format = kind === "share" ? `<c:numFmt formatCode="0%" sourceLinked="0"/>` : `<c:numFmt formatCode="General" sourceLinked="1"/>`;
  const place = kind === "share" ? "bestFit" : kind === "line" ? "t" : "outEnd";
  return (
    `<c:dLbls>${format}<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr><c:dLblPos val="${place}"/>` +
    `${flag("showLegendKey", false)}${flag("showVal", kind !== "share")}${flag("showCatName", false)}${flag("showSerName", false)}${flag("showPercent", kind === "share")}${flag("showBubbleSize", false)}</c:dLbls>`
  );
}

function titleXml(text: string, look: ChartLook): string {
  const sz = look.titleSize * 100;
  return (
    `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${sz}" b="1">${fill(look.ink)}</a:defRPr></a:pPr>` +
    `<a:r><a:rPr lang="en-IN" sz="${sz}" b="1">${fill(look.ink)}</a:rPr><a:t>${esc(text)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>`
  );
}

/**
 * A chart's colours and type sizes: the sheet's own in an Excel file (ink on
 * white, 10 point words, a 14 point title), and a slide's theme and sizes when
 * a presentation's PowerPoint file carries the chart (lib/slides/pptx.ts);
 * `paper` null leaves the chart see-through, on the slide's background, and
 * `ring` is what a pie's slices are parted with. `scale` writes the value
 * axis's top, bottom and step as the screen picks them (axisSteps), so a
 * slide's chart reads 0 to 100 in 25s in Google Slides and PowerPoint as it
 * does on the slide, where each app would otherwise pick its own (0 to 120);
 * the Excel download leaves the scale to Excel, as it always has.
 */
export type ChartLook = { ink: string; rule: string; paper: string | null; ring: string; textSize: number; titleSize: number; scale: boolean };
export const SHEET_CHART_LOOK: ChartLook = { ink: INK, rule: RULE, paper: "FFFFFF", ring: "FFFFFF", textSize: 10, titleSize: 14, scale: false };

/**
 * One chart part: the chart's kind, its series tied to their cells with what
 * they show beside, its colours and labels, as the screen draws it
 * (components/documents/sheet/SheetChart.tsx).
 */
export function chartXml(chart: Pick<Chart, "type" | "range" | "title">, tab: Tab, tabName: string, values: SheetValues, look: ChartLook = SHEET_CHART_LOOK): string {
  const area: CellArea = parseAreaName(chart.range) ?? { top: 0, left: 0, bottom: 0, right: 0 };
  const layout = chartLayout(tab, values, area);
  const data = chartData(tab, values, area);
  // With nothing to draw, the chart still reads every row under its headings, so filling them in Excel draws it.
  const rows = layout.rows.length ? layout.rows : Array.from({ length: area.bottom - layout.dataTop + 1 }, (_, i) => layout.dataTop + i);
  const at = (row: number, col: number) => `$${columnName(col)}$${row + 1}`;
  const ref = (r1: number, c1: number, r2: number, c2: number) => `${tabPrefix(tabName)}${at(r1, c1)}${r1 === r2 && c1 === c2 ? "" : `:${at(r2, c2)}`}`;
  const top = rows[0]!;
  const bottom = rows[rows.length - 1]!;
  const has = layout.rows.length > 0;
  const categories = has ? data.categories : rows.map((r) => (layout.labels ? "" : String(r + 1)));
  const valuesOf = (s: number) => (has ? data.series[s]!.values : rows.map(() => null));
  const catXml = layout.labels
    ? `<c:cat><c:strRef><c:f>${esc(ref(top, area.left, bottom, area.left))}</c:f>${strCache(categories)}</c:strRef></c:cat>`
    : `<c:cat><c:strLit><c:ptCount val="${categories.length}"/>${pts(categories)}</c:strLit></c:cat>`;
  const formatOf = (s: number) => {
    const nf = data.formats[s];
    return nf ? EXCEL_NUMBER_FORMATS[nf] : "General";
  };
  const nameXml = (s: number, col: number) => {
    const heading = values.get(tab.id)?.get(cellName({ row: area.top, col }));
    const headed = layout.header && heading !== undefined && heading !== null && heading !== "";
    const name = data.series[s]!.name;
    return headed ? `<c:tx><c:strRef><c:f>${esc(ref(area.top, col, area.top, col))}</c:f>${strCache([name])}</c:strRef></c:tx>` : `<c:tx><c:v>${esc(name)}</c:v></c:tx>`;
  };
  const valXml = (s: number, col: number) => `<c:val><c:numRef><c:f>${esc(ref(top, col, bottom, col))}</c:f>${numCache(valuesOf(s), formatOf(s))}</c:numRef></c:val>`;

  const seriesCount = layout.lastCol - layout.from + 1;
  const pie = chart.type === "pie";
  let plot: string;
  if (pie) {
    plot = `<c:pieChart>${flag("varyColors", true)}${pieSeries(data, nameXml(0, layout.from), catXml, valXml(0, layout.from), look.ring)}<c:firstSliceAng val="0"/></c:pieChart>`;
  } else {
    const series = Array.from({ length: seriesCount }, (_, s) => {
      const col = layout.from + s;
      const colour = CHART_COLOURS[s]!;
      const head = `<c:idx val="${s}"/><c:order val="${s}"/>${nameXml(s, col)}`;
      if (chart.type === "line") {
        return (
          `<c:ser>${head}<c:spPr><a:ln w="28575" cap="rnd">${fill(colour)}<a:round/></a:ln></c:spPr>` +
          `<c:marker><c:symbol val="circle"/><c:size val="5"/><c:spPr>${fill(colour)}<a:ln>${fill(colour)}</a:ln></c:spPr></c:marker>` +
          `${seriesCount === 1 ? labelsXml("line") : ""}${catXml}${valXml(s, col)}${flag("smooth", false)}</c:ser>`
        );
      }
      return `<c:ser>${head}<c:spPr>${fill(colour)}</c:spPr>${flag("invertIfNegative", false)}${labelsXml("value")}${catXml}${valXml(s, col)}</c:ser>`;
    }).join("");
    const horizontal = chart.type === "bar";
    const grid = `<c:majorGridlines><c:spPr><a:ln w="9525">${fill(look.rule)}</a:ln></c:spPr></c:majorGridlines>`;
    const axisText = `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${look.textSize * 100}">${fill(look.ink)}</a:defRPr></a:pPr><a:endParaRPr lang="en-IN"/></a:p></c:txPr>`;
    const line = `<c:spPr><a:ln w="9525">${fill(look.rule)}</a:ln></c:spPr>`;
    // The screen's own scale (SheetChart.tsx, range()), from every series' numbers and 0.
    let low = 0;
    let high = 0;
    for (const sr of has ? data.series : []) {
      for (const v of sr.values) {
        if (v === null) continue;
        low = Math.min(low, v);
        high = Math.max(high, v);
      }
    }
    const steps = look.scale && has ? axisSteps(low, high, 4) : null;
    const scaling = steps ? `<c:max val="${steps.max}"/><c:min val="${steps.min}"/>` : "";
    const unit = steps ? `<c:majorUnit val="${steps.step}"/>` : "";
    const kind =
      chart.type === "line"
        ? `<c:lineChart><c:grouping val="standard"/>${flag("varyColors", false)}${series}<c:marker val="1"/><c:axId val="1001"/><c:axId val="1002"/></c:lineChart>`
        : `<c:barChart><c:barDir val="${horizontal ? "bar" : "col"}"/><c:grouping val="clustered"/>${flag("varyColors", false)}${series}<c:gapWidth val="80"/><c:axId val="1001"/><c:axId val="1002"/></c:barChart>`;
    // A bar chart lists its first category at the top, as the screen does.
    plot =
      kind +
      `<c:catAx><c:axId val="1001"/><c:scaling><c:orientation val="${horizontal ? "maxMin" : "minMax"}"/></c:scaling>${flag("delete", false)}<c:axPos val="${horizontal ? "l" : "b"}"/>` +
      `<c:numFmt formatCode="General" sourceLinked="1"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>${line}${axisText}` +
      `<c:crossAx val="1002"/><c:crosses val="autoZero"/>${flag("auto", true)}<c:lblAlgn val="ctr"/><c:lblOffset val="100"/>${flag("noMultiLvlLbl", false)}</c:catAx>` +
      `<c:valAx><c:axId val="1002"/><c:scaling><c:orientation val="minMax"/>${scaling}</c:scaling>${flag("delete", false)}<c:axPos val="${horizontal ? "b" : "l"}"/>${grid}` +
      `<c:numFmt formatCode="${esc(formatOf(0))}" sourceLinked="1"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln><a:noFill/></a:ln></c:spPr>${axisText}` +
      `<c:crossAx val="1001"/><c:crosses val="${horizontal ? "max" : "autoZero"}"/><c:crossBetween val="between"/>${unit}</c:valAx>`;
  }

  // One series needs no legend: the title names it, or its own name stands in for one, as on the screen.
  const title = chart.title ?? (pie || seriesCount === 1 ? data.series[0]!.name : "");
  const legend = pie || seriesCount > 1 ? `<c:legend><c:legendPos val="${pie ? "r" : "t"}"/><c:overlay val="0"/></c:legend>` : "";
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<c:date1904 val="0"/><c:lang val="en-IN"/>${flag("roundedCorners", false)}` +
    `<c:chart>${title ? titleXml(title, look) : ""}${flag("autoTitleDeleted", !title)}<c:plotArea><c:layout/>${plot}</c:plotArea>${legend}${flag("plotVisOnly", true)}<c:dispBlanksAs val="gap"/></c:chart>` +
    (look.paper ? `<c:spPr>${fill(look.paper)}<a:ln w="9525">${fill(look.rule)}</a:ln></c:spPr>` : `<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>`) +
    `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${look.textSize * 100}">${fill(look.ink)}</a:defRPr></a:pPr><a:endParaRPr lang="en-IN"/></a:p></c:txPr>` +
    `</c:chartSpace>`
  );
}

/**
 * A pie's one series. Its slices take the palette in order, those above 0
 * only, as on the screen; past eight, the screen folds the smallest into
 * "Other" (pieSlices), so the file draws those same slices, written out
 * rather than tied to the cells.
 */
function pieSeries(data: ChartData, name: string, catXml: string, valXml: string, ring: string): string {
  const first = data.series[0]?.values ?? [];
  const positive = first.filter((v) => v !== null && v > 0).length;
  const head = `<c:idx val="0"/><c:order val="0"/>${name}`;
  const sliceFill = (i: number, colour: string) => `<c:dPt><c:idx val="${i}"/><c:bubble3D val="0"/><c:spPr>${fill(colour)}<a:ln w="12700">${fill(ring)}</a:ln></c:spPr></c:dPt>`;
  if (positive > CHART_COLOURS.length) {
    const slices = pieSlices(data, sw.chartOther);
    return (
      `<c:ser>${head}${slices.map((s, i) => sliceFill(i, s.colour)).join("")}${labelsXml("share")}` +
      `<c:cat><c:strLit><c:ptCount val="${slices.length}"/>${pts(slices.map((s) => s.name))}</c:strLit></c:cat>` +
      `<c:val><c:numLit><c:formatCode>General</c:formatCode><c:ptCount val="${slices.length}"/>${pts(slices.map((s) => s.value))}</c:numLit></c:val></c:ser>`
    );
  }
  let k = 0;
  const dpts = first.map((v, i) => (v !== null && v > 0 ? sliceFill(i, CHART_COLOURS[k++]!) : "")).join("");
  return `<c:ser>${head}${dpts}${labelsXml("share")}${catXml}${valXml}</c:ser>`;
}
