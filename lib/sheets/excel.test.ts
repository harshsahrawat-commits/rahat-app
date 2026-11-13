// A Rahat sheet as an Excel file (excel.ts): its cells, formulas, looks, widths, row 1 kept in
// view and charts, read back from the file's own parts and through exceljs, as Excel would.

import ExcelJS from "exceljs";
import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { calculate } from "./calc";
import { chartAnchor, chartXml, excelFormula, excelTabNames, excelWidth, sheetExcel, xmlSafe } from "./excel";
import type { Chart } from "./chart";
import type { Cell, Sheet, Tab } from "./model";

const chart = (id: string, type: Chart["type"], range: string, row: number, col: number, title?: string): Chart => ({
  id,
  type,
  range,
  row,
  col,
  dx: 0,
  dy: 0,
  w: 480,
  h: 300,
  ...(title ? { title } : {}),
});

/** Unit Test 2 for 4-A: marks, totals, grades and the charts a Class teacher would add. */
function resultSheet(): Sheet {
  const cells: Record<string, Cell> = {
    A1: { v: "Name", s: { b: true } },
    B1: { v: "English", s: { b: true } },
    C1: { v: "Hindi", s: { b: true } },
    D1: { v: "Maths", s: { b: true } },
    E1: { v: "Total", s: { b: true, al: "center" } },
    F1: { v: "Grade", s: { b: true } },
    G1: { v: "Joined" },
    A8: { v: "Average", s: { b: true } },
    B8: { f: "=AVERAGE(B2:B7)", s: { nf: "decimal1" } },
    C9: { v: 0.85, s: { nf: "percent" } },
    D9: { v: 1234567, s: { nf: "grouped" } },
    G2: { v: 46341, s: { nf: "date" } },
    H2: { f: '=CONCAT(A2," ",F2)' },
    H3: { f: "=RANK.EQ(E2,$E$2:$E$7)" },
    H4: { f: "=VLOOKUP(A2,A2:B7,2,FALSE)" },
    H5: { f: "=1/0" },
    H6: { f: "=H6+1" },
    H7: { f: "=History!A1&Grades!B2" },
    H8: { f: "=Missing!A1" },
    H9: { v: "=HYPERLINK(1)" },
  };
  const children: [string, number, number, number][] = [
    ["Aarav Sharma", 78, 85, 92],
    ["Diya Patel", 88, 91, 79],
    ["Kabir Singh", 65, 72, 70],
    ["Meera Iyer", 95, 89, 98],
    ["Rohan Gupta", 55, 61, 58],
    ["Sana Khan", 82, 77, 85],
  ];
  children.forEach(([name, en, hi, ma], i) => {
    const r = i + 2;
    cells[`A${r}`] = { v: name };
    cells[`B${r}`] = { v: en };
    cells[`C${r}`] = { v: hi };
    cells[`D${r}`] = { v: ma };
    cells[`E${r}`] = { f: `=SUM(B${r}:D${r})` };
    cells[`F${r}`] = { f: `=IF(E${r}>=250,"A1",IF(E${r}>=220,"A2","B1"))` };
  });
  const marks: Tab = {
    id: "marks",
    name: "Unit Test 2",
    rows: 100,
    cols: 26,
    freeze: 1,
    widths: { A: 180, H: 240 },
    cells,
    charts: [chart("c1", "column", "A1:D7", 0, 9, "Marks by subject"), chart("c2", "line", "A1:B7", 16, 9)],
  };
  const grades: Tab = {
    id: "grades",
    name: "Grades",
    rows: 100,
    cols: 26,
    cells: {
      A1: { v: "Grade" },
      B1: { v: "Children" },
      A2: { v: "A1" },
      B2: { f: "=COUNTIF('Unit Test 2'!F2:F7,\"A1\")" },
      A3: { v: "A2" },
      B3: { f: "=COUNTIF('Unit Test 2'!F2:F7,\"A2\")" },
      A4: { v: "B1" },
      B4: { f: "=COUNTIF('Unit Test 2'!F2:F7,\"B1\")" },
    },
    charts: [chart("c3", "pie", "A1:B4", 0, 3, "Grades"), chart("c4", "bar", "A1:B4", 16, 3)],
  };
  const history: Tab = { id: "history", name: "History", rows: 10, cols: 5, cells: { A1: { v: "Mughal empire" } } };
  return { type: "sheet", version: 1, tabs: [marks, grades, history] };
}

