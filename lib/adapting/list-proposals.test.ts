import ExcelJS from "exceljs";
import { describe, expect, it, vi } from "vitest";

/**
 * A school's staff list and student list read into the case file (A4): the
 * Rahat team's answers checked, the proposals as kept, the import format's
 * files they come out in, and the lists read from a CSV and from Excel by
 * the real readers, with no model. Anthropic's client is mocked so nothing
 * paid can run.
 */

vi.mock("@anthropic-ai/sdk", () => {
  class Anthropic {
    messages = { parse: vi.fn(), create: vi.fn() };
  }
  return { default: Anthropic, AnthropicError: Error };
});

import {
  cleanAdmittedOn,
  cleanClassAnswers,
  cleanClassChoice,
  cleanClassWord,
  cleanColumnRoles,
  cleanHeadingsRow,
  cleanPostKinds,
  cleanUnder,
  listFingerprintText,
  sessionRecordId,
  staffListFiles,
  studentListFiles,
  type StaffListAnswers,
  type StudentListAnswers,
} from "./list-proposals";
import { listFingerprint, proposeSetUp, readList, type CaseFile } from "./propose";
import { COLUMN_ROLES as STAFF_ROLES } from "./staff-list";
import { COLUMN_ROLES as STUDENT_ROLES } from "./student-list";

const csv = (text: string): CaseFile => ({ name: "file.csv", type: "text/csv", bytes: Buffer.from(text, "utf8") });
const SESSION = { name: "2026-27", startsOn: "2026-04-01", endsOn: "2027-03-31" };
const noStaffAnswers: StaffListAnswers = { headingsRow: null, columns: null, kinds: [] };
const noStudentAnswers: StudentListAnswers = { headingsRow: null, columns: null, admittedOn: null, classes: [], under: null, classWord: null };

const STAFF_CSV = [
  "Sunrise Public School,,,,",
  "Staff list 2026-27,,,,",
  "S.No,Name of Employee,Designation,Mobile No,Date of Joining",
  "1,Asha Rao,PGT (Physics),9810000001,01/04/2015",
  "2,Vikram Singh,Bus Wala,9810000002,01/07/2019",
  "3,,TGT,9810000003,",
  "4,Meena Gupta,Principal,9810000004,15/06/2010",
].join("\n");

const STUDENT_CSV = [
  "Adm No,Student Name,Class,Section,Father Name,Father Mobile,Date of Admission",
  "101,Aarav Sharma,VIII,B,Rajesh Sharma,9810000101,2019-04-01",
  "102,Diya Verma,VIII,B,Sunil Verma,9810000102,",
  "103,Rose Thomas,Prep-II,A,Mathew Thomas,9810000103,2025-04-01",
].join("\n");

