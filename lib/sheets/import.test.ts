// A Rahat sheet made from an uploaded Excel or CSV file (import.ts): values, the formulas Rahat
// knows, number formats, tabs and widths come across; what Rahat cannot work out the same way
// keeps its last result, and what does not fit is left out and counted. Each Excel file is
// written by exceljs, as a teacher's would be by Excel, and read back from its bytes.

import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { calculate } from "./calc";
import { sheetExcel } from "./excel";
import { formatFromExcel, formulaFromExcel, sheetFromCsv, sheetFromExcel } from "./import";
import type { Sheet } from "./model";

async function bytesOf(wb: ExcelJS.Workbook): Promise<Uint8Array> {
  return new Uint8Array(await wb.xlsx.writeBuffer());
}

const csv = (text: string) => new TextEncoder().encode(text);

function ok(result: Awaited<ReturnType<typeof sheetFromExcel>>): Extract<typeof result, { ok: true }> {
  if (!result.ok) throw new Error(`not made: ${result.problem}`);
  return result;
}

describe("formulaFromExcel: a formula from a file, as Rahat keeps it", () => {
  const tabs = new Set(["marks", "unit test 1"]);

  it("keeps a formula Rahat knows, written as Excel writes it", () => {
    expect(formulaFromExcel("SUM(B2:D2)", tabs)).toBe("=SUM(B2:D2)");
    expect(formulaFromExcel("'Unit Test 1'!B2+Marks!C$3", tabs)).toBe("='Unit Test 1'!B2+Marks!C$3");
  });

  it("drops the _xlfn. Excel's files put before newer functions, but not inside words", () => {
    expect(formulaFromExcel('_xlfn.CONCAT(A1,"_xlfn.x")', tabs)).toBe('=CONCAT(A1,"_xlfn.x")');
  });

  it("answers null for what Rahat cannot work out the same way", () => {
    // A function Rahat does not know, a worksheet that did not come across, a named range, past column AZ, another file.
    expect(formulaFromExcel("XLOOKUP(A1,B:B,C:C)", tabs)).toBeNull();
    expect(formulaFromExcel("Fees!A1", tabs)).toBeNull();
    expect(formulaFromExcel("SUM(TotalMarks)", tabs)).toBeNull();
    expect(formulaFromExcel("BA1*2", tabs)).toBeNull();
    expect(formulaFromExcel("[1]Sheet1!A1", tabs)).toBeNull();
  });

  it("keeps an error the formula itself names", () => {
    expect(formulaFromExcel('IF(A1="",#N/A,A1)', tabs)).toBe('=IF(A1="",#N/A,A1)');
  });
});

describe("formatFromExcel: the nearest number format Rahat has", () => {
  it("reads Rahat's own formats and Excel's usual ones", () => {
    expect(formatFromExcel("0")).toBe("whole");
    expect(formatFromExcel("0.00")).toBe("decimal2");
    expect(formatFromExcel("#,##0")).toBe("grouped");
    expect(formatFromExcel("#,##0.00")).toBe("decimal2");
    expect(formatFromExcel("0%")).toBe("percent");
    expect(formatFromExcel("0.00%")).toBe("percent1");
    expect(formatFromExcel("dd/mm/yyyy")).toBe("date");
    expect(formatFromExcel("d-mmm-yy")).toBe("date");
    expect(formatFromExcel("[$₹-4009] #,##0.00")).toBe("decimal2");
  });

  it("keeps none for General, a time of day and the rest", () => {
    expect(formatFromExcel("General")).toBeUndefined();
    expect(formatFromExcel("dd/mm/yyyy hh:mm")).toBeUndefined();
    expect(formatFromExcel("[h]:mm")).toBeUndefined();
    expect(formatFromExcel(undefined)).toBeUndefined();
  });
});