async function parts(sheet: Sheet) {
  const bytes = await sheetExcel(sheet, "Unit Test 2, 4-A");
  const files = unzipSync(bytes);
  const text = (name: string) => {
    const f = files[name];
    if (!f) throw new Error(`missing ${name}`);
    return strFromU8(f);
  };
  return { bytes, files, text };
}

describe("a formula in the file", () => {
  const names = new Map([
    ["unit test 2", "Unit Test 2"],
    ["history", "History 1"],
  ]);

  it("is written in Excel's spelling, newer functions with _xlfn. and tabs by their names in the file", () => {
    expect(excelFormula("=SUM(B2:D2)", names)).toBe("SUM(B2:D2)");
    expect(excelFormula('=CONCAT(A2," ",F2)', names)).toBe('_xlfn.CONCAT(A2," ",F2)');
    expect(excelFormula("=RANK.EQ(E2,$E$2:$E$7)", names)).toBe("_xlfn.RANK.EQ(E2,$E$2:$E$7)");
    expect(excelFormula("=RANK(E2,$E$2:$E$7)", names)).toBe("RANK(E2,$E$2:$E$7)");
    expect(excelFormula("='unit test 2'!C2*2%", names)).toBe("'Unit Test 2'!C2*2%");
    expect(excelFormula("=History!A1", names)).toBe("'History 1'!A1");
  });

  it("is kept as words when Excel could not read it as Rahat does", () => {
    expect(excelFormula("=VLOOKUP(A2,A2:B7,2,FALSE)", names)).toBeNull();
    expect(excelFormula("=Missing!A1", names)).toBeNull();
    expect(excelFormula("=SUM(A:A)", names)).toBeNull();
    expect(excelFormula("=#LOOP!", names)).toBeNull();
    expect(excelFormula("=#REF!+1", names)).toBe("#REF!+1");
  });
});

describe("the file's names and sizes", () => {
  it("renames only the tab Excel keeps for itself", () => {
    const sheet = resultSheet();
    expect(excelTabNames(sheet)).toEqual(["Unit Test 2", "Grades", "History 1"]);
    sheet.tabs.push({ id: "h1", name: "History 1", rows: 1, cols: 1, cells: {} });
    expect(excelTabNames(sheet)).toEqual(["Unit Test 2", "Grades", "History 2", "History 1"]);
  });

  it("measures a column as Excel does: 100 pixels on the screen are 100 in Excel", () => {
    expect(excelWidth(100)).toBeCloseTo(14.29, 2);
    expect(excelWidth(64)).toBeCloseTo(9.14, 2);
  });

  it("anchors a chart to the cell its corner sits in, reaching over Excel's shorter rows", () => {
    const tab = resultSheet().tabs[0]!;
    const at = chartAnchor({ ...chart("x", "column", "A1:D7", 2, 9), dx: 50, dy: 16 }, tab);
    // Columns J onwards are 100 pixels wide; Excel's rows are 20 pixels, the screen's 32.
    expect(at.from).toEqual({ col: 9, colOff: 50, row: 2, rowOff: 10 });
    expect(at.to).toEqual({ col: 14, colOff: 30, row: 17, rowOff: 10 });
  });

  it("takes out characters XML cannot carry", () => {
    expect(xmlSafe("Aarav\u0007 \u0001Sharma\ttab")).toBe("Aarav Sharma\ttab");
    expect(xmlSafe("😀 \uD83D")).toBe("😀 ");
  });
});