describe("the Rahat team's answers", () => {
  it("takes a headings row from 1 to 100, and none when it is left empty", () => {
    expect(cleanHeadingsRow(undefined)).toBeNull();
    expect(cleanHeadingsRow("")).toBeNull();
    expect(cleanHeadingsRow(" 3 ")).toBe(3);
    expect(cleanHeadingsRow(100)).toBe(100);
    for (const bad of [0, 101, "3a", "-1", 2.5, "1e2", {}]) expect(cleanHeadingsRow(bad)).toBe("bad");
  });

  it("takes each column's role only from the list's own roles", () => {
    expect(cleanColumnRoles(undefined, STAFF_ROLES)).toBeNull();
    expect(cleanColumnRoles(["name", "post", "skip"], STAFF_ROLES)).toEqual(["name", "post", "skip"]);
    expect(cleanColumnRoles(["name", "fatherName"], STAFF_ROLES)).toBe("bad");
    expect(cleanColumnRoles(["name", "fatherName"], STUDENT_ROLES)).toEqual(["name", "fatherName"]);
    expect(cleanColumnRoles([], STAFF_ROLES)).toBe("bad");
    expect(cleanColumnRoles("name", STAFF_ROLES)).toBe("bad");
    expect(cleanColumnRoles(["constructor"], STAFF_ROLES)).toBe("bad");
  });

  it("takes a post title's kind of account, the last answer for a title winning", () => {
    expect(cleanPostKinds(undefined)).toEqual([]);
    expect(cleanPostKinds([{ key: "bus wala", kind: "transport" }, { key: "bus wala", kind: "support" }, { key: "hm", kind: "admin" }])).toEqual([
      { key: "bus wala", kind: "support" },
      { key: "hm", kind: "admin" },
    ]);
    for (const bad of [[{ key: "x", kind: "driver" }], [{ key: "", kind: "teacher" }], [{ key: "x".repeat(201), kind: "teacher" }], ["teacher"], "teacher"]) expect(cleanPostKinds(bad)).toBe("bad");
    expect(cleanPostKinds(Array.from({ length: 501 }, (_, i) => ({ key: `p${i}`, kind: "teacher" })))).toBe("bad");
  });

  it("takes each of the four answers for a Class's words, as the reader takes them", () => {
    expect(cleanClassChoice({ kind: "numbered", level: 8 })).toEqual({ kind: "numbered", level: 8 });
    expect(cleanClassChoice({ kind: "named", level: -1, shortName: " PP2 " })).toEqual({ kind: "named", level: -1, shortName: "PP2" });
    expect(cleanClassChoice({ kind: "named", level: null, shortName: "" })).toEqual({ kind: "named", level: null });
    expect(cleanClassChoice({ kind: "withSection", classWords: " VIII ", section: " B " })).toEqual({ kind: "withSection", classWords: "VIII", section: "B" });
    expect(cleanClassChoice({ kind: "withSection", classWords: "X", section: "" })).toEqual({ kind: "withSection", classWords: "X", section: null });
    expect(cleanClassChoice({ kind: "none", level: 3 })).toEqual({ kind: "none" });
    for (const bad of [
      { kind: "numbered", level: 0 },
      { kind: "numbered", level: 13 },
      { kind: "numbered", level: "8" },
      { kind: "named", level: -4 },
      { kind: "named", level: 1.5 },
      { kind: "named", level: null, shortName: "A short name too long" },
      { kind: "withSection", classWords: "", section: "B" },
      { kind: "withSection", classWords: "VIII", section: "x".repeat(41) },
      { kind: "class" },
      null,
    ]) {
      expect(cleanClassChoice(bad)).toBeNull();
    }
  });

  it("keeps the words beside each Class answer for the screen, and the last answer for a key", () => {
    expect(
      cleanClassAnswers([
        { key: "prep ii", words: "Prep-II", choice: { kind: "named", level: -1 } },
        { key: "prep ii", words: "Prep-II", choice: { kind: "named", level: 0 } },
        { key: "kg", choice: { kind: "none" } },
      ]),
    ).toEqual([
      { key: "prep ii", words: "Prep-II", choice: { kind: "named", level: 0 } },
      { key: "kg", words: "kg", choice: { kind: "none" } },
    ]);
    expect(cleanClassAnswers([{ key: "kg", choice: { kind: "numbered", level: 0 } }])).toBe("bad");
    expect(cleanClassAnswers({ key: "kg" })).toBe("bad");
  });

  it("takes an admission day, a sheet's Class and the school's word for Class, or none", () => {
    expect(cleanAdmittedOn("")).toBeNull();
    expect(cleanAdmittedOn("2026-04-01")).toBe("2026-04-01");
    expect(cleanAdmittedOn("2026-02-30")).toBe("bad");
    expect(cleanAdmittedOn("01/04/2026")).toBe("bad");
    expect(cleanUnder("  VIII-B ")).toBe("VIII-B");
    expect(cleanUnder("   ")).toBeNull();
    expect(cleanUnder("x".repeat(41))).toBe("bad");
    expect(cleanUnder(8)).toBe("bad");
    expect(cleanClassWord("Grade")).toBe("Grade");
    expect(cleanClassWord("")).toBeNull();
    expect(cleanClassWord("grade")).toBe("bad");
  });
});

