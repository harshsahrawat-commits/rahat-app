import { describe, expect, it } from "vitest";
import { calendarProposal, readTimetableNames, salaryLayoutProposal } from "./proposals";
import {
  CASE_READERS,
  caseListsFrom,
  cleanReading,
  isAReading,
  jsonbBytes,
  keptProposal,
  pictureMissing,
  PROPOSAL_MAX_BYTES,
  proposalFits,
  proposeRequest,
  READER_KIND,
  readerMisfit,
  readersFor,
} from "./case-reading";
import { staffListProposal, studentListProposal } from "./list-proposals";
import { findHeadings as findStaffHeadings, readColumns as readStaffColumns, readStaffList } from "./staff-list";
import { findHeadings as findStudentHeadings, readColumns as readStudentColumns, readStudentList } from "./student-list";

const LIST_SESSION = { name: "2026-27", startsOn: "2026-04-01", endsOn: "2027-03-31" };
const NO_STAFF_ANSWERS = { headingsRow: null, columns: null, kinds: [] };
const NO_STUDENT_ANSWERS = { headingsRow: null, columns: null, admittedOn: null, classes: [], under: null, classWord: null };

/** A staff list's and a student list's readings, as the case keeps them, from rows of words. */
function staffFixture(rows: string[][]) {
  const headings = findStaffHeadings(rows)!;
  const columns = readStaffColumns(rows[headings]!);
  return staffListProposal(readStaffList(rows, headings, columns), { headings, columns, columnProblems: [], answers: NO_STAFF_ANSWERS });
}
function studentFixture(rows: string[][]) {
  const headings = findStudentHeadings(rows)!;
  const columns = readStudentColumns(rows[headings]!);
  const reading = readStudentList(rows, headings, columns, { session: { id: "session-2026-27", startsOn: LIST_SESSION.startsOn } });
  return studentListProposal(reading, { session: LIST_SESSION, headings, columns, columnProblems: [], answers: NO_STUDENT_ANSWERS, fingerprint: "f".repeat(64) });
}
const STAFF = staffFixture([
  ["Employee Code", "Name", "Designation", "Email"],
  ["E1", "Sara Khan", "PRT", "sara@sunrise.test"],
  ["E2", "Asha Rao", "TGT", ""],
]);
const STUDENTS = studentFixture([
  ["Adm No", "Student Name", "Class", "Section", "Date of Admission"],
  ["101", "Aarav Sharma", "VIII", "B", "2019-04-01"],
  ["102", "Diya Verma", "IV", "A", "2020-04-01"],
]);

/**
 * Asking a set-up reader to read a file of a school's case (case-reading.ts):
 * which reader takes which files, what the Rahat team types for a reading,
 * the request a reader is run with, and a kept proposal read back from the
 * case's own JSON before a screen trusts it.
 */

const MB = 1024 * 1024;
const PDF = "application/pdf";
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const file = (contentType: string, sizeBytes = 1000) => ({ contentType, sizeBytes });

