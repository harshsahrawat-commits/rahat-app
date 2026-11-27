import { describe, expect, it } from "vitest";
import { calendarProposal, readTimetableNames, salaryLayoutProposal } from "./proposals";
import { CASE_READERS, cleanReading, isAReading, isListAsk, jsonbBytes, keptProposal, listRequest, pictureMissing, PROPOSAL_MAX_BYTES, proposalFits, proposeRequest, READER_KIND, readerMisfit, readersFor } from "./case-reading";
import { SESSION_ASK, STAFF_ROWS, STUDENT_ROWS } from "./list-fixtures";
import { cleanStaffAsk, cleanStudentAsk, readStaffSheet, readStudentSheet } from "./list-proposals";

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

  it("offers an Excel or CSV sheet the timetable, the salary sheet and the two lists only", () => {
    expect(readersFor([file(XLSX)])).toEqual(["timetable", "salary_sheet", "staff_list", "student_list"]);
    expect(readersFor([file("text/csv")])).toEqual(["timetable", "salary_sheet", "staff_list", "student_list"]);
  });

  it("takes a student list larger than the other sheets, up to 5 MB, and one file only", () => {
    expect(readersFor([file("text/csv", 3 * MB)])).toEqual(["student_list"]);
    expect(readerMisfit("staff_list", [file(XLSX, 2 * MB + 1)])).toBe("size");
    expect(readerMisfit("student_list", [file(XLSX, 5 * MB)])).toBeNull();
    expect(readerMisfit("student_list", [file(XLSX, 5 * MB + 1)])).toBe("size");
    expect(readerMisfit("student_list", [file(XLSX), file(XLSX)])).toBe("several");
    expect(readerMisfit("staff_list", [file(PDF)])).toBe("type");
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

  it("takes a staff list alone, or with the member's columns and where a post belongs", () => {
    expect(cleanReading({ reader: "staff_list" })).toEqual({ ok: true, ask: { reader: "staff_list", ask: { columns: null, kinds: [] } } });
    expect(cleanReading({ reader: "staff_list", columns: ["name", "post"], kinds: [{ key: "ayah", kind: "support" }] })).toEqual({
      ok: true,
      ask: { reader: "staff_list", ask: { columns: ["name", "post"], kinds: [{ key: "ayah", kind: "support" }] } },
    });
    expect(cleanReading({ reader: "staff_list", columns: ["name", "salary"] })).toEqual({ ok: false, problem: "columns" });
    expect(cleanReading({ reader: "staff_list", kinds: [{ key: "ayah", kind: "owner" }] })).toEqual({ ok: false, problem: "kinds" });
  });

  it("takes a student list only with the session its children's places are in", () => {
    expect(cleanReading({ reader: "student_list", ...SESSION_ASK })).toEqual({
      ok: true,
      ask: { reader: "student_list", ask: { columns: null, session: { id: "2026-27", startsOn: "2026-04-01" }, admittedOn: null, under: null, classWord: null, classes: [] } },
    });
    expect(cleanReading({ reader: "student_list" })).toEqual({ ok: false, problem: "sessionName" });
    expect(cleanReading({ reader: "student_list", sessionName: "2026-27" })).toEqual({ ok: false, problem: "sessionStart" });
    expect(cleanReading({ reader: "student_list", ...SESSION_ASK, admittedOn: "soon" })).toEqual({ ok: false, problem: "admittedOn" });
    expect(cleanReading({ reader: "student_list", ...SESSION_ASK, classes: [{ key: "daffodils", choice: { kind: "numbered", level: 40 } }] })).toEqual({ ok: false, problem: "classes" });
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

  it("gives a list's reader the member's answers on the source's one file, named by the kind the case recorded", () => {
    const staff = cleanReading({ reader: "staff_list", kinds: [{ key: "ayah", kind: "support" }] });
    const students = cleanReading({ reader: "student_list", ...SESSION_ASK });
    if (!staff.ok || !students.ok || !isListAsk(staff.ask) || !isListAsk(students.ask)) throw new Error("expected two lists' asks");
    expect(listRequest(staff.ask, { contentType: XLSX, bytes })).toEqual({ reader: "staff_list", file: { name: "file.xlsx", type: XLSX, bytes }, ask: { columns: null, kinds: [{ key: "ayah", kind: "support" }] } });
    expect(listRequest(students.ask, { contentType: "text/csv", bytes })).toMatchObject({ reader: "student_list", file: { name: "file.csv" }, ask: { session: { id: "2026-27" } } });
    expect(isListAsk({ reader: "timetable" })).toBe(false);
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

  it("takes a staff list's and a student list's reading as kept, and refuses one that is only a kind", () => {
    const staffAsk = cleanStaffAsk({});
    const studentAsk = cleanStudentAsk(SESSION_ASK);
    if (!staffAsk.ok || !studentAsk.ok) throw new Error("the answers should be taken");
    const staff = readStaffSheet(STAFF_ROWS, "csv", staffAsk.ask);
    const students = readStudentSheet(STUDENT_ROWS, "csv", studentAsk.ask);
    if (!staff.ok || !students.ok) throw new Error("the lists should read");
    expect(keptProposal("staff_list", viaJson({ ...staff.read, files: [] }))).toMatchObject({ kind: "staff_list", people: 6 });
    expect(keptProposal("student_list", viaJson({ ...students.read, files: [] }))).toMatchObject({ kind: "student_list", children: 4 });
    expect(keptProposal("staff_list", { kind: "staff_list" })).toBeNull();
    expect(keptProposal("student_list", viaJson({ ...staff.read, files: [] }))).toBeNull();
    expect(proposalFits({ ...staff.read, files: [] })).toBe(true);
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
