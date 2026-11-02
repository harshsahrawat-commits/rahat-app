// An uploaded Excel or CSV file read as a table (sheet.ts): each visible
// sheet's cells as a spreadsheet shows them, the first rows of a long sheet
// with its full size, and CSV's quoting.

import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { ROWS_SHOWN } from "./kinds";
import { cellWords, readCsv, readExcel } from "./sheet";

const enc = (s: string) => new TextEncoder().encode(s);

describe("cellWords", () => {
  it("says each kind of cell as a spreadsheet shows it", () => {
    expect(cellWords(0.1 + 0.2)).toBe("0.3");
    expect(cellWords(98)).toBe("98");
    expect(cellWords(new Date(Date.UTC(2026, 10, 14)))).toBe("14/11/2026");
    expect(cellWords(new Date(Date.UTC(2026, 10, 14, 9, 30)))).toBe("14/11/2026 09:30");
    expect(cellWords({ formula: "SUM(B2:B4)", result: 241 })).toBe("241");
    expect(cellWords({ richText: [{ text: "Aarav " }, { text: "Sharma", font: { bold: true } }] })).toBe("Aarav Sharma");
    expect(cellWords({ text: "Results", hyperlink: "https://example.test" })).toBe("Results");
    expect(cellWords({ error: "#DIV/0!" })).toBe("#DIV/0!");
    expect(cellWords(true)).toBe("TRUE");
    expect(cellWords(null)).toBe("");
  });
});

describe("readExcel", () => {
  it("shows the visible sheets, a merged cell once, and the first rows of a long sheet with its full size", async () => {
    const book = new ExcelJS.Workbook();
    const marks = book.addWorksheet("Marks 8-B");
    marks.addRow(["Roll no.", "Name", "Maths", "Science", "Total"]);
    marks.addRow(["007", "Aarav Sharma", 18, 19, { formula: "C2+D2", result: 37 }]);
    marks.addRow(["008", "वार्षिक", 17.5, 20, { formula: "C3+D3", result: 37.5 }]);
    marks.mergeCells("A5:C5");
    marks.getCell("A5").value = "Checked by the Class teacher";
    const register = book.addWorksheet("Register");
    for (let i = 1; i <= ROWS_SHOWN + 100; i++) register.addRow([i, `Child ${i}`, new Date(Date.UTC(2026, 6, 1))]);
    book.addWorksheet("Lookups", { state: "hidden" }).addRow(["secret"]);

    const read = await readExcel(new Uint8Array(await book.xlsx.writeBuffer()));
    if (!read.ok) throw new Error(read.problem);
    expect(read.sheets.map((s) => s.name)).toEqual(["Marks 8-B", "Register"]);
    expect(read.moreSheets).toBe(0);
    const [m, r] = read.sheets;
    expect(m!.rows).toEqual([
      ["Roll no.", "Name", "Maths", "Science", "Total"],
      ["007", "Aarav Sharma", "18", "19", "37"],
      ["008", "वार्षिक", "17.5", "20", "37.5"],
      ["", "", "", "", ""],
      ["Checked by the Class teacher", "", "", "", ""],
    ]);
    expect(r!.rows).toHaveLength(ROWS_SHOWN);
    expect(r!.rows[0]).toEqual(["1", "Child 1", "01/07/2026"]);
    expect(r!.totalRows).toBe(ROWS_SHOWN + 100);
    expect(r!.totalColumns).toBe(3);
  });

  it("refuses a file that is not an Excel file", async () => {
    expect(await readExcel(enc("Roll no.,Name"))).toEqual({ ok: false, problem: "unreadable" });
  });
});

describe("readCsv", () => {
  it("reads quoted fields with commas, quotes and line breaks, Excel's byte-order mark, and CRLF", () => {
    const read = readCsv(enc('﻿Roll no.,Name,Remark\r\n007,"Sharma, Aarav","Said ""present"""\r\n008,Meena,"Two\nlines"\r\n'));
    if (!read.ok) throw new Error(read.problem);
    expect(read.sheets[0]!.rows).toEqual([
      ["Roll no.", "Name", "Remark"],
      ["007", "Sharma, Aarav", 'Said "present"'],
      ["008", "Meena", "Two\nlines"],
    ]);
    expect(read.sheets[0]!.totalRows).toBe(3);
  });

  it("reads a semicolon-separated file, and counts every row of a long one", () => {
    const read = readCsv(enc(["Name;Fee", ...Array.from({ length: ROWS_SHOWN + 5 }, (_, i) => `Child ${i};1,500`)].join("\n")));
    if (!read.ok) throw new Error(read.problem);
    expect(read.sheets[0]!.rows[1]).toEqual(["Child 0", "1,500"]);
    expect(read.sheets[0]!.rows).toHaveLength(ROWS_SHOWN);
    expect(read.sheets[0]!.totalRows).toBe(ROWS_SHOWN + 6);
  });

  it("refuses a file that is not text", () => {
    expect(readCsv(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0, 0]))).toEqual({ ok: false, problem: "unreadable" });
  });
});
