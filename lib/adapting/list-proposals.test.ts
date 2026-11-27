import { describe, expect, it } from "vitest";
import { checkRecord } from "../../scripts/school-import/package.mjs";
import { SESSION_ASK, STAFF_ROWS, STUDENT_ROWS } from "./list-fixtures";
import {
  ANSWERS_MAX,
  cleanStaffAsk,
  cleanStudentAsk,
  isListKind,
  keptAsk,
  keptListProposal,
  LIST_FILES,
  listFileText,
  readStaffSheet,
  readStudentSheet,
  UNDER_MAX,
  type ListProposal,
  type StaffListAsk,
  type StudentListAsk,
} from "./list-proposals";

/**
 * A staff list's and a student list's reading on the case file
 * (list-proposals.ts): what the Rahat team may answer, what a reading keeps
 * (how the list was read, never its records), the import files as text, the
 * answers read back to make the records again, and a kept reading read back
 * from the case's own JSON.
 */

const staffAsk = (input: Parameters<typeof cleanStaffAsk>[0] = {}): StaffListAsk => {
  const cleaned = cleanStaffAsk(input);
  if (!cleaned.ok) throw new Error(`expected the answers to be taken, got ${cleaned.problem}`);
  return cleaned.ask;
};
const studentAsk = (input: Parameters<typeof cleanStudentAsk>[0] = {}): StudentListAsk => {
  const cleaned = cleanStudentAsk({ ...SESSION_ASK, ...input });
  if (!cleaned.ok) throw new Error(`expected the answers to be taken, got ${cleaned.problem}`);
  return cleaned.ask;
};
const staffRead = (ask: StaffListAsk = staffAsk()) => {
  const reading = readStaffSheet(STAFF_ROWS, "csv", ask);
  if (!reading.ok) throw new Error("expected the staff list to be read");
  return reading;
};
const studentRead = (ask: StudentListAsk = studentAsk()) => {
  const reading = readStudentSheet(STUDENT_ROWS, "excel", ask);
  if (!reading.ok) throw new Error("expected the student list to be read");
  return reading;
};
/** A reading as the case keeps it: with its files' fingerprints, after a trip through the database's JSON. */
const kept = (read: object): unknown => JSON.parse(JSON.stringify({ ...read, files: [{ name: "staff", count: 3, sha256: "a".repeat(64) }] }));

describe("what the Rahat team answers for a staff list", () => {
  it("takes nothing at all as Rahat's own reading", () => {
    expect(cleanStaffAsk({})).toEqual({ ok: true, ask: { columns: null, kinds: [] } });
    expect(cleanStaffAsk({ columns: null, kinds: null })).toEqual({ ok: true, ask: { columns: null, kinds: [] } });
  });

  it("takes a role for each column and a place for a post, the admin among them", () => {
    const ask = staffAsk({ columns: ["skip", "code", "name", "post"], kinds: [{ key: "art craft", kind: "teacher" }, { key: "manager", kind: "admin" }] });
    expect(ask.columns).toEqual(["skip", "code", "name", "post"]);
    expect(ask.kinds).toEqual([
      { key: "art craft", kind: "teacher" },
      { key: "manager", kind: "admin" },
    ]);
  });

  it("keeps the last answer when a post is answered twice", () => {
    expect(staffAsk({ kinds: [{ key: "ayah", kind: "teacher" }, { key: "ayah", kind: "support" }] }).kinds).toEqual([{ key: "ayah", kind: "support" }]);
  });

  it("refuses columns that are not roles of this reader, none at all, or too many", () => {
    expect(cleanStaffAsk({ columns: ["name", "salary"] })).toEqual({ ok: false, problem: "columns" });
    expect(cleanStaffAsk({ columns: [] })).toEqual({ ok: false, problem: "columns" });
    expect(cleanStaffAsk({ columns: "name" })).toEqual({ ok: false, problem: "columns" });
    expect(cleanStaffAsk({ columns: Array.from({ length: 61 }, () => "skip") })).toEqual({ ok: false, problem: "columns" });
    // A student list's role is not a staff list's.
    expect(cleanStaffAsk({ columns: ["name", "fatherName"] })).toEqual({ ok: false, problem: "columns" });
  });

  it("refuses a place that is no kind of account, an answer with no key, or too many answers", () => {
    expect(cleanStaffAsk({ kinds: [{ key: "ayah", kind: "owner" }] })).toEqual({ ok: false, problem: "kinds" });
    expect(cleanStaffAsk({ kinds: [{ key: "", kind: "teacher" }] })).toEqual({ ok: false, problem: "kinds" });
    expect(cleanStaffAsk({ kinds: [{ key: "x".repeat(201), kind: "teacher" }] })).toEqual({ ok: false, problem: "kinds" });
    expect(cleanStaffAsk({ kinds: ["teacher"] })).toEqual({ ok: false, problem: "kinds" });
    expect(cleanStaffAsk({ kinds: Array.from({ length: ANSWERS_MAX + 1 }, (_, i) => ({ key: `post ${i}`, kind: "teacher" })) })).toEqual({ ok: false, problem: "kinds" });
  });
});