describe("which reader takes which files", () => {
  it("offers a PDF the planner, the report card and the school's documents, never a sheet's reader", () => {
    expect(readersFor([file(PDF)])).toEqual(["planner", "report_card", "document"]);
  });

  it("offers a picture the letterhead as well", () => {
    expect(readersFor([file("image/jpeg")])).toEqual(["planner", "report_card", "document", "letterhead"]);
    expect(readersFor([file("image/png")])).toEqual(["planner", "report_card", "document", "letterhead"]);
  });

  it("takes a WebP picture as a report card or a letterhead, not as a planner's page", () => {
    expect(readersFor([file("image/webp")])).toEqual(["report_card", "document", "letterhead"]);
  });

  it("offers an Excel or CSV sheet the timetable, the salary sheet, the staff list and the student list", () => {
    expect(readersFor([file(XLSX)])).toEqual(["timetable", "salary_sheet", "staff_list", "student_list"]);
    expect(readersFor([file("text/csv")])).toEqual(["timetable", "salary_sheet", "staff_list", "student_list"]);
  });

  it("offers a list of up to 10 MB, larger than the timetable and the salary sheet take", () => {
    expect(readersFor([file("text/csv", 3 * 1024 * 1024)])).toEqual(["staff_list", "student_list"]);
    expect(readersFor([file(XLSX, 10 * 1024 * 1024)])).toEqual(["staff_list", "student_list"]);
    expect(readersFor([file(XLSX, 10 * 1024 * 1024 + 1)])).toEqual([]);
    expect(readerMisfit("student_list", [file(XLSX, 10 * 1024 * 1024 + 1)])).toBe("size");
    expect(readerMisfit("staff_list", [file(PDF)])).toBe("type");
    expect(readerMisfit("student_list", [file("text/csv"), file("text/csv")])).toBe("several");
  });

  it("offers a Word file the report card and the school's documents", () => {
    expect(readersFor([file(DOCX)])).toEqual(["report_card", "document"]);
  });

  it("offers nothing for a kind no set-up reader takes", () => {
    for (const type of ["application/vnd.ms-excel", "application/msword", "text/plain", "application/vnd.ms-powerpoint"]) expect(readersFor([file(type)])).toEqual([]);
    expect(readersFor([])).toEqual([]);
  });

  it("says why a reader does not fit", () => {
    expect(readerMisfit("planner", [])).toBe("none");
    expect(readerMisfit("timetable", [file(PDF)])).toBe("type");
    expect(readerMisfit("salary_sheet", [file(XLSX, 2 * MB + 1)])).toBe("size");
    expect(readerMisfit("timetable", [file("text/csv", 2 * MB)])).toBeNull();
    expect(readerMisfit("report_card", [file(PDF, 10 * MB + 1)])).toBe("size");
    expect(readerMisfit("letterhead", [file("image/png", 10 * MB + 1)])).toBe("size");
    expect(readerMisfit("report_card", [file(PDF), file(PDF)])).toBe("several");
  });

  it("takes up to three photos as one planner, and never a PDF with other pages", () => {
    const photo = file("image/jpeg");
    expect(readerMisfit("planner", [photo, photo, photo])).toBeNull();
    expect(readerMisfit("planner", [photo, photo, photo, photo])).toBe("pages");
    expect(readerMisfit("planner", [file(PDF), photo])).toBe("pages");
    expect(readerMisfit("planner", [file(PDF, 10 * MB + 1)])).toBe("size");
    expect(readerMisfit("planner", [file(XLSX)])).toBe("type");
  });

  it("says a letterhead that came as a PDF needs a picture, apart from any other wrong kind", () => {
    expect(readerMisfit("letterhead", [file(PDF)])).toBe("letterheadPdf");
    expect(readerMisfit("letterhead", [file(DOCX)])).toBe("type");
  });

  it("names a kind of proposal the case takes for every reader", () => {
    expect(CASE_READERS.map((r) => READER_KIND[r])).toEqual(["calendar", "timetable", "report_card", "document", "letterhead", "salary_sheet", "staff_list", "student_list"]);
  });
});