describe("the import format's files", () => {
  it("names the session the Rahat team typed the same way every time", () => {
    expect(sessionRecordId("2026-27")).toBe("session-2026-27");
    expect(sessionRecordId(" Session 2026 / 27 ")).toBe("session-session-2026-27");
    expect(sessionRecordId("---")).toBe("session-named");
  });

  it("writes one record per line, in the files the loader reads, and nothing for no records", () => {
    expect(staffListFiles([{ id: "row-4", full_name: "Asha Rao", kind: "teacher", designation: "PGT" }])).toEqual({
      "staff.jsonl": '{"id":"row-4","full_name":"Asha Rao","kind":"teacher","designation":"PGT"}\n',
    });
    expect(staffListFiles([])).toEqual({ "staff.jsonl": "" });
    const files = studentListFiles(SESSION, { classes: [], sections: [], children: [], places: [], guardians: [], guardian_links: [] });
    expect(Object.keys(files)).toEqual(["sessions.jsonl", "classes.jsonl", "sections.jsonl", "children.jsonl", "places.jsonl", "guardians.jsonl", "guardian_links.jsonl"]);
    expect(files["sessions.jsonl"]).toBe('{"id":"session-2026-27","name":"2026-27","starts_on":"2026-04-01","ends_on":"2027-03-31"}\n');
    expect(files["children.jsonl"]).toBe("");
  });

  it("takes a fingerprint of every file's name and words, so one changed letter changes it", () => {
    const a = { "a.jsonl": "x\n", "b.jsonl": "" };
    expect(listFingerprintText(a)).toBe("a.jsonl\nx\n\u0000b.jsonl\n");
    expect(listFingerprint(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(listFingerprint(a)).toBe(listFingerprint({ ...a }));
    expect(listFingerprint({ "a.jsonl": "y\n", "b.jsonl": "" })).not.toBe(listFingerprint(a));
  });
});

describe("a staff list read into the case", () => {
  it("finds the headings under the school's title and keeps every record, every row that doesn't fit and why", async () => {
    const read = await readList({ reader: "staff_list", file: csv(STAFF_CSV), answers: noStaffAnswers });
    expect(read.ok).toBe(true);
    if (!read.ok || read.proposal.kind !== "staff_list") throw new Error("no reading");
    const p = read.proposal;
    expect(p.headingsRow).toBe(3);
    expect(p.columns.map((c) => c.role)).toEqual(["skip", "name", "post", "phone", "joinedOn"]);
    expect(p.records.map((r) => [r.full_name, r.kind, r.designation])).toEqual([
      ["Asha Rao", "teacher", "PGT"],
      ["Meena Gupta", "principal", "Principal"],
    ]);
    expect(p.rows).toBe(4);
    expect(p.problems.map((x) => [x.row, x.kind])).toEqual([
      [5, "post"],
      [6, "noName"],
    ]);
    expect(p.answers).toEqual(noStaffAnswers);
    expect(read.files["staff.jsonl"]!.trim().split("\n").map((l) => JSON.parse(l).full_name)).toEqual(["Asha Rao", "Meena Gupta"]);
  });

  it("reads it again with the Rahat team's kind for a post title and their choice for a column", async () => {
    const read = await readList({
      reader: "staff_list",
      file: csv(STAFF_CSV),
      answers: { headingsRow: 3, columns: ["code", "name", "post", "phone", "skip"], kinds: [{ key: "bus wala", kind: "transport" }] },
    });
    if (!read.ok || read.proposal.kind !== "staff_list") throw new Error("no reading");
    expect(read.proposal.records.map((r) => [r.id, r.full_name, r.kind, r.joined_on ?? null])).toEqual([
      ["1", "Asha Rao", "teacher", null],
      ["2", "Vikram Singh", "transport", null],
      ["4", "Meena Gupta", "principal", null],
    ]);
    expect(read.proposal.posts.find((x) => x.key === "bus wala")).toMatchObject({ kind: "transport", chosen: true });
    expect(read.proposal.answers.headingsRow).toBe(3);
  });

  it("says when it finds no headings, when the row named holds none, and when nothing is under them", async () => {
    expect(await readList({ reader: "staff_list", file: csv("a,b\n1,2\n"), answers: noStaffAnswers })).toEqual({ ok: false, reason: "no_headings" });
    expect(await readList({ reader: "staff_list", file: csv(STAFF_CSV), answers: { ...noStaffAnswers, headingsRow: 50 } })).toEqual({ ok: false, reason: "no_headings" });
    expect(await readList({ reader: "staff_list", file: csv("Name,Designation\n"), answers: noStaffAnswers })).toEqual({ ok: false, reason: "empty" });
    expect(await readList({ reader: "staff_list", file: { name: "file.pdf", type: "application/pdf", bytes: Buffer.from("%PDF") }, answers: noStaffAnswers })).toEqual({ ok: false, reason: "type" });
  });

  it("is a set-up reading like any other, with no model and no picture", async () => {
    const result = await proposeSetUp({ reader: "staff_list", file: csv(STAFF_CSV), answers: noStaffAnswers });
    expect(result).toMatchObject({ ok: true, pictures: [], model: null, usage: null, proposal: { kind: "staff_list" } });
  });
});

describe("a student list read into the case", () => {
  it("keeps how it was read and a fingerprint of its records, never the children themselves", async () => {
    const read = await readList({ reader: "student_list", file: csv(STUDENT_CSV), session: SESSION, answers: { ...noStudentAnswers, admittedOn: "2026-04-01" } });
    if (!read.ok || read.proposal.kind !== "student_list") throw new Error("no reading");
    const p = read.proposal;
    expect(p.session).toEqual(SESSION);
    expect(p.headingsRow).toBe(1);
    expect(p.rows).toBe(3);
    expect(p.counts).toMatchObject({ sessions: 1, children: 2, classes: 1, sections: 1 });
    expect(p.unread.map((u) => u.words)).toEqual(["Prep-II"]);
    expect(p.fingerprint).toBe(listFingerprint(read.files));
    expect(JSON.stringify(p)).not.toContain("Aarav Sharma");
    expect(read.files["children.jsonl"]).toContain("Aarav Sharma");
    expect(read.files["sections.jsonl"]).toContain('"session":"session-2026-27"');
  });

  it("gives the same records and fingerprint when read again with the same answers, and others with another answer", async () => {
    const answers: StudentListAnswers = { ...noStudentAnswers, admittedOn: "2026-04-01" };
    const once = await readList({ reader: "student_list", file: csv(STUDENT_CSV), session: SESSION, answers });
    const twice = await readList({ reader: "student_list", file: csv(STUDENT_CSV), session: SESSION, answers: JSON.parse(JSON.stringify(answers)) });
    if (!once.ok || !twice.ok || once.proposal.kind !== "student_list" || twice.proposal.kind !== "student_list") throw new Error("no reading");
    expect(twice.files).toEqual(once.files);
    expect(twice.proposal.fingerprint).toBe(once.proposal.fingerprint);

    const answered = await readList({
      reader: "student_list",
      file: csv(STUDENT_CSV),
      session: SESSION,
      answers: { ...answers, classes: [{ key: "prep ii", words: "Prep-II", choice: { kind: "named", level: 0 } }] },
    });
    if (!answered.ok || answered.proposal.kind !== "student_list") throw new Error("no reading");
    expect(answered.proposal.counts.children).toBe(3);
    expect(answered.proposal.unread).toEqual([]);
    expect(answered.proposal.fingerprint).not.toBe(once.proposal.fingerprint);
  });

  it("waits for an admission day, never making one up", async () => {
    const read = await readList({ reader: "student_list", file: csv(STUDENT_CSV), session: SESSION, answers: noStudentAnswers });
    if (!read.ok || read.proposal.kind !== "student_list") throw new Error("no reading");
    expect(read.proposal.problems.filter((x) => x.kind === "noAdmissionDay").map((x) => x.row)).toEqual([3]);
    expect(read.files["children.jsonl"]).not.toContain("Diya Verma");
  });

  it("refuses a session that is not one before the file is read", async () => {
    for (const session of [
      { name: "", startsOn: "2026-04-01", endsOn: "2027-03-31" },
      { name: "2026-27", startsOn: "2027-04-01", endsOn: "2026-03-31" },
      { name: "2026-27", startsOn: "2026-02-30", endsOn: "2027-03-31" },
    ]) {
      expect(await readList({ reader: "student_list", file: csv(STUDENT_CSV), session, answers: noStudentAnswers })).toEqual({ ok: false, reason: "session" });
    }
  });

  it("reads an Excel list, a Section's heading merged across the row being one cell", async () => {
    const book = new ExcelJS.Workbook();
    const ws = book.addWorksheet("Students");
    ws.addRow(["Adm No", "Student Name", "Father Name", "Date of Admission"]);
    ws.addRow(["Class VIII-B"]);
    ws.mergeCells("A2:D2");
    ws.addRow(["101", "Aarav Sharma", "Rajesh Sharma", "2019-04-01"]);
    const bytes = Buffer.from(await book.xlsx.writeBuffer());
    const read = await readList({ reader: "student_list", file: { name: "file.xlsx", type: "", bytes }, session: SESSION, answers: noStudentAnswers });
    if (!read.ok || read.proposal.kind !== "student_list") throw new Error("no reading");
    expect(read.proposal.classes.map((c) => [c.name, c.sections])).toEqual([["Class VIII", ["B"]]]);
    expect(read.proposal.counts.children).toBe(1);
  });
});
