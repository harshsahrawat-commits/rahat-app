import { createHash } from "node:crypto";
import ExcelJS from "exceljs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { csvText, SESSION_ASK, STAFF_ROWS, STUDENT_HEADINGS, STUDENT_ROWS } from "./list-fixtures";
import { cleanStaffAsk, cleanStudentAsk, LIST_FILES, LIST_MAX_BYTES, type StaffListAsk, type StudentListAsk } from "./list-proposals";
import { proposeList, type ListRequest } from "./propose-lists";
import type { CaseFile } from "./propose";

/**
 * Running the staff list's or the student list's reader on a file from a
 * school's case (propose-lists.ts): a CSV and an Excel file read by code
 * with no model, a Class merged down a column of children read for each of
 * them, the import files made with their fingerprints, the same file read
 * the same way giving the same fingerprints, and every failure a reason,
 * never an exception.
 */

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const csv = (rows: readonly (readonly string[])[], name = "list.csv"): CaseFile => ({ name, type: "text/csv", bytes: Buffer.from(csvText(rows), "utf8") });
const sha = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

const staffAsk = (input: Parameters<typeof cleanStaffAsk>[0] = {}): StaffListAsk => {
  const cleaned = cleanStaffAsk(input);
  if (!cleaned.ok) throw new Error("expected the answers to be taken");
  return cleaned.ask;
};
const studentAsk = (input: Parameters<typeof cleanStudentAsk>[0] = {}): StudentListAsk => {
  const cleaned = cleanStudentAsk({ ...SESSION_ASK, ...input });
  if (!cleaned.ok) throw new Error("expected the answers to be taken");
  return cleaned.ask;
};

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("a staff list", () => {
  it("reads a CSV into a reading and the staff file, with the file's count and fingerprint kept in the reading", async () => {
    const result = await proposeList({ reader: "staff_list", file: csv(STAFF_ROWS), ask: staffAsk() });
    if (!result.ok || result.proposal.kind !== "staff_list") throw new Error("expected a staff list's reading");
    expect(result.proposal).toMatchObject({ from: "csv", headingsRow: 3, people: 6, adminName: "Mr. Vikram Rao" });
    expect(result.files.map((f) => f.name)).toEqual([...LIST_FILES.staff_list]);
    const text = result.files[0]!.text;
    expect(text.trimEnd().split("\n").map((line) => JSON.parse(line).id)).toEqual(["GV001", "GV002", "GV003"]);
    expect(result.proposal.files).toEqual([{ name: "staff", count: 3, sha256: sha(text) }]);
  });

  it("gives the same fingerprint for the same file read the same way, and another when an answer changes what fits", async () => {
    const first = await proposeList({ reader: "staff_list", file: csv(STAFF_ROWS), ask: staffAsk() });
    const again = await proposeList({ reader: "staff_list", file: csv(STAFF_ROWS), ask: staffAsk() });
    const answered = await proposeList({ reader: "staff_list", file: csv(STAFF_ROWS), ask: staffAsk({ kinds: [{ key: "art craft", kind: "teacher" }] }) });
    if (!first.ok || !again.ok || !answered.ok) throw new Error("expected each to be read");
    expect(again.proposal.files).toEqual(first.proposal.files);
    expect(answered.proposal.files[0]).toMatchObject({ name: "staff", count: 4 });
    expect(answered.proposal.files[0]!.sha256).not.toBe(first.proposal.files[0]!.sha256);
  });

  it("reads an Excel file by its name when the case recorded no kind for it", async () => {
    const book = new ExcelJS.Workbook();
    const ws = book.addWorksheet("Staff");
    for (const row of STAFF_ROWS) ws.addRow(row);
    ws.mergeCells("A1:F1");
    const bytes = Buffer.from(await book.xlsx.writeBuffer());
    const result = await proposeList({ reader: "staff_list", file: { name: "Staff.XLSX", type: "", bytes }, ask: staffAsk() });
    if (!result.ok) throw new Error("expected the Excel file to be read");
    expect(result.proposal).toMatchObject({ kind: "staff_list", from: "excel", headingsRow: 3, people: 6 });
  });
});