describe("what the Rahat team types for a reading", () => {
  const planner = { reader: "planner", sessionName: "  2026-27 ", sessionStartsOn: "2026-04-01", sessionEndsOn: "2027-03-31" };

  it("takes a planner with the session its dates fall in", () => {
    expect(cleanReading(planner)).toEqual({ ok: true, ask: { reader: "planner", session: { name: "2026-27", startsOn: "2026-04-01", endsOn: "2027-03-31" } } });
  });

  it("refuses a planner's session with no name, a day that is not one, or days out of order", () => {
    expect(cleanReading({ ...planner, sessionName: "   " })).toEqual({ ok: false, problem: "sessionName" });
    expect(cleanReading({ ...planner, sessionName: "x".repeat(41) })).toEqual({ ok: false, problem: "sessionNameLong" });
    expect(cleanReading({ ...planner, sessionStartsOn: "2026-02-30" })).toEqual({ ok: false, problem: "sessionStart" });
    expect(cleanReading({ ...planner, sessionEndsOn: "" })).toEqual({ ok: false, problem: "sessionEnd" });
    expect(cleanReading({ ...planner, sessionEndsOn: undefined })).toEqual({ ok: false, problem: "sessionEnd" });
    expect(cleanReading({ ...planner, sessionEndsOn: "2026-03-31" })).toEqual({ ok: false, problem: "sessionOrder" });
  });

  it("takes one of the school's other documents only as a kind Rahat has", () => {
    expect(cleanReading({ reader: "document", documentKind: "circular" })).toEqual({ ok: true, ask: { reader: "document", kind: "circular" } });
    expect(cleanReading({ reader: "document", documentKind: "report_card" })).toEqual({ ok: false, problem: "documentKind" });
    expect(cleanReading({ reader: "document" })).toEqual({ ok: false, problem: "documentKind" });
  });

  it("takes a salary sheet alone, or with a role for each column", () => {
    expect(cleanReading({ reader: "salary_sheet" })).toEqual({ ok: true, ask: { reader: "salary_sheet", roles: null } });
    expect(cleanReading({ reader: "salary_sheet", roles: ["name", "earning", "skip"] })).toEqual({ ok: true, ask: { reader: "salary_sheet", roles: ["name", "earning", "skip"] } });
    expect(cleanReading({ reader: "salary_sheet", roles: ["name", "salary"] })).toEqual({ ok: false, problem: "roles" });
    expect(cleanReading({ reader: "salary_sheet", roles: [] })).toEqual({ ok: false, problem: "roles" });
    expect(cleanReading({ reader: "salary_sheet", roles: "name" })).toEqual({ ok: false, problem: "roles" });
    expect(cleanReading({ reader: "salary_sheet", roles: Array(61).fill("skip") })).toEqual({ ok: false, problem: "roles" });
  });

  it("refuses a reader Rahat does not have, and nothing at all", () => {
    expect(cleanReading({ reader: "fees" })).toEqual({ ok: false, problem: "reader" });
    expect(cleanReading({})).toEqual({ ok: false, problem: "reader" });
    expect(cleanReading(null as never)).toEqual({ ok: false, problem: "reader" });
  });

  it("takes a staff list with the Rahat team's answers, or none", () => {
    expect(cleanReading({ reader: "staff_list" })).toEqual({ ok: true, ask: { reader: "staff_list", answers: NO_STAFF_ANSWERS } });
    expect(cleanReading({ reader: "staff_list", headingsRow: "3", listColumns: ["name", "post"], postKinds: [{ key: "bus wala", kind: "transport" }] })).toEqual({
      ok: true,
      ask: { reader: "staff_list", answers: { headingsRow: 3, columns: ["name", "post"], kinds: [{ key: "bus wala", kind: "transport" }] } },
    });
    expect(cleanReading({ reader: "staff_list", headingsRow: "0" })).toEqual({ ok: false, problem: "headingsRow" });
    expect(cleanReading({ reader: "staff_list", listColumns: ["name", "admissionNo"] })).toEqual({ ok: false, problem: "listColumns" });
    expect(cleanReading({ reader: "staff_list", postKinds: [{ key: "x", kind: "driver" }] })).toEqual({ ok: false, problem: "postKinds" });
  });

  it("takes a student list with the session its children are in and the Rahat team's answers", () => {
    const list = { reader: "student_list", sessionName: " 2026-27 ", sessionStartsOn: "2026-04-01", sessionEndsOn: "2027-03-31" };
    expect(cleanReading(list)).toEqual({ ok: true, ask: { reader: "student_list", session: LIST_SESSION, answers: NO_STUDENT_ANSWERS } });
    expect(
      cleanReading({ ...list, admittedOn: "2026-04-01", under: " VIII-B ", classWord: "Grade", listColumns: ["name", "class"], classAnswers: [{ key: "kg", words: "KG", choice: { kind: "named", level: 0 } }] }),
    ).toEqual({
      ok: true,
      ask: {
        reader: "student_list",
        session: LIST_SESSION,
        answers: { headingsRow: null, columns: ["name", "class"], admittedOn: "2026-04-01", classes: [{ key: "kg", words: "KG", choice: { kind: "named", level: 0 } }], under: "VIII-B", classWord: "Grade" },
      },
    });
    expect(cleanReading({ ...list, sessionName: "" })).toEqual({ ok: false, problem: "sessionName" });
    expect(cleanReading({ ...list, sessionEndsOn: "2026-03-31" })).toEqual({ ok: false, problem: "sessionOrder" });
    expect(cleanReading({ ...list, admittedOn: "1 April" })).toEqual({ ok: false, problem: "admittedOn" });
    expect(cleanReading({ ...list, classAnswers: [{ key: "kg", choice: { kind: "numbered", level: 0 } }] })).toEqual({ ok: false, problem: "classAnswers" });
    expect(cleanReading({ ...list, under: "x".repeat(41) })).toEqual({ ok: false, problem: "under" });
    expect(cleanReading({ ...list, classWord: "Year" })).toEqual({ ok: false, problem: "classWord" });
    expect(cleanReading({ ...list, listColumns: ["name", "post"] })).toEqual({ ok: false, problem: "listColumns" });
  });

  it("asks nothing more for a timetable, a report card or a letterhead, and ignores what does not belong", () => {
    expect(cleanReading({ reader: "timetable", sessionName: "2026-27", roles: ["name"] })).toEqual({ ok: true, ask: { reader: "timetable" } });
    expect(cleanReading({ reader: "report_card" })).toEqual({ ok: true, ask: { reader: "report_card" } });
    expect(cleanReading({ reader: "letterhead" })).toEqual({ ok: true, ask: { reader: "letterhead" } });
  });
});