describe("what the Rahat team answers for a student list", () => {
  it("needs the session's name and its first day, and tidies the name", () => {
    expect(cleanStudentAsk({ sessionName: "  2026-27 ", sessionStartsOn: "2026-04-01" })).toEqual({
      ok: true,
      ask: { columns: null, session: { id: "2026-27", startsOn: "2026-04-01" }, admittedOn: null, under: null, classWord: null, classes: [] },
    });
    expect(cleanStudentAsk({ sessionStartsOn: "2026-04-01" })).toEqual({ ok: false, problem: "sessionName" });
    expect(cleanStudentAsk({ sessionName: "x".repeat(41), sessionStartsOn: "2026-04-01" })).toEqual({ ok: false, problem: "sessionNameLong" });
    expect(cleanStudentAsk({ sessionName: "2026-27", sessionStartsOn: "2026-02-30" })).toEqual({ ok: false, problem: "sessionStart" });
    expect(cleanStudentAsk({ sessionName: "2026-27" })).toEqual({ ok: false, problem: "sessionStart" });
  });

  it("takes an admission day, the Class the whole sheet is for and the school's word for Class, each only when given", () => {
    const ask = studentAsk({ admittedOn: "2026-04-06", under: "  VIII - B ", classWord: "Grade" });
    expect(ask).toMatchObject({ admittedOn: "2026-04-06", under: "VIII - B", classWord: "Grade" });
    expect(studentAsk({ admittedOn: "", under: "   ", classWord: "" })).toMatchObject({ admittedOn: null, under: null, classWord: null });
  });

  it("refuses an admission day that is not a day, a sheet's Class too long, and a word for Class Rahat does not have", () => {
    expect(cleanStudentAsk({ ...SESSION_ASK, admittedOn: "06/04/2026" })).toEqual({ ok: false, problem: "admittedOn" });
    expect(cleanStudentAsk({ ...SESSION_ASK, admittedOn: 20260406 })).toEqual({ ok: false, problem: "admittedOn" });
    expect(cleanStudentAsk({ ...SESSION_ASK, under: "x".repeat(UNDER_MAX + 1) })).toEqual({ ok: false, problem: "under" });
    expect(cleanStudentAsk({ ...SESSION_ASK, classWord: "Form" })).toEqual({ ok: false, problem: "classWord" });
  });

  it("takes a Class answered as one of Class I to XII, or as a Class of its own at a level or none", () => {
    const ask = studentAsk({
      classes: [
        { key: "daffodils", choice: { kind: "numbered", level: 1 } },
        { key: "play group", choice: { kind: "named", level: -3, shortName: "  PG " } },
        { key: "special", choice: { kind: "named", level: null } },
        { key: "bridge", choice: { kind: "named" } },
      ],
    });
    expect(ask.classes).toEqual([
      { key: "daffodils", choice: { kind: "numbered", level: 1 } },
      { key: "play group", choice: { kind: "named", level: -3, shortName: "PG" } },
      { key: "special", choice: { kind: "named", level: null } },
      { key: "bridge", choice: { kind: "named", level: null } },
    ]);
  });

  it("refuses a Class answered as no Class there is", () => {
    const refused = (choice: unknown) => expect(cleanStudentAsk({ ...SESSION_ASK, classes: [{ key: "daffodils", choice }] })).toEqual({ ok: false, problem: "classes" });
    refused({ kind: "numbered", level: 13 });
    refused({ kind: "numbered", level: 0 });
    refused({ kind: "numbered", level: 1.5 });
    refused({ kind: "named", level: -4 });
    refused({ kind: "named", level: 13 });
    refused({ kind: "named", level: "1" });
    refused({ kind: "named", level: null, shortName: "x".repeat(41) });
    refused({ kind: "section" });
    refused(null);
    expect(cleanStudentAsk({ ...SESSION_ASK, classes: [{ choice: { kind: "numbered", level: 1 } }] })).toEqual({ ok: false, problem: "classes" });
  });

  it("refuses columns that are not this reader's roles", () => {
    expect(cleanStudentAsk({ ...SESSION_ASK, columns: ["name", "post"] })).toEqual({ ok: false, problem: "columns" });
    expect(studentAsk({ columns: ["name", "class"] }).columns).toEqual(["name", "class"]);
  });
});