describe("sheetFromExcel: an uploaded Excel file as a Rahat sheet", () => {
  it("brings each visible worksheet's values, formulas, formats and widths, and leaves charts and colours behind", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Unit Test 1");
    ws.getColumn(1).width = 30;
    ws.addRow(["Name", "English", "Hindi", "Total", "Share", "Date"]);
    ws.addRow(["Aarav", 18, 17]);
    ws.addRow(["Diya", 19, 20]);
    ws.getCell("A1").font = { bold: true, color: { argb: "FFFF0000" } };
    ws.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFFF00" } };
    ws.getCell("D2").value = { formula: "SUM(B2:C2)", result: 35 };
    ws.getCell("D3").value = { formula: "SUM(B3:C3)", result: 39 };
    ws.getCell("E2").value = { formula: "D2/40", result: 0.875 };
    ws.getCell("E2").numFmt = "0%";
    ws.getCell("F2").value = new Date(Date.UTC(2026, 10, 15));
    ws.getCell("F2").numFmt = "dd/mm/yyyy";
    ws.getCell("A4").value = { richText: [{ text: "Class " }, { font: { bold: true }, text: "4-A" }] };
    const hidden = wb.addWorksheet("Workings");
    hidden.state = "hidden";
    hidden.getCell("A1").value = 1;

    const made = ok(await sheetFromExcel(await bytesOf(wb)));
    expect(made.sheet.tabs).toHaveLength(1);
    const tab = made.sheet.tabs[0]!;
    expect(tab.name).toBe("Unit Test 1");
    expect(tab.cells.A1).toEqual({ v: "Name" });
    expect(tab.cells.B2).toEqual({ v: 18 });
    expect(tab.cells.D2).toEqual({ f: "=SUM(B2:C2)" });
    expect(tab.cells.E2).toEqual({ f: "=D2/40", s: { nf: "percent" } });
    expect(tab.cells.F2).toEqual({ v: 46341, s: { nf: "date" } });
    expect(tab.cells.A4).toEqual({ v: "Class 4-A" });
    expect(tab.widths).toEqual({ A: 210 });
    expect(tab.rows).toBe(100);
    expect(tab.cols).toBe(26);
    // Rahat works the formulas out again, as Excel did.
    const values = calculate(made.sheet);
    expect(values.get(tab.id)?.get("D3")).toBe(39);
    expect(made.report).toEqual({ tabsLeftOut: 1, linesLeftOut: false, formulasAsValues: 0, cellsCut: 0 });
  });

  it("keeps the last result of a formula Rahat cannot work out the same way, and counts it", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Marks");
    ws.getCell("A1").value = 5;
    ws.getCell("B1").value = { formula: "_xlfn.XLOOKUP(A1,C1:C9,D1:D9)", result: "Diya" };
    ws.getCell("B2").value = { formula: "Fees!A1*2", result: 1200 };
    ws.getCell("B3").value = { formula: "_xlfn.CONCAT(\"Class \",A1)", result: "Class 5" };
    const made = ok(await sheetFromExcel(await bytesOf(wb)));
    const cells = made.sheet.tabs[0]!.cells;
    expect(cells.B1).toEqual({ v: "Diya" });
    expect(cells.B2).toEqual({ v: 1200 });
    expect(cells.B3).toEqual({ f: '=CONCAT("Class ",A1)' });
    expect(made.report.formulasAsValues).toBe(2);
  });

  it("keeps an error Excel showed as an error, and an empty saved result as an empty cell", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Marks");
    ws.getCell("A1").value = { error: "#N/A" };
    ws.getCell("A2").value = { formula: "_xlfn.XLOOKUP(9,C1:C9,D1:D9)", result: { error: "#N/A" } };
    ws.getCell("A3").value = { formula: '_xlfn.XLOOKUP(9,C1:C9,D1:D9,"")', result: "" };
    ws.getCell("B1").value = { formula: "IFERROR(A1,0)", result: 0 };
    ws.getCell("B2").value = { formula: "IF(A3=\"\",1,2)", result: 1 };
    const made = ok(await sheetFromExcel(await bytesOf(wb)));
    const tab = made.sheet.tabs[0]!;
    expect(tab.cells.A1).toEqual({ f: "=#N/A" });
    expect(tab.cells.A2).toEqual({ f: "=#N/A" });
    expect(tab.cells.A3).toBeUndefined();
    expect(made.report.formulasAsValues).toBe(2);
    const shown = calculate(made.sheet).get(tab.id)!;
    expect(shown.get("A2")).toEqual({ error: "#N/A" });
    expect(shown.get("B1")).toBe(0);
    expect(shown.get("B2")).toBe(1);
  });

  it("reads a shared formula as each cell's own", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Marks");
    ws.getCell("A1").value = 1;
    ws.getCell("A2").value = 2;
    ws.getCell("B1").value = { formula: "A1*10", result: 10, shareType: "shared", ref: "B1:B2" } as ExcelJS.CellFormulaValue;
    ws.getCell("B2").value = { sharedFormula: "B1", result: 20 };
    const cells = ok(await sheetFromExcel(await bytesOf(wb))).sheet.tabs[0]!.cells;
    expect(cells.B1).toEqual({ f: "=A1*10" });
    expect(cells.B2).toEqual({ f: "=A2*10" });
  });

  it("keeps a merged cell's words in its first cell only", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Term 1");
    ws.getCell("A1").value = "Report";
    ws.mergeCells("A1:C1");
    const tab = ok(await sheetFromExcel(await bytesOf(wb))).sheet.tabs[0]!;
    expect(tab.name).toBe("Term 1");
    expect(tab.cells).toEqual({ A1: { v: "Report" } });
  });

  it("leaves out what is past row 1,000 or column AZ, and cuts a very long cell, and says so", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Big");
    ws.getCell("A1000").value = "last row";
    ws.getCell("A1001").value = "past it";
    ws.getCell("BA1").value = "past AZ";
    ws.getCell("B1").value = "x".repeat(6000);
    const made = ok(await sheetFromExcel(await bytesOf(wb)));
    const tab = made.sheet.tabs[0]!;
    expect(tab.rows).toBe(1000);
    expect(tab.cells.A1000).toEqual({ v: "last row" });
    expect(Object.keys(tab.cells)).toHaveLength(2);
    expect((tab.cells.B1!.v as string).length).toBe(5000);
    expect(made.report).toMatchObject({ linesLeftOut: true, cellsCut: 1 });
  });

  it("comes back the same from Rahat's own Excel download", async () => {
    const sheet: Sheet = {
      type: "sheet",
      version: 1,
      tabs: [
        {
          id: "t1",
          name: "Marks",
          rows: 100,
          cols: 26,
          widths: { A: 180 },
          cells: { A1: { v: "Aarav" }, B1: { v: 18, s: { nf: "decimal1" } }, C1: { f: "=B1/20", s: { nf: "percent" } }, D1: { v: 46341, s: { nf: "date" } } },
        },
        { id: "t2", name: "Summary", rows: 100, cols: 26, cells: { A1: { f: "=Marks!B1*2" } } },
      ],
    };
    const made = ok(await sheetFromExcel(await sheetExcel(sheet)));
    expect(made.sheet.tabs.map((t) => t.name)).toEqual(["Marks", "Summary"]);
    expect(made.sheet.tabs[0]!.cells).toEqual(sheet.tabs[0]!.cells);
    expect(made.sheet.tabs[0]!.widths?.A).toBe(180);
    expect(made.sheet.tabs[1]!.cells).toEqual(sheet.tabs[1]!.cells);
  });

  it("refuses a file that is not an Excel file", async () => {
    expect(await sheetFromExcel(csv("Name,Marks\nAarav,18"))).toEqual({ ok: false, problem: "unreadable" });
  });
});