describe("the request a reader is run with", () => {
  const bytes = new Uint8Array([1, 2, 3]);

  it("names a sheet by the kind the case recorded, which is how its reader tells Excel from CSV", () => {
    expect(proposeRequest({ reader: "timetable" }, [{ contentType: "text/csv", bytes }])).toEqual({ reader: "timetable", file: { name: "file.csv", type: "text/csv", bytes } });
    expect(proposeRequest({ reader: "salary_sheet", roles: null }, [{ contentType: XLSX, bytes }])).toEqual({ reader: "salary_sheet", file: { name: "file.xlsx", type: XLSX, bytes } });
  });

  it("passes the member's own column choices, the session and the document's kind", () => {
    expect(proposeRequest({ reader: "salary_sheet", roles: ["name", "net"] }, [{ contentType: "text/csv", bytes }])).toMatchObject({ reader: "salary_sheet", roles: ["name", "net"] });
    const session = { name: "2026-27", startsOn: "2026-04-01", endsOn: "2027-03-31" };
    const pages = [
      { contentType: "image/jpeg", bytes },
      { contentType: "image/png", bytes },
    ];
    expect(proposeRequest({ reader: "planner", session }, pages)).toEqual({
      reader: "planner",
      session,
      files: [
        { name: "file.jpg", type: "image/jpeg", bytes },
        { name: "file.png", type: "image/png", bytes },
      ],
    });
    expect(proposeRequest({ reader: "document", kind: "letter" }, [{ contentType: PDF, bytes }])).toEqual({ reader: "document", kind: "letter", file: { name: "file.pdf", type: PDF, bytes } });
    expect(proposeRequest({ reader: "letterhead" }, [{ contentType: "image/webp", bytes }])).toEqual({ reader: "letterhead", file: { name: "file.webp", type: "image/webp", bytes } });
  });

  it("passes a list's answers, and a student list's session", () => {
    const answers = { ...NO_STAFF_ANSWERS, headingsRow: 2 };
    expect(proposeRequest({ reader: "staff_list", answers }, [{ contentType: XLSX, bytes }])).toEqual({ reader: "staff_list", answers, file: { name: "file.xlsx", type: XLSX, bytes } });
    expect(proposeRequest({ reader: "student_list", session: LIST_SESSION, answers: NO_STUDENT_ANSWERS }, [{ contentType: "text/csv", bytes }])).toEqual({
      reader: "student_list",
      session: LIST_SESSION,
      answers: NO_STUDENT_ANSWERS,
      file: { name: "file.csv", type: "text/csv", bytes },
    });
    // Only the Rahat team's reading lets a model read a student list's layout; the download never does.
    expect(proposeRequest({ reader: "student_list", session: LIST_SESSION, answers: NO_STUDENT_ANSWERS }, [{ contentType: "text/csv", bytes }], {}, { layout: true })).toMatchObject({ reader: "student_list", layout: true });
    expect(proposeRequest({ reader: "staff_list", answers: NO_STAFF_ANSWERS }, [{ contentType: "text/csv", bytes }], {}, { layout: true })).not.toHaveProperty("layout");
  });

  it("tells a student list's layout reader the name the file was uploaded under, and picks the parser by its kind alone", () => {
    const uploaded = [{ contentType: XLSX, bytes, name: "VIII-B students.xlsx" }];
    expect(proposeRequest({ reader: "student_list", session: LIST_SESSION, answers: NO_STUDENT_ANSWERS }, uploaded, {}, { layout: true })).toEqual({
      reader: "student_list",
      session: LIST_SESSION,
      answers: NO_STUDENT_ANSWERS,
      layout: true,
      fileName: "VIII-B students.xlsx",
      file: { name: "file.xlsx", type: XLSX, bytes },
    });
    // The download makes the records again from the answers kept, with no model and so no name.
    expect(proposeRequest({ reader: "student_list", session: LIST_SESSION, answers: NO_STUDENT_ANSWERS }, uploaded)).not.toHaveProperty("fileName");
    expect(proposeRequest({ reader: "staff_list", answers: NO_STAFF_ANSWERS }, uploaded, {}, { layout: true })).not.toHaveProperty("fileName");
  });

  it("tells a timetable the staff, and a planner the Classes, of the lists the case holds", () => {
    const staff = [{ id: "E1", name: "Sara Khan", email: "sara@sunrise.test" }];
    const classes = [{ id: "class-8", name: "Class VIII" }];
    expect(proposeRequest({ reader: "timetable" }, [{ contentType: "text/csv", bytes }], { staff, classes })).toEqual({ reader: "timetable", staff, file: { name: "file.csv", type: "text/csv", bytes } });
    expect(proposeRequest({ reader: "planner", session: LIST_SESSION }, [{ contentType: PDF, bytes }], { staff, classes })).toMatchObject({ reader: "planner", classes });
    // No list in the case: read as before, by names alone and for the whole school.
    expect(proposeRequest({ reader: "timetable" }, [{ contentType: "text/csv", bytes }], { staff: [] })).not.toHaveProperty("staff");
    expect(proposeRequest({ reader: "planner", session: LIST_SESSION }, [{ contentType: PDF, bytes }], {})).not.toHaveProperty("classes");
    expect(proposeRequest({ reader: "salary_sheet", roles: null }, [{ contentType: "text/csv", bytes }], { staff })).not.toHaveProperty("staff");
  });
});