describe("a staff list's reading", () => {
  it("keeps how the list was read, who fits by kind, every post, every row that does not fit, and the admin", () => {
    const { read } = staffRead();
    expect(read).toMatchObject({ kind: "staff_list", from: "csv", headingsRow: 3, people: 6, adminName: "Mr. Vikram Rao", cutShort: false, columnProblems: [] });
    expect(read.columns.map((c) => c.role)).toEqual(["skip", "code", "name", "post", "phone", "joinedOn"]);
    expect(read.asked).toEqual({ columns: false, kinds: [] });
    expect(read.byKind).toEqual([
      { kind: "principal", count: 1 },
      { kind: "teacher", count: 2 },
    ]);
    expect(read.posts.map((p) => [p.key, p.kind])).toEqual([
      ["principal", "principal"],
      ["pgt", "teacher"],
      ["tgt maths", "teacher"],
      ["art craft", null],
      ["accountant", "accounts"],
      ["school administrator", "admin"],
    ]);
    expect(read.problems).toEqual([
      { row: 7, kind: "post", words: "Art & Craft" },
      { row: 8, kind: "phone", words: "98100" },
      { row: 9, kind: "admin" },
    ]);
  });

  it("makes the staff file's records beside the reading, each one the import format takes, and keeps none of them in it", () => {
    const { read, records } = staffRead();
    expect(Object.keys(records)).toEqual([...LIST_FILES.staff_list]);
    expect(records.staff!.map((r) => (r as { id: string }).id)).toEqual(["GV001", "GV002", "GV003"]);
    for (const record of records.staff!) expect(checkRecord("staff", record)).toEqual([]);
    expect(read).not.toHaveProperty("records");
    // No one's phone is kept with the reading: the file the case holds has it.
    expect(JSON.stringify(read)).not.toContain("9810000001");
  });

  it("places a post where the member says, and remembers the answer", () => {
    const { read, records } = staffRead(staffAsk({ kinds: [{ key: "art craft", kind: "teacher" }] }));
    expect(read.asked.kinds).toEqual([{ key: "art craft", kind: "teacher" }]);
    expect(read.posts.find((p) => p.key === "art craft")).toMatchObject({ kind: "teacher", chosen: true });
    expect(records.staff).toHaveLength(4);
    expect(read.problems.map((p) => p.kind)).toEqual(["phone", "admin"]);
  });

  it("reads the columns the member's way, and says the columns are theirs only when the reader took them", () => {
    // The joining day read as the day the person left: every row with one now has no joining day.
    const columns = ["skip", "code", "name", "post", "phone", "leftOn"];
    const mine = staffRead(staffAsk({ columns }));
    expect(mine.read.asked.columns).toBe(true);
    expect(mine.read.columns.map((c) => c.role)).toEqual(columns);
    // One role too few for this sheet: the reader keeps its own reading, and the reading says so.
    const short = staffRead(staffAsk({ columns: columns.slice(0, 3) }));
    expect(short.read.asked.columns).toBe(false);
    expect(short.read.columns.map((c) => c.role)).toEqual(["skip", "code", "name", "post", "phone", "joinedOn"]);
  });

  it("says when there are no headings to read under", () => {
    expect(readStaffSheet([["Hello"], ["there"]], "csv", staffAsk())).toEqual({ ok: false, problem: "noHeader" });
  });
});

