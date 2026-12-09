// A month's attendance register as a file (month-register-files.ts): the PDF's page and the Excel
// file, drawn from the one result month-register.ts gives, so they show the same rows and figures
// (Harsh, 5 December 2026, audit F-169; the plan's checks 1 and 2 for A-4).

import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { monthRegister, parseMonth } from "./month-register";
import {
  REGISTER_LEGEND,
  registerFileName,
  registerHtml,
  registerTable,
  registerTitle,
  registerWorkbook,
  type PrintedRegister,
} from "./month-register-files";

/** 4-A's first week of November 2026: Mrs Das (office) asks for the register to hand to an inspector. */
function fourA(over: Partial<PrintedRegister> = {}): PrintedRegister {
  const register = monthRegister({
    month: parseMonth("2026-11")!,
    today: "2026-11-06",
    isSchoolDay: (day) => new Date(`${day}T00:00:00Z`).getUTCDay() !== 0,
    children: [
      { studentId: "aarav", name: "Aarav Sharma", rollNo: "1", stretches: [{ from: "2026-04-01", to: null }] },
      { studentId: "kabir", name: "Kabir Rao", rollNo: "2", stretches: [{ from: "2026-11-04", to: null }] },
      { studentId: "meera", name: "Meera Das", rollNo: null, stretches: [{ from: "2026-04-01", to: null }] },
    ],
    marks: [
      { studentId: "aarav", day: "2026-11-02", status: "present" },
      { studentId: "aarav", day: "2026-11-03", status: "absent" },
      { studentId: "aarav", day: "2026-11-04", status: "medical_leave" },
      { studentId: "aarav", day: "2026-11-05", status: "approved_leave" },
      { studentId: "meera", day: "2026-11-02", status: "present" },
    ],
  });
  return { school: "Dev School", label: "4-A", classTeachers: ["Tarun Teacher Test"], register, ...over };
}

describe("the register's table, the same in the PDF and the Excel file", () => {
  it("heads a column for each school day with its weekday, then each child's totals", () => {
    expect(registerTable(fourA().register).head).toEqual([
      "Roll no.",
      "Name",
      "Mon 2",
      "Tue 3",
      "Wed 4",
      "Thu 5",
      "Fri 6",
      "Present",
      "Absent",
      "Leave",
      "Medical leave",
    ]);
  });

  it("Aarav's row says present, absent, medical leave, leave and not marked, with a total of 1 for each kind", () => {
    expect(registerTable(fourA().register).body[0]).toEqual(["1", "Aarav Sharma", "P", "A", "ML", "L", "–", "1", "1", "1", "1"]);
  });

  it("Kabir, who joined on Wednesday the 4th, has nothing before it and a dash for the days nobody marked", () => {
    expect(registerTable(fourA().register).body[1]).toEqual(["2", "Kabir Rao", "", "", "–", "–", "–", "0", "0", "0", "0"]);
  });

  it("Meera, with no roll number yet, comes last with an empty roll number", () => {
    expect(registerTable(fourA().register).body[2]).toEqual(["", "Meera Das", "P", "–", "–", "–", "–", "1", "0", "0", "0"]);
  });

  it("a key says what each letter means", () => {
    expect(REGISTER_LEGEND).toBe("P present · A absent · L leave · ML medical leave · – not marked");
  });
});

describe("the register's title and file name", () => {
  it("is 'Attendance register, 4-A, November 2026'", () => {
    expect(registerTitle(fourA())).toBe("Attendance register, 4-A, November 2026");
  });

  it("names the PDF and the Excel file after the title", () => {
    expect(registerFileName(fourA(), "pdf")).toBe("Attendance register, 4-A, November 2026.pdf");
    expect(registerFileName(fourA(), "xlsx")).toBe("Attendance register, 4-A, November 2026.xlsx");
  });
});