describe("the lists a case holds", () => {
  const live = { id: "s1", removed_at: null };
  const kept = (over: Record<string, unknown>) => ({ id: "p1", source_id: "s1", kind: "staff_list", body: STAFF as unknown, added_at: "2026-11-24T05:00:00Z", removed_at: null as string | null, ...over });

  it("takes the staff and the Classes of the newest lists in use", () => {
    const older = staffFixture([
      ["Name", "Designation"],
      ["Old Name", "PRT"],
    ]);
    const lists = caseListsFrom(
      [
        kept({ id: "p0", body: older, added_at: "2026-11-23T05:00:00Z" }),
        kept({}),
        kept({ id: "p2", kind: "student_list", body: STUDENTS }),
      ],
      [live],
    );
    expect(lists.staff).toEqual([
      { id: "E1", name: "Sara Khan", email: "sara@sunrise.test" },
      { id: "E2", name: "Asha Rao", email: null },
    ]);
    expect(lists.classes).toEqual([
      { id: "class-4", name: "Class IV" },
      { id: "class-8", name: "Class VIII" },
    ]);
  });

  it("leaves out a reading set aside, a source removed, a body it cannot read and a record no reader makes", () => {
    expect(caseListsFrom([kept({ removed_at: "2026-11-24T06:00:00Z" })], [live])).toEqual({});
    expect(caseListsFrom([kept({})], [{ id: "s1", removed_at: "2026-11-24T06:00:00Z" }])).toEqual({});
    expect(caseListsFrom([kept({ body: { kind: "staff_list" } })], [live])).toEqual({});
    expect(caseListsFrom([kept({ body: { ...STAFF, records: [null, { id: 7 }, { id: "E9", full_name: "Kept" }] } })], [live]).staff).toEqual([{ id: "E9", name: "Kept", email: null }]);
  });
});