describe("the Excel file", () => {
  it("holds every tab with its values, formulas and their results, looks, widths and kept row", async () => {
    const { bytes, text } = await parts(resultSheet());
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(bytes) as unknown as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Unit Test 2", "Grades", "History 1"]);
    const ws = wb.getWorksheet("Unit Test 2")!;
    expect(ws.getCell("A2").value).toBe("Aarav Sharma");
    expect(ws.getCell("E2").value).toEqual({ formula: "SUM(B2:D2)", result: 255 });
    expect(ws.getCell("F2").value).toEqual({ formula: 'IF(E2>=250,"A1",IF(E2>=220,"A2","B1"))', result: "A1" });
    expect(ws.getCell("H2").value).toEqual({ formula: '_xlfn.CONCAT(A2," ",F2)', result: "Aarav Sharma A1" });
    expect(ws.getCell("H5").value).toEqual({ formula: "1/0", result: { error: "#DIV/0!" } });
    // A loop is left for Excel to say so; a formula Excel would read otherwise keeps its words.
    expect(ws.getCell("H6").value).toEqual({ formula: "H6+1" });
    expect(ws.getCell("H4").value).toBe("=VLOOKUP(A2,A2:B7,2,FALSE)");
    expect(ws.getCell("H8").value).toBe("=Missing!A1");
    expect(ws.getCell("H7").value).toEqual({ formula: "'History 1'!A1&Grades!B2", result: "Mughal empire3" });
    // Words that look like a formula stay words.
    expect(ws.getCell("H9").value).toBe("=HYPERLINK(1)");
    expect(ws.getCell("A1").font?.bold).toBe(true);
    expect(ws.getCell("E1").alignment?.horizontal).toBe("center");
    expect(ws.getCell("B8").numFmt).toBe("0.0");
    expect(ws.getCell("C9").numFmt).toBe("0%");
    expect(ws.getCell("G2").numFmt).toBe("dd/mm/yyyy");
    // Indian grouping keeps its literal commas in the file (exceljs drops the backslashes as it reads).
    expect(text("xl/styles.xml")).toContain('formatCode="[&gt;=10000000]##\\,##\\,##\\,##0;[&gt;=100000]##\\,##\\,##0;##,##0"');
    expect(ws.getColumn(1).width).toBeCloseTo(180 / 7, 1);
    expect(ws.getColumn(2).width).toBeCloseTo(100 / 7, 1);
    expect(ws.views[0]).toMatchObject({ state: "frozen", ySplit: 1 });
    expect(wb.getWorksheet("Grades")!.views?.[0]?.state).not.toBe("frozen");
    expect(wb.getWorksheet("Grades")!.getCell("B2").value).toEqual({ formula: "COUNTIF('Unit Test 2'!F2:F7,\"A1\")", result: 3 });
  });

  it("carries the charts as Excel's own parts, tied in by relationships and types", async () => {
    const { files, text } = await parts(resultSheet());
    expect(Object.keys(files)[0]).toBe("[Content_Types].xml");
    expect(Object.keys(files).some((n) => n.endsWith("/"))).toBe(false);
    const types = text("[Content_Types].xml");
    for (const n of [1, 2, 3, 4]) expect(types).toContain(`<Override PartName="/xl/charts/chart${n}.xml"`);
    expect(types).toContain('<Override PartName="/xl/drawings/drawing1.xml"');
    expect(types).toContain('<Override PartName="/xl/drawings/drawing2.xml"');
    // Each worksheet with charts points at its drawing, just before its end, after the page set-up.
    const sheet1 = text("xl/worksheets/sheet1.xml");
    expect(sheet1).toMatch(/<pageSetup[^>]*\/><drawing r:id="rIdRahatDrawing"\/><\/worksheet>$/);
    expect(text("xl/worksheets/_rels/sheet1.xml.rels")).toContain('Target="../drawings/drawing1.xml"');
    expect(text("xl/worksheets/sheet3.xml")).not.toContain("<drawing");
    expect(files["xl/worksheets/_rels/sheet3.xml.rels"]).toBeUndefined();
    const drawing = text("xl/drawings/drawing1.xml");
    expect(drawing.match(/<xdr:twoCellAnchor /g)).toHaveLength(2);
    expect(drawing).toContain("<xdr:from><xdr:col>9</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>0</xdr:row>");
    expect(text("xl/drawings/_rels/drawing1.xml.rels")).toContain('Target="../charts/chart2.xml"');
  });

});