describe("a student list", () => {
  it("reads a CSV into a reading and the six import files, in the loader's order", async () => {
    const result = await proposeList({ reader: "student_list", file: csv(STUDENT_ROWS), ask: studentAsk() });
    if (!result.ok || result.proposal.kind !== "student_list") throw new Error("expected a student list's reading");
    expect(result.proposal).toMatchObject({ from: "csv", children: 4, asked: { session: { id: "2026-27", startsOn: "2026-04-01" } } });
    expect(result.files.map((f) => f.name)).toEqual([...LIST_FILES.student_list]);
    expect(result.proposal.files.map((f) => [f.name, f.count])).toEqual([
      ["classes", 2],
      ["sections", 2],
      ["children", 2],
      ["places", 2],
      ["guardians", 1],
      ["guardian_links", 2],
    ]);
    for (const [i, file] of result.files.entries()) expect(result.proposal.files[i]!.sha256).toBe(sha(file.text));
  });

  it("reads a Class and a Section merged down their children's rows for each child, and a title merged across as one cell", async () => {
    const book = new ExcelJS.Workbook();
    const ws = book.addWorksheet("VIII");
    ws.addRow(["Green Valley Public School, Students 2026-27"]);
    ws.mergeCells("A1:H1");
    ws.addRow(STUDENT_HEADINGS);
    ws.addRow(["1", "GV/2019/014", "Aarav Sharma", "VIII", "B", "01/04/2019", "Mr. Rajesh Sharma", "9810000001"]);
    ws.addRow(["2", "GV/2019/015", "Kabir Khan", "", "", "02/04/2019", "Imran Khan", ""]);
    ws.addRow(["3", "GV/2019/016", "Rohan Das", "", "", "03/04/2019", "Sunil Das", ""]);
    ws.mergeCells("D3:D5");
    ws.mergeCells("E3:E5");
    // A heading merged across the sheet between two pages of children.
    ws.addRow(["VIII-B, second page"]);
    ws.mergeCells("A6:H6");
    ws.addRow(["4", "GV/2019/017", "Diya Sharma", "VIII", "B", "04/04/2019", "Rajesh Sharma", ""]);
    const bytes = Buffer.from(await book.xlsx.writeBuffer());
    const result = await proposeList({ reader: "student_list", file: { name: "viii.xlsx", type: XLSX, bytes }, ask: studentAsk() });
    if (!result.ok || result.proposal.kind !== "student_list") throw new Error("expected a student list's reading");
    expect(result.proposal.headingsRow).toBe(2);
    // The merged heading is one cell of words on its row: it is named as no child, and every child beside the merged Class fits.
    expect(result.proposal.problems).toEqual([{ row: 6, kind: "notAChild", words: "VIII-B, second page" }]);
    expect(result.proposal.sections).toEqual([{ classId: "class-8", class: "Class VIII", section: "B", children: 4 }]);
  });

  it("makes more files' worth when the member answers what Rahat asked", async () => {
    const ask = studentAsk({ admittedOn: "2026-04-06", classes: [{ key: "daffodils", choice: { kind: "named", level: -2 } }] });
    const result = await proposeList({ reader: "student_list", file: csv(STUDENT_ROWS), ask });
    if (!result.ok || result.proposal.kind !== "student_list") throw new Error("expected a student list's reading");
    expect(result.proposal.files.find((f) => f.name === "children")).toMatchObject({ count: 4 });
    expect(result.proposal.problems).toEqual([]);
  });
});

describe("a file that cannot be read as a list", () => {
  it("says there are no headings, an empty file, a kind it does not take, and a file too large", async () => {
    expect(await proposeList({ reader: "staff_list", file: csv([["Hello"], ["there"]]), ask: staffAsk() })).toEqual({ ok: false, reason: "no_headings" });
    expect(await proposeList({ reader: "student_list", file: { name: "list.csv", type: "text/csv", bytes: Buffer.alloc(0) }, ask: studentAsk() })).toEqual({ ok: false, reason: "empty" });
    expect(await proposeList({ reader: "staff_list", file: { name: "list.pdf", type: "application/pdf", bytes: Buffer.from("%PDF-1.4") }, ask: staffAsk() })).toEqual({ ok: false, reason: "type" });
    const large = { name: "list.csv", type: "text/csv", bytes: Buffer.alloc(LIST_MAX_BYTES.staff_list + 1, "a") };
    expect(await proposeList({ reader: "staff_list", file: large, ask: staffAsk() })).toEqual({ ok: false, reason: "size" });
    // A student list may be larger than a staff list.
    const result = await proposeList({ reader: "student_list", file: { ...large, bytes: Buffer.concat([Buffer.from(csvText(STUDENT_ROWS)), Buffer.alloc(LIST_MAX_BYTES.staff_list, "\n")]) }, ask: studentAsk() });
    expect(result.ok).toBe(true);
  });

  it("names a reader of lists, or comes back as a reason, and never throws", async () => {
    expect(await proposeList({ reader: "timetable", file: csv(STAFF_ROWS), ask: staffAsk() } as unknown as ListRequest)).toEqual({ ok: false, reason: "type" });
    expect(await proposeList(null as unknown as ListRequest)).toEqual({ ok: false, reason: "type" });
    const result = await proposeList({ reader: "staff_list", ask: staffAsk() } as unknown as ListRequest);
    expect(result.ok).toBe(false);
    expect(await proposeList({ reader: "student_list", file: csv(STUDENT_ROWS), ask: null } as unknown as ListRequest)).toEqual({ ok: false, reason: "failed" });
  });
});
