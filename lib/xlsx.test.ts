import { describe, it, expect } from "vitest";
import ExcelJS from "exceljs";
import { buildMarksXLSX } from "./xlsx";
import type { MarksExportRow } from "./csv";

/**
 * These tests build an XLSX buffer with `buildMarksXLSX`, then load the
 * buffer back into a fresh ExcelJS workbook and inspect cell values +
 * styling. The round-trip is the only honest way to verify XLSX output:
 * the file is a binary ZIP of XML, so byte-level assertions are brittle.
 */

const meta = {
  className: "Class 4-A",
  assessmentName: "PT1",
  maxMarks: 40,
};

async function loadBack(buffer: ArrayBuffer): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  return wb;
}

describe("buildMarksXLSX", () => {
  it("produces a valid XLSX (ZIP archive starts with PK)", async () => {
    const buf = await buildMarksXLSX([], meta);
    // .xlsx files are ZIP archives; ZIPs always start with the bytes "PK".
    const view = new Uint8Array(buf);
    expect(view[0]).toBe(0x50); // 'P'
    expect(view[1]).toBe(0x4b); // 'K'
  });

  it("emits a header row with the expected columns", async () => {
    const buf = await buildMarksXLSX([], meta);
    const wb = await loadBack(buf);
    const sheet = wb.getWorksheet("Marks")!;
    const headerRow = sheet.getRow(1);
    expect(headerRow.getCell(1).value).toBe("Roll No");
    expect(headerRow.getCell(2).value).toBe("Adm No");
    expect(headerRow.getCell(3).value).toBe("Name");
    expect(headerRow.getCell(4).value).toBe("Marks");
    expect(headerRow.getCell(5).value).toBe("Out Of");
    expect(headerRow.getCell(6).value).toBe("Status");
  });

  it("makes the header row bold", async () => {
    const buf = await buildMarksXLSX([], meta);
    const wb = await loadBack(buf);
    const sheet = wb.getWorksheet("Marks")!;
    expect(sheet.getRow(1).font?.bold).toBe(true);
  });

  it("freezes the header row", async () => {
    const buf = await buildMarksXLSX([], meta);
    const wb = await loadBack(buf);
    const sheet = wb.getWorksheet("Marks")!;
    const view = sheet.views?.[0];
    // Narrow on the discriminated state union — `ySplit` only exists on the
    // frozen variant.
    expect(view?.state).toBe("frozen");
    if (view?.state === "frozen") {
      expect(view.ySplit).toBe(1);
    }
  });

  it("sets explicit column widths so cells don't truncate by default", async () => {
    const buf = await buildMarksXLSX([], meta);
    const wb = await loadBack(buf);
    const sheet = wb.getWorksheet("Marks")!;
    // ExcelJS reports widths via columns[]; widths > 0 means we set them.
    const widths = sheet.columns?.map((c) => c.width ?? 0) ?? [];
    expect(widths.length).toBeGreaterThanOrEqual(6);
    expect(widths[0]).toBeGreaterThan(0); // Roll No
    expect(widths[1]).toBeGreaterThan(0); // Adm No
    expect(widths[2]).toBeGreaterThanOrEqual(20); // Name (widest)
  });

  it("renders each row with the expected values", async () => {
    const rows: MarksExportRow[] = [
      {
        roll_no: "01",
        admission_no: "4521",
        full_name: "Aarav Sharma",
        obtained_marks: 35,
        status: "submitted",
      },
      {
        roll_no: "02",
        admission_no: null,
        full_name: "Bhavna Iyer",
        obtained_marks: null,
        status: "absent",
      },
      {
        roll_no: null,
        admission_no: null,
        full_name: "Roll-less Student",
        obtained_marks: null,
        status: "not_entered",
      },
    ];
    const buf = await buildMarksXLSX(rows, meta);
    const wb = await loadBack(buf);
    const sheet = wb.getWorksheet("Marks")!;

    // Column order: Roll | Adm | Name | Marks | Out Of | Status.
    expect(sheet.getRow(2).getCell(1).value).toBe("01");
    expect(sheet.getRow(2).getCell(2).value).toBe("4521");
    expect(sheet.getRow(2).getCell(3).value).toBe("Aarav Sharma");
    expect(sheet.getRow(2).getCell(4).value).toBe(35);
    expect(sheet.getRow(2).getCell(5).value).toBe(40);
    expect(sheet.getRow(2).getCell(6).value).toBe("Submitted");

    // Null admission renders as empty (consistent with null roll).
    expect(sheet.getRow(3).getCell(2).value).toBe("");
    expect(sheet.getRow(3).getCell(4).value).toBeNull();
    expect(sheet.getRow(3).getCell(6).value).toBe("Absent");

    expect(sheet.getRow(4).getCell(1).value).toBe(""); // null roll → empty
    expect(sheet.getRow(4).getCell(2).value).toBe(""); // null adm → empty
    expect(sheet.getRow(4).getCell(6).value).toBe("Not entered");
  });

  it("forces Roll No and Adm No to text format so leading zeros survive", async () => {
    const rows: MarksExportRow[] = [
      {
        roll_no: "007",
        admission_no: "0042",
        full_name: "Bond",
        obtained_marks: 35,
        status: "submitted",
      },
    ];
    const buf = await buildMarksXLSX(rows, meta);
    const wb = await loadBack(buf);
    const sheet = wb.getWorksheet("Marks")!;
    const rollCell = sheet.getRow(2).getCell(1);
    const admCell = sheet.getRow(2).getCell(2);
    // numFmt "@" is the Excel code for "treat as text".
    expect(rollCell.numFmt).toBe("@");
    expect(admCell.numFmt).toBe("@");
    expect(rollCell.value).toBe("007");
    expect(admCell.value).toBe("0042");
  });

  it("right-aligns the marks columns", async () => {
    const rows: MarksExportRow[] = [
      {
        roll_no: "01",
        admission_no: "4521",
        full_name: "Aarav",
        obtained_marks: 35,
        status: "submitted",
      },
    ];
    const buf = await buildMarksXLSX(rows, meta);
    const wb = await loadBack(buf);
    const sheet = wb.getWorksheet("Marks")!;
    expect(sheet.getRow(2).getCell(4).alignment?.horizontal).toBe("right"); // Marks
    expect(sheet.getRow(2).getCell(5).alignment?.horizontal).toBe("right"); // Out Of
  });

  it("handles half marks (decimal scores) as real numbers", async () => {
    const rows: MarksExportRow[] = [
      {
        roll_no: "05",
        admission_no: null,
        full_name: "Esha",
        obtained_marks: 32.5,
        status: "submitted",
      },
    ];
    const buf = await buildMarksXLSX(rows, meta);
    const wb = await loadBack(buf);
    const sheet = wb.getWorksheet("Marks")!;
    expect(sheet.getRow(2).getCell(4).value).toBe(32.5);
    expect(typeof sheet.getRow(2).getCell(4).value).toBe("number");
  });

  it("neutralizes formula-injection in text cells (Name / Roll / Adm)", async () => {
    // A student named `=HYPERLINK(...)` must not land as a live-formula cell
    // in the shared .xlsx — mirror the CSV exporter's leading-quote guard.
    const rows: MarksExportRow[] = [
      {
        roll_no: "=cmd",
        admission_no: "+1",
        full_name: '=HYPERLINK("http://evil","x")',
        obtained_marks: 10,
        status: "submitted",
      },
    ];
    const buf = await buildMarksXLSX(rows, meta);
    const wb = await loadBack(buf);
    const sheet = wb.getWorksheet("Marks")!;
    expect(sheet.getRow(2).getCell(1).value).toBe("'=cmd");
    expect(sheet.getRow(2).getCell(2).value).toBe("'+1");
    expect(sheet.getRow(2).getCell(3).value).toBe(
      '\'=HYPERLINK("http://evil","x")',
    );
  });

  it("emits an empty body when rows is empty (header-only file)", async () => {
    const buf = await buildMarksXLSX([], meta);
    const wb = await loadBack(buf);
    const sheet = wb.getWorksheet("Marks")!;
    // Row 2 should not exist as a "real" row.
    // ExcelJS reports actualRowCount = number of rows with content.
    expect(sheet.actualRowCount).toBe(1); // just the header
  });
});
