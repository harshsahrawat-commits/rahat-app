/**
 * A month's attendance register as a file: the landscape A4 page that
 * headless Chromium prints to a PDF (lib/documents/print/pdf.ts) and the
 * Excel file, both drawn from the one table registerTable() makes from a
 * MonthRegister, so a PDF and an Excel file of the same month show the same
 * rows and figures (Harsh, 5 December 2026, audit F-169; the route is
 * app/api/sections/[sectionId]/attendance-register/route.ts).
 *
 * The marks are letters, as a paper register has them: P present, A absent,
 * L leave, ML medical leave, a dash for a day nobody marked, and nothing for
 * a day the child was not in the Section. The key is printed under the table
 * and in the Excel file's last row.
 *
 * Every word on the page comes from the database (a school's, a child's or a
 * teacher's name), so all of it is escaped. The font is Arimo, inside the
 * page as data addresses, so the printer asks nothing of the network
 * (lib/documents/print/print-fonts.ts), as the payslip's page does.
 */

import { printStack } from "@/lib/documents/fonts";
import { printFontFaces } from "@/lib/documents/print/print-fonts";
import { downloadName } from "@/lib/documents/print/downloads";
import { xmlSafe } from "@/lib/sheets/excel";
import { monthWords, type MonthRegister, type RegisterCell } from "./month-register";

const FONT = "arimo" as const;

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

/** What a register's page and file hold: the school's name, the Section's name, its Class teachers and the month. */
export type PrintedRegister = {
  school: string;
  /** The Section as people call it: "4-A". */
  label: string;
  classTeachers: readonly string[];
  register: MonthRegister;
};

/** A cell as a register writes it. */
export const REGISTER_MARKS: Record<RegisterCell, string> = {
  present: "P",
  absent: "A",
  approved_leave: "L",
  medical_leave: "ML",
  not_marked: "–",
  not_here: "",
};

export const REGISTER_LEGEND = "P present · A absent · L leave · ML medical leave · – not marked";

/** "Attendance register, 4-A, November 2026": the page's title and the file's name. */
export function registerTitle(d: Pick<PrintedRegister, "label" | "register">): string {
  return `Attendance register, ${d.label}, ${monthWords(d.register.month.key)}`;
}

export function registerFileName(d: Pick<PrintedRegister, "label" | "register">, kind: "pdf" | "xlsx"): string {
  return downloadName(registerTitle(d), kind);
}

const TOTAL_HEADS = ["Present", "Absent", "Leave", "Medical leave"] as const;

const weekday = new Intl.DateTimeFormat("en-IN", { weekday: "short", timeZone: "UTC" });

/** A day's column heading: "Mon 2". */
function dayHead(day: string): string {
  return `${weekday.format(new Date(`${day}T00:00:00Z`))} ${Number(day.slice(8))}`;
}

/** The table both files draw: its heading row and a row for each child, every cell as text. */
export function registerTable(register: MonthRegister): { head: string[]; body: string[][] } {
  return {
    head: ["Roll no.", "Name", ...register.days.map(dayHead), ...TOTAL_HEADS],
    body: register.rows.map((r) => [
      r.rollNo ?? "",
      r.name,
      ...r.cells.map((c) => REGISTER_MARKS[c]),
      String(r.totals.present),
      String(r.totals.absent),
      String(r.totals.leave),
      String(r.totals.medicalLeave),
    ]),
  };
}

function teacherLine(d: Pick<PrintedRegister, "classTeachers">): string | null {
  return d.classTeachers.length > 0 ? `Class teacher: ${d.classTeachers.join(", ")}` : null;
}

/** The whole page, given the @font-face rules it carries. */
export function registerHtml(d: PrintedRegister, faces: string): string {
  const { head, body } = registerTable(d.register);
  const days = d.register.days.length;
  const teacher = teacherLine(d);
  const heads = head
    .map((h, i) => {
      const cls = i === 0 ? "roll" : i === 1 ? "name" : i < 2 + days ? "day" : "total";
      return `<th class="${cls}">${escape(h).replace(" ", "<br>")}</th>`;
    })
    .join("");
  const rows = body
    .map((cells) => {
      const tds = cells
        .map((c, i) => {
          if (i === 0) return `<td class="roll">${escape(c)}</td>`;
          if (i === 1) return `<td class="name">${escape(c)}</td>`;
          if (i < 2 + days) return `<td class="day m-${c === "" ? "none" : c === "–" ? "dash" : c}">${escape(c)}</td>`;
          return `<td class="total">${escape(c)}</td>`;
        })
        .join("");
      return `<tr>${tds}</tr>`;
    })
    .join("\n");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escape(registerTitle(d))}</title>