describe("a student list's reading", () => {
  it("keeps the session it was read for, each Class and Section with its children, the words it cannot place and every row that does not fit", () => {
    const { read } = studentRead();
    expect(read).toMatchObject({ kind: "student_list", from: "excel", headingsRow: 3, children: 4, cutShort: false });
    expect(read.asked).toEqual({ columns: false, session: { id: "2026-27", startsOn: "2026-04-01" }, admittedOn: null, under: null, classWord: null, classes: [] });
    expect(read.classes.map((c) => [c.id, c.name, c.spellings])).toEqual([
      ["class-5", "Class V", ["V"]],
      ["class-8", "Class VIII", ["VIII", "8th"]],
    ]);
    expect(read.sections).toEqual([
      { classId: "class-5", class: "Class V", section: "A", children: 1 },
      { classId: "class-8", class: "Class VIII", section: "B", children: 1 },
    ]);
    expect(read.unread).toEqual([{ words: "Daffodils", key: "daffodils", rows: [7] }]);
    expect(read.problems).toEqual([
      { row: 6, kind: "noAdmissionDay" },
      { row: 7, kind: "class", heading: "Class", words: "Daffodils" },
    ]);
  });

  it("makes the six import files' records beside the reading, each one the import format takes", () => {
    const { read, records } = studentRead();
    expect(Object.keys(records)).toEqual([...LIST_FILES.student_list]);
    expect(LIST_FILES.student_list.map((name) => records[name]!.length)).toEqual([2, 2, 2, 2, 1, 2]);
    for (const name of LIST_FILES.student_list) for (const record of records[name]!) expect(checkRecord(name, record)).toEqual([]);
    expect(read).not.toHaveProperty("records");
    expect(JSON.stringify(read)).not.toContain("9810000001");
  });

  it("uses the member's admission day for a row that gives none, and their answer for a Class's words", () => {
    const { read, records } = studentRead(studentAsk({ admittedOn: "2026-04-06", classes: [{ key: "daffodils", choice: { kind: "named", level: -2 } }] }));
    expect(read.problems).toEqual([]);
    expect(read.unread).toEqual([]);
    expect(records.children).toHaveLength(4);
    expect(read.classes.map((c) => c.name)).toEqual(["Daffodils", "Class V", "Class VIII"]);
    expect(read.asked).toMatchObject({ admittedOn: "2026-04-06", classes: [{ key: "daffodils", choice: { kind: "named", level: -2 } }] });
    // Every child the day was used for is said, so it is checked against the school's register.
    expect(read.notes).toContainEqual({ kind: "admittedOnChosen", rows: [6] });
  });

  it("says when there are no headings to read under", () => {
    expect(readStudentSheet([["Hello"]], "csv", studentAsk())).toEqual({ ok: false, problem: "noHeader" });
  });
});

describe("an import file's text", () => {
  it("is JSON Lines: one record a line, each ending in a new line, and nothing for no records", () => {
    expect(listFileText([{ id: "a", full_name: "Asha, Rao" }, { id: "b" }])).toBe('{"id":"a","full_name":"Asha, Rao"}\n{"id":"b"}\n');
    expect(listFileText([])).toBe("");
  });

  it("is the same text for the same list read the same way", () => {
    expect(listFileText(studentRead().records.children!)).toBe(listFileText(studentRead().records.children!));
  });
});