describe("what counts as a reading", () => {
  it("leaves out a refusal made before the file was read", () => {
    for (const reason of ["type", "size", "pages", "session"]) expect(isAReading(reason)).toBe(false);
    for (const reason of ["empty", "unreadable", "no_headings", "too_many", "not_this_kind", "no_key", "refused", "failed"]) expect(isAReading(reason)).toBe(true);
  });
});

describe("a kept proposal, read back", () => {
  const SESSION = { name: "2026-27", startsOn: "2026-04-01", endsOn: "2027-03-31" };
  const calendar = calendarProposal({ saturdays: "all", days: [] }, SESSION, []);
  const timetable = readTimetableNames([
    ["Day", "Period", "Section", "Subject", "Teacher"],
    ["Monday", "1", "4-A", "Maths", "Sara Khan"],
  ]);
  const salary = salaryLayoutProposal([["Employee Name", "Basic Pay", "Net Pay"]], "csv");
  if (!timetable.ok || !salary.ok) throw new Error("the fixtures should read");
  const viaJson = <T>(value: T) => JSON.parse(JSON.stringify(value)) as unknown;

  it("takes each kind as its reader made it, after a trip through the database's JSON", () => {
    expect(keptProposal("calendar", viaJson(calendar))).toEqual(calendar);
    expect(keptProposal("timetable", viaJson(timetable.proposal))).toEqual(timetable.proposal);
    expect(keptProposal("salary_sheet", viaJson(salary.proposal))).toEqual(salary.proposal);
    const letterhead = { kind: "letterhead", preset: "centred", name: "Sunrise School", lines: ["Sector 4"], font: "tinos", logo: true, boardLogo: false };
    expect(keptProposal("letterhead", letterhead)).toEqual(letterhead);
    const card = { kind: "report_card", body: { type: "doc", content: [] }, unplaced: [], placed: 3 };
    expect(keptProposal("report_card", card)).toEqual(card);
    expect(keptProposal("document", { ...card, kind: "document", documentKind: "circular" })).toMatchObject({ kind: "document", documentKind: "circular" });
  });

  it("refuses a body whose kind is not its row's, or that is missing what a screen walks", () => {
    expect(keptProposal("timetable", viaJson(calendar))).toBeNull();
    expect(keptProposal("calendar", { kind: "calendar", session: SESSION, days: "many", left: 0 })).toBeNull();
    expect(keptProposal("timetable", { ...timetable.proposal, lessons: null })).toBeNull();
    expect(keptProposal("document", { kind: "document", documentKind: "poster", body: {}, unplaced: [], placed: 0 })).toBeNull();
    expect(keptProposal("salary_sheet", { ...salary.proposal, layout: [] })).toBeNull();
    expect(keptProposal("letterhead", { kind: "letterhead", name: "Sunrise", lines: [] })).toBeNull();
    for (const body of [null, [], "calendar", 7]) expect(keptProposal("calendar", body)).toBeNull();
  });

  it("takes a staff list's and a student list's readings after a trip through the database's JSON, and refuses one missing a part", () => {
    expect(keptProposal("staff_list", viaJson(STAFF))).toEqual(STAFF);
    expect(keptProposal("student_list", viaJson(STUDENTS))).toEqual(STUDENTS);
    expect(keptProposal("staff_list", { kind: "staff_list" })).toBeNull();
    expect(keptProposal("staff_list", { ...STAFF, records: {} })).toBeNull();
    expect(keptProposal("staff_list", { ...STAFF, answers: [] })).toBeNull();
    expect(keptProposal("student_list", { ...STUDENTS, fingerprint: null })).toBeNull();
    expect(keptProposal("student_list", { ...STUDENTS, counts: [] })).toBeNull();
    expect(keptProposal("student_list", { ...STUDENTS, unread: null })).toBeNull();
    const withLayout = { ...STUDENTS, layout: { read: true, proposed: [], unsure: [], dropped: [] } };
    expect(keptProposal("student_list", viaJson(withLayout))).toEqual(withLayout);
    expect(keptProposal("student_list", { ...STUDENTS, layout: "read" })).toBeNull();
    expect(keptProposal("student_list", viaJson(STAFF))).toBeNull();
  });

  it("measures a proposal against what the case takes", () => {
    expect(proposalFits(calendar)).toBe(true);
    const huge = { ...calendar, days: Array.from({ length: 30_000 }, (_, i) => ({ kind: "closed", name: `Holiday ${i} ${"x".repeat(120)}`, startsOn: "2026-11-07", endsOn: "2026-11-07", wholeSchool: true, classes: [], flags: [], note: null, noClasses: false })) };
    expect(proposalFits(huge as never)).toBe(false);
  });

  it("weighs a body as Postgres writes it, with a space after every colon and comma", () => {
    // Asked of Postgres 16: select octet_length('{"a":1,"b":[1,2,3],"c":{"d":"é"}}'::jsonb::text) is 42.
    expect(jsonbBytes({ a: 1, b: [1, 2, 3], c: { d: "é" } })).toBe(42);
    expect(jsonbBytes({})).toBe(2);
    expect(jsonbBytes([])).toBe(2);
    expect(jsonbBytes({ a: undefined, b: [undefined] })).toBe('{"b": [null]}'.length);
    // A week of many short values fits as JSON.stringify writes it and not as the case measures it.
    const lessons = Array.from({ length: 300_000 }, () => [1, 2, 3, 4, 5]);
    const body = { kind: "timetable", lessons };
    expect(new TextEncoder().encode(JSON.stringify(body)).byteLength).toBeLessThan(PROPOSAL_MAX_BYTES);
    expect(jsonbBytes(body)).toBeGreaterThan(PROPOSAL_MAX_BYTES);
    expect(proposalFits(body as never)).toBe(false);
  });

  it("knows a letterhead that says it has a logo the case does not hold", () => {
    const letterhead = { kind: "letterhead", logo: true, boardLogo: true };
    expect(pictureMissing("letterhead", letterhead, [])).toBe(true);
    expect(pictureMissing("letterhead", letterhead, ["logo"])).toBe(true);
    expect(pictureMissing("letterhead", letterhead, ["board_logo", "logo"])).toBe(false);
    expect(pictureMissing("letterhead", { kind: "letterhead", logo: false, boardLogo: false }, [])).toBe(false);
    expect(pictureMissing("calendar", { logo: true }, [])).toBe(false);
    expect(pictureMissing("letterhead", null, [])).toBe(false);
  });
});