describe("the register as a PDF page", () => {
  const html = registerHtml(fourA(), "/* fonts */");

  it("is a landscape A4 page, so a month of days fits across it", () => {
    expect(html).toMatch(/@page \{ size: A4 landscape;/);
  });

  it("carries the school, the title, the Class teacher and the key", () => {
    expect(html).toContain("Dev School");
    expect(html).toContain("Attendance register, 4-A, November 2026");
    expect(html).toContain("Class teacher: Tarun Teacher Test");
    expect(html).toContain(REGISTER_LEGEND);
  });

  it("has a row for the heading and one for each child", () => {
    expect(html.match(/<tr>/g)).toHaveLength(4);
    expect(html).toContain("Aarav Sharma");
  });

  it("escapes a name, so nothing a name holds is read as a page", () => {
    const risky = fourA({ school: "Dev <School>", register: { ...fourA().register, rows: [{ ...fourA().register.rows[0]!, name: "<b>Aarav</b> & co" }] } });
    const out = registerHtml(risky, "");
    expect(out).toContain("&lt;b&gt;Aarav&lt;/b&gt; &amp; co");
    expect(out).toContain("Dev &lt;School&gt;");
    expect(out).not.toContain("<b>Aarav");
  });

  it("names no Class teacher line when the Section has none", () => {
    expect(registerHtml(fourA({ classTeachers: [] }), "")).not.toContain("Class teacher");
  });
});

describe("the register as an Excel file", () => {
  async function open(d: PrintedRegister) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(await registerWorkbook(d)) as unknown as ArrayBuffer);
    return wb;
  }

  it("is one sheet named for the Section and the month", async () => {
    const wb = await open(fourA());
    expect(wb.worksheets.map((w) => w.name)).toEqual(["4-A November 2026"]);
  });

  it("opens with the school, the title and the Class teacher, then the heading row, then a row for each child", async () => {
    const ws = (await open(fourA())).worksheets[0]!;
    expect(ws.getCell("A1").value).toBe("Dev School");
    expect(ws.getCell("A2").value).toBe("Attendance register, 4-A, November 2026");
    expect(ws.getCell("A3").value).toBe("Class teacher: Tarun Teacher Test");
    expect(ws.getRow(5).values).toEqual([undefined, "Roll no.", "Name", "Mon 2", "Tue 3", "Wed 4", "Thu 5", "Fri 6", "Present", "Absent", "Leave", "Medical leave"]);
    expect(ws.getRow(6).getCell(2).value).toBe("Aarav Sharma");
    expect(ws.getRow(6).getCell(3).value).toBe("P");
    expect(ws.getRow(6).getCell(5).value).toBe("ML");
  });

  it("keeps each child's totals as numbers, so the office can add them up", async () => {
    const ws = (await open(fourA())).worksheets[0]!;
    expect(ws.getRow(6).getCell(8).value).toBe(1);
    expect(ws.getRow(8).getCell(8).value).toBe(1);
    expect(ws.getRow(7).getCell(9).value).toBe(0);
  });

  it("keeps the heading and the names in view while the days scroll", async () => {
    const ws = (await open(fourA())).worksheets[0]!;
    expect(ws.views[0]).toMatchObject({ state: "frozen", xSplit: 2, ySplit: 5 });
  });

  it("holds the same figures as the PDF's table, row for row", async () => {
    const d = fourA();
    const table = registerTable(d.register);
    const ws = (await open(d)).worksheets[0]!;
    table.body.forEach((row, r) => {
      const cells = ws.getRow(6 + r).values as unknown[];
      expect(cells.slice(1).map((v) => String(v ?? ""))).toEqual(row);
    });
  });

  it("names the sheet within Excel's limits when the Section's name is long or holds a character Excel refuses", async () => {
    const wb = await open(fourA({ label: "Class 10: Section [Gulmohar]/Rose Wing" }));
    const name = wb.worksheets[0]!.name;
    expect(name.length).toBeLessThanOrEqual(31);
    expect(name).not.toMatch(/[\\/?*[\]:]/);
  });
});