describe("the answers a kept reading was made with", () => {
  it("come back as they were asked, for a staff list and a student list", () => {
    const staffWith = staffAsk({ columns: ["skip", "code", "name", "post", "phone", "leftOn"], kinds: [{ key: "art craft", kind: "teacher" }] });
    expect(keptAsk(kept(staffRead(staffWith).read) as ListProposal)).toEqual({ reader: "staff_list", ask: staffWith });
    const studentWith = studentAsk({ admittedOn: "2026-04-06", under: "VIII-B", classWord: "Grade", classes: [{ key: "daffodils", choice: { kind: "named", level: -2, shortName: "Daff" } }] });
    expect(keptAsk(kept(studentRead(studentWith).read) as ListProposal)).toEqual({ reader: "student_list", ask: studentWith });
  });

  it("leave the columns to Rahat when the member chose none", () => {
    expect(keptAsk(kept(staffRead().read) as ListProposal)).toEqual({ reader: "staff_list", ask: { columns: null, kinds: [] } });
  });

  it("are refused when the case's JSON no longer holds answers a reader takes", () => {
    const body = kept(studentRead().read) as { asked: { session: unknown; classes: unknown } };
    expect(keptAsk({ ...body, asked: { ...body.asked, session: { id: "", startsOn: "2026-04-01" } } } as unknown as ListProposal)).toBeNull();
    expect(keptAsk({ ...body, asked: { ...body.asked, classes: [{ key: "daffodils", choice: { kind: "numbered", level: 99 } }] } } as unknown as ListProposal)).toBeNull();
    const staffBody = kept(staffRead().read) as { asked: object };
    expect(keptAsk({ ...staffBody, asked: { columns: false, kinds: [{ key: "ayah", kind: "owner" }] } } as unknown as ListProposal)).toBeNull();
  });
});

describe("a kept list reading, read back", () => {
  it("knows the two kinds of list", () => {
    expect(isListKind("staff_list")).toBe(true);
    expect(isListKind("student_list")).toBe(true);
    expect(isListKind("salary_sheet")).toBe(false);
    expect(isListKind(null)).toBe(false);
  });

  it("takes each kind as its reader made it, after a trip through the database's JSON", () => {
    expect(keptListProposal("staff_list", kept(staffRead().read))).toMatchObject({ kind: "staff_list", people: 6 });
    expect(keptListProposal("student_list", kept(studentRead().read))).toMatchObject({ kind: "student_list", children: 4 });
  });

  it("refuses a body whose kind is not its row's, or that is missing what a screen or a download walks", () => {
    const staffBody = kept(staffRead().read) as Record<string, unknown>;
    const studentBody = kept(studentRead().read) as Record<string, unknown>;
    expect(keptListProposal("student_list", staffBody)).toBeNull();
    expect(keptListProposal("salary_sheet", staffBody)).toBeNull();
    expect(keptListProposal("staff_list", { kind: "staff_list" })).toBeNull();
    expect(keptListProposal("staff_list", { ...staffBody, files: [{ name: "staff" }] })).toBeNull();
    expect(keptListProposal("staff_list", { ...staffBody, columns: [{ index: 0, heading: "Name", role: "fatherName" }] })).toBeNull();
    expect(keptListProposal("staff_list", { ...staffBody, asked: { columns: "yes", kinds: [] } })).toBeNull();
    expect(keptListProposal("staff_list", { ...staffBody, posts: null })).toBeNull();
    expect(keptListProposal("student_list", { ...studentBody, asked: { columns: false, classes: [] } })).toBeNull();
    expect(keptListProposal("student_list", { ...studentBody, unread: undefined })).toBeNull();
    for (const body of [null, [], "staff_list", 7]) expect(keptListProposal("staff_list", body)).toBeNull();
  });
});