describe("sheetFromCsv: an uploaded CSV file as a Rahat sheet", () => {
  it("says a sheet is too large when the database would count it so, though its JSON alone is not (#1590)", () => {
    const file = Array.from({ length: 1000 }, () => Array(50).fill("a".repeat(25)).join(",")).join("\n");
    expect(sheetFromCsv(csv(file))).toEqual({ ok: false, problem: "too_large" });
  });

  it("reads each field as if typed: numbers, Indian grouping, per cents and dates, and words as they are", () => {
    const made = sheetFromCsv(csv('Name,Marks,Fee,Share,Joined\r\nAarav,18,"1,25,000",85%,15/11/2026\r\n\'007,,,,\r\n'));
    if (!made.ok) throw new Error("not made");
    const cells = made.sheet.tabs[0]!.cells;
    expect(made.sheet.tabs[0]!.name).toBe("Sheet 1");
    expect(cells.B2).toEqual({ v: 18 });
    expect(cells.C2).toEqual({ v: 125000 });
    expect(cells.D2).toEqual({ v: 0.85, s: { nf: "percent" } });
    expect(cells.E2).toEqual({ v: 46341, s: { nf: "date" } });
    expect(cells.A3).toEqual({ v: "'007" });
    expect(cells.B3).toBeUndefined();
  });

  it("keeps a formula Rahat knows and the words of one it does not", () => {
    const made = sheetFromCsv(csv("1,2,=A1+B1,=WEBSERVICE(A1)\n"));
    if (!made.ok) throw new Error("not made");
    expect(made.sheet.tabs[0]!.cells.C1).toEqual({ f: "=A1+B1" });
    expect(made.sheet.tabs[0]!.cells.D1).toEqual({ v: "=WEBSERVICE(A1)" });
    expect(made.report.formulasAsValues).toBe(1);
  });

  it("leaves out rows past 1,000 that hold anything, and says so", () => {
    const lines = Array.from({ length: 1002 }, (_, i) => String(i + 1)).join("\n");
    const made = sheetFromCsv(csv(lines));
    if (!made.ok) throw new Error("not made");
    expect(made.sheet.tabs[0]!.rows).toBe(1000);
    expect(made.report.linesLeftOut).toBe(true);
    const exact = sheetFromCsv(csv(`${Array.from({ length: 1000 }, () => "x").join("\n")}\n\n\n`));
    expect(exact.ok && exact.report.linesLeftOut).toBe(false);
  });

  it("refuses a file that is not text", () => {
    expect(sheetFromCsv(new Uint8Array([0, 1, 2]))).toEqual({ ok: false, problem: "unreadable" });
  });
});