describe("a chart in the file", () => {
  const sheet = resultSheet();
  const values = calculate(sheet);
  const [marks, grades] = sheet.tabs as [Tab, Tab];

  it("ties a column chart's series to their cells, names them by the headings and colours them as the screen does", () => {
    const xml = chartXml(marks.charts![0]!, marks, "Unit Test 2", values);
    expect(xml).toContain('<c:barDir val="col"/>');
    expect(xml.match(/<c:ser>/g)).toHaveLength(3);
    expect(xml).toContain("<c:f>'Unit Test 2'!$A$2:$A$7</c:f>");
    expect(xml).toContain("<c:f>'Unit Test 2'!$B$1</c:f>");
    expect(xml).toContain("<c:f>'Unit Test 2'!$D$2:$D$7</c:f>");
    expect(xml).toContain('<c:pt idx="0"><c:v>Aarav Sharma</c:v></c:pt>');
    expect(xml).toContain('<c:pt idx="3"><c:v>95</c:v></c:pt>');
    expect(xml).toContain('<a:srgbClr val="B33A5A"/>');
    expect(xml).toContain('<a:srgbClr val="968A8C"/>');
    expect(xml).toContain('<a:srgbClr val="2A78D6"/>');
    expect(xml).toContain("<a:t>Marks by subject</a:t>");
    expect(xml).toContain('<c:showVal val="1"/>');
    expect(xml).toContain('<c:legendPos val="t"/>');
    expect(xml).toContain('<c:roundedCorners val="0"/>');
    // An Excel file leaves the scale to Excel; only a slide's chart writes its own (lib/slides/pptx-chart.ts).
    expect(xml).toContain('<c:scaling><c:orientation val="minMax"/></c:scaling>');
    expect(xml).not.toContain("<c:majorUnit");
  });

  it("titles a one-series chart with its series' name, with no legend", () => {
    const xml = chartXml(marks.charts![1]!, marks, "Unit Test 2", values);
    expect(xml).toContain("<c:lineChart>");
    expect(xml).toContain("<a:t>English</a:t>");
    expect(xml).not.toContain("<c:legend>");
  });

  it("colours a pie's slices one by one and labels each with its share", () => {
    const xml = chartXml(grades.charts![0]!, grades, "Grades", values);
    expect(xml).toContain("<c:pieChart>");
    expect(xml).toContain('<c:varyColors val="1"/>');
    expect(xml.match(/<c:dPt>/g)).toHaveLength(3);
    expect(xml).toContain('<c:showPercent val="1"/>');
    expect(xml).toContain("<c:f>Grades!$B$2:$B$4</c:f>");
  });

  it("lists a bar chart's first category at the top, as the screen does", () => {
    const xml = chartXml(grades.charts![1]!, grades, "Grades", values);
    expect(xml).toContain('<c:barDir val="bar"/>');
    expect(xml).toContain('<c:orientation val="maxMin"/>');
    expect(xml).toContain('<c:crosses val="max"/>');
  });

  it("draws a pie of more than eight slices as the screen does, the smallest folded into Other", () => {
    const cells: Record<string, Cell> = { A1: { v: "Section" }, B1: { v: "Children" } };
    for (let i = 0; i < 10; i += 1) {
      cells[`A${i + 2}`] = { v: `4-${String.fromCharCode(65 + i)}` };
      cells[`B${i + 2}`] = { v: 40 - i };
    }
    const tab: Tab = { id: "t", name: "Sections", rows: 20, cols: 5, cells, charts: [chart("p", "pie", "A1:B11", 0, 3)] };
    const pieSheet: Sheet = { type: "sheet", version: 1, tabs: [tab] };
    const xml = chartXml(tab.charts![0]!, tab, "Sections", calculate(pieSheet));
    expect(xml).toContain("<c:strLit>");
    expect(xml).toContain("<c:v>Other</c:v>");
    expect(xml.match(/<c:dPt>/g)).toHaveLength(8);
    expect(xml).not.toContain("<c:numRef>");
  });

  it("numbers the rows when no column names the categories, and still ties an empty chart to its cells", () => {
    const tab: Tab = { id: "t", name: "Sheet 1", rows: 20, cols: 5, cells: { A1: { v: "Marks" }, A2: { v: 4 }, A3: { v: 7 } }, charts: [chart("n", "column", "A1:A3", 0, 3)] };
    const s: Sheet = { type: "sheet", version: 1, tabs: [tab] };
    const xml = chartXml(tab.charts![0]!, tab, "Sheet 1", calculate(s));
    expect(xml).toContain('<c:strLit><c:ptCount val="2"/><c:pt idx="0"><c:v>2</c:v></c:pt><c:pt idx="1"><c:v>3</c:v></c:pt></c:strLit>');
    const empty: Tab = { ...tab, cells: { A1: { v: "Marks" } }, charts: [chart("e", "column", "A1:A5", 0, 3)] };
    const xml2 = chartXml(empty.charts![0]!, empty, "Sheet 1", calculate({ ...s, tabs: [empty] }));
    expect(xml2).toContain("<c:f>'Sheet 1'!$A$2:$A$5</c:f>");
  });
});