<style>
${faces}
@page { size: A4 landscape; margin: 10mm; }
html, body { margin: 0; padding: 0; background: #fff; }
body { font-family: ${printStack(FONT)}; font-size: 8pt; line-height: 1.25; color: #000; }
.school { font-size: 11pt; font-weight: 700; margin: 0; }
h1 { font-size: 15pt; font-weight: 700; margin: 2pt 0 2pt; }
.teacher { margin: 0 0 6pt; font-size: 9pt; }
table { border-collapse: collapse; width: 100%; table-layout: fixed; }
thead { display: table-header-group; }
tr { break-inside: avoid; }
th, td { border: 0.5pt solid #000; padding: 2pt 1pt; text-align: center; vertical-align: middle; }
th { font-weight: 700; background: #F2F2F2; font-size: 7pt; }
.roll { width: 9mm; }
.name { width: 38mm; text-align: left; padding-left: 3pt; }
.total { width: 12mm; }
td.total { font-weight: 700; }
.m-A { font-weight: 700; background: #D9D9D9; }
.m-L, .m-ML { font-style: italic; background: #F2F2F2; }
.key { margin: 6pt 0 0; font-size: 8pt; }
</style>
</head>
<body>
<p class="school">${escape(d.school)}</p>
<h1>${escape(registerTitle(d))}</h1>
${teacher ? `<p class="teacher">${escape(teacher)}</p>` : ""}
<table>
<thead><tr>${heads}</tr></thead>
<tbody>
${rows}
</tbody>
</table>
<p class="key">${escape(REGISTER_LEGEND)}</p>
</body>
</html>`;
}

/** The page ready for printPdf(), with its fonts inside it. */
export async function printableRegister(d: PrintedRegister): Promise<string> {
  return registerHtml(d, await printFontFaces(FONT));
}

/** The sheet's name: the Section and the month, without the characters Excel refuses in one, at most 31 characters. */
function sheetName(d: Pick<PrintedRegister, "label" | "register">): string {
  const name = `${d.label} ${monthWords(d.register.month.key)}`
    .replace(/[\\/?*[\]:]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 31)
    .trim();
  return name || "Register";
}

/** The register as an Excel file: the school, the title and the Class teacher, then the table, then the key. */
export async function registerWorkbook(d: PrintedRegister): Promise<Uint8Array> {
  // Imported here, so only a download pays for exceljs (as lib/sheets/excel.ts does).
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Rahat";
  wb.created = new Date();
  wb.title = xmlSafe(registerTitle(d));

  const HEAD_ROW = 5;
  const ws = wb.addWorksheet(sheetName(d), { views: [{ state: "frozen", xSplit: 2, ySplit: HEAD_ROW }] });
  const { head, body } = registerTable(d.register);
  const days = d.register.days.length;

  ws.getCell("A1").value = xmlSafe(d.school);
  ws.getCell("A1").font = { bold: true, size: 13 };
  ws.getCell("A2").value = xmlSafe(registerTitle(d));
  ws.getCell("A2").font = { bold: true, size: 16 };
  const teacher = teacherLine(d);
  if (teacher) ws.getCell("A3").value = xmlSafe(teacher);

  ws.getRow(HEAD_ROW).values = head.map(xmlSafe);
  ws.getRow(HEAD_ROW).font = { bold: true };
  ws.getRow(HEAD_ROW).alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  ws.getRow(HEAD_ROW).eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F2F2" } };
  });

  body.forEach((cells, r) => {
    const row = ws.getRow(HEAD_ROW + 1 + r);
    // Marks and names are text; the four totals are numbers, so the office can add them up.
    row.values = cells.map((c, i) => (i >= 2 + days ? Number(c) : xmlSafe(c)));
    for (let c = 3; c <= head.length; c += 1) row.getCell(c).alignment = { horizontal: "center" };
  });

  ws.getColumn(1).width = 9;
  ws.getColumn(2).width = 28;
  for (let c = 3; c < 3 + days; c += 1) ws.getColumn(c).width = 6.5;
  for (let c = 3 + days; c < 3 + days + TOTAL_HEADS.length; c += 1) ws.getColumn(c).width = 13;

  ws.getCell(`A${HEAD_ROW + body.length + 2}`).value = REGISTER_LEGEND;
  return new Uint8Array(await wb.xlsx.writeBuffer());
}
