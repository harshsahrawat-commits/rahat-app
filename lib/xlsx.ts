/**
 * XLSX formatting helpers — builds a styled Excel workbook for marks export.
 *
 * Why this file exists alongside `csv.ts`: CSV cannot carry column widths,
 * header styling, frozen rows, or type information. XLSX can. Teachers use
 * the CSV for portal upload (where a computer reads it) and the XLSX for
 * sharing with humans (HOD, faculty meetings, archival) — different jobs,
 * different formats.
 *
 * `exceljs` is dynamically imported inside `buildMarksXLSX` so the marks-entry
 * page bundle doesn't pay for it on render — only the export action pays,
 * and only when called.
 */

import { neutralizeFormula, type MarksExportRow } from "./csv";

const STATUS_LABEL: Record<MarksExportRow["status"], string> = {
  submitted: "Submitted",
  absent: "Absent",
  not_entered: "Not entered",
};

export type MarksXLSXMeta = {
  className: string;
  assessmentName: string;
  maxMarks: number;
};

/**
 * Build an XLSX buffer for the given marks rows. Returns a Node Buffer
 * containing the .xlsx file bytes; caller is responsible for serving it
 * (route handler) or shipping it to the client (server action + base64).
 *
 * Layout:
 *   Row 1: bold header (Roll No / Name / Marks / Out Of / Status)
 *   Row 2+: one row per student, in roster order
 * Frozen panes: row 1 stays visible while scrolling.
 *
 * Type fidelity:
 *   - Roll No is forced to text format ("@") so leading zeros survive
 *     ("007" stays "007" instead of becoming the integer 7).
 *   - Marks and Out Of are stored as numbers so spreadsheet apps treat
 *     them as numeric and sort/filter correctly.
 */
export async function buildMarksXLSX(
  rows: MarksExportRow[],
  meta: MarksXLSXMeta,
): Promise<ArrayBuffer> {
  // Dynamic import keeps the marks-entry page bundle slim. exceljs is heavy
  // (~1.4MB unminified) — only the export action pays the cost, and only
  // when the teacher actually clicks "Download XLSX".
  const ExcelJS = (await import("exceljs")).default;

  const wb = new ExcelJS.Workbook();
  wb.creator = "Rahat";
  wb.created = new Date();

  const sheet = wb.addWorksheet("Marks", {
    // Freeze the header row so it stays visible when the teacher scrolls
    // through a 35-student roster.
    views: [{ state: "frozen", ySplit: 1 }],
  });

  sheet.columns = [
    { header: "Roll No", key: "roll_no", width: 10 },
    { header: "Adm No", key: "admission_no", width: 12 },
    { header: "Name", key: "full_name", width: 32 },
    { header: "Marks", key: "obtained_marks", width: 10 },
    { header: "Out Of", key: "max_marks", width: 10 },
    { header: "Status", key: "status", width: 14 },
  ];

  // Header row styling — bold, light-cream background, slightly taller.
  // Color matches Rahat's --color-surface (#F4E4E4) so the workbook feels
  // continuous with the product.
  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, size: 11 };
  headerRow.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FFF4E4E4" },
  };
  headerRow.alignment = { vertical: "middle", horizontal: "left" };
  headerRow.height = 22;

  for (const r of rows) {
    // Neutralize formula-injection on every text field (a name like
    // `=HYPERLINK(...)` must not become a live formula), mirroring the CSV
    // exporter so both file types share one guard. Numbers and the fixed
    // status label are safe and pass through unchanged.
    const row = sheet.addRow({
      roll_no: neutralizeFormula(r.roll_no ?? ""),
      admission_no: neutralizeFormula(r.admission_no ?? ""),
      full_name: neutralizeFormula(r.full_name),
      obtained_marks: r.obtained_marks,
      max_marks: meta.maxMarks,
      status: STATUS_LABEL[r.status],
    });
    // Right-align numbers; left-align text. Spreadsheet apps usually do
    // this automatically, but being explicit means the file looks the same
    // in Excel, Sheets, Numbers, and LibreOffice.
    row.getCell("obtained_marks").alignment = { horizontal: "right" };
    row.getCell("max_marks").alignment = { horizontal: "right" };
    row.getCell("roll_no").alignment = { horizontal: "left" };
    row.getCell("admission_no").alignment = { horizontal: "left" };
    // Force Roll No and Adm No to text format so leading zeros survive
    // ("007" stays "007" instead of becoming the integer 7). Both are
    // identifiers, not quantities — never sum, never sort numerically.
    row.getCell("roll_no").numFmt = "@";
    row.getCell("admission_no").numFmt = "@";
  }

  // exceljs's writeBuffer() returns an ArrayBuffer-like value. Returning it
  // directly (rather than wrapping in a Node Buffer) keeps this lib usable
  // outside Node — and the calling server action does the
  // ArrayBuffer→base64 conversion using Buffer.from() at its boundary.
  const arrayBuffer = await wb.xlsx.writeBuffer();
  return arrayBuffer as ArrayBuffer;
}
