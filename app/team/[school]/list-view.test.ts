import { describe, expect, it } from "vitest";
import { SESSION_ASK, STAFF_ROWS, STUDENT_ROWS } from "@/lib/adapting/list-fixtures";
import { cleanStaffAsk, cleanStudentAsk, LIST_FILES, readStaffSheet, readStudentSheet, type ListProposal, type StaffListProposal, type StudentListProposal } from "@/lib/adapting/list-proposals";
import { LIST_COPY, rowsInWords } from "./list-copy";
import { listFileHref, listView, NAMED_LEVELS, NUMBERED_CLASSES, placementName } from "./list-view";
import { proposalView, readLines, type ProposalRead } from "./reading-view";

/**
 * A staff list's and a student list's reading as the Rahat team sees it
 * (list-view.ts): the line for the case's list, the sections checked
 * against the file, every row that does not fit with why in plain words,
 * the import files as links that make them again, and what the form for
 * reading the list again starts with.
 */

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const CASE = id(1);
const PROPOSAL = id(10);
const SHA = "a".repeat(64);

function staff(input: Parameters<typeof cleanStaffAsk>[0] = {}): StaffListProposal {
  const ask = cleanStaffAsk(input);
  if (!ask.ok) throw new Error("the answers should be taken");
  const reading = readStaffSheet(STAFF_ROWS, "csv", ask.ask);
  if (!reading.ok) throw new Error("the list should read");
  return { ...reading.read, files: [{ name: "staff", count: reading.records.staff!.length, sha256: SHA }] };
}
function students(input: Parameters<typeof cleanStudentAsk>[0] = {}, rows: string[][] = STUDENT_ROWS): StudentListProposal {
  const ask = cleanStudentAsk({ ...SESSION_ASK, ...input });
  if (!ask.ok) throw new Error("the answers should be taken");
  const reading = readStudentSheet(rows, "excel", ask.ask);
  if (!reading.ok) throw new Error("the list should read");
  return { ...reading.read, files: LIST_FILES.student_list.map((name) => ({ name, count: reading.records[name]!.length, sha256: SHA })) };
}
const lines = (view: ReturnType<typeof listView>, title: string) => view.sections.find((s) => s.title === title)?.lines ?? null;
const rows = (view: ReturnType<typeof listView>, title: string) => view.sections.find((s) => s.title === title)?.table?.rows ?? null;

describe("a staff list's reading", () => {
  const view = listView(staff(), PROPOSAL, CASE);

  it("says in one line how many people the list holds, how many fit and how many rows want a look", () => {
    expect(view.title).toBe("Staff list");
    expect(view.line).toBe("Staff list: 6 people, 3 fit, 3 rows to look at");
  });

  it("says where the headings are and what each column was read as, by Excel's letters", () => {
    expect(lines(view, "How the list was read")).toEqual(["The headings are in row 3 of the CSV file."]);
    expect(rows(view, "How the list was read")).toEqual([
      ["A", "S.No.", "Not used"],
      ["B", "Emp. Code", "Employee code"],
      ["C", "Name of Employee", "Full name"],
      ["D", "Designation", "Post"],
      ["E", "Mobile No.", "Phone"],
      ["F", "Date of Joining", "Day of joining"],
    ]);
  });

  it("counts who fits by kind of account as School set-up names them, and names the admin apart", () => {
    expect(lines(view, "The people")).toEqual([
      "6 rows are people; 3 of them fit.",
      "Principal: 1",
      "Teacher: 2",
      "Mr. Vikram Rao is given as the school's admin. That account is made when the school is created, not from this list.",
    ]);
  });

  it("lists every post title with where Rahat places it, and says so when it cannot", () => {
    expect(rows(view, "Posts")).toEqual([
      ["Principal", "Principal", "Principal", "1"],
      ["P.G.T. (Physics)", "Teacher", "PGT", "1"],
      ["TGT Maths", "Teacher", "TGT", "1"],
      ["Art & Craft", "Not placed", "Art & Craft", "1"],
      ["Accountant", "Accounts", "Accountant", "1"],
      ["School Administrator", "The school's admin", "School Administrator", "1"],
    ]);
  });

  it("names every row that does not fit, with why, by the row's number in the file", () => {
    expect(rows(view, "Rows that do not fit")).toEqual([
      ["7", `Rahat can't place the post "Art & Craft". Say where it belongs below.`],
      ["8", `"98100" is not a phone number Rahat can read.`],
      ["9", "The school's admin: that account is made when the school is created, not from this list."],
    ]);
  });

  it("marks a post the member placed as their answer, and counts the person who now fits", () => {
    const answered = listView(staff({ kinds: [{ key: "art craft", kind: "teacher" }] }), PROPOSAL, CASE);
    expect(rows(answered, "Posts")![3]).toEqual(["Art & Craft", "Teacher (your answer)", "Art & Craft", "1"]);
    expect(answered.line).toBe("Staff list: 6 people, 4 fit, 2 rows to look at");
  });

  it("says the columns are the member's own when they chose them", () => {
    const mine = listView(staff({ columns: ["skip", "code", "name", "post", "phone", "leftOn"] }), PROPOSAL, CASE);
    expect(lines(mine, "How the list was read")).toEqual(["The headings are in row 3 of the CSV file.", LIST_COPY.how.yours]);
    expect(mine.form.columnsYours).toBe(true);
    expect(view.form.columnsYours).toBe(false);
  });

  it("says every row fits when none is left out", () => {
    const clean = { ...staff(), problems: [] };
    expect(lines(listView(clean, PROPOSAL, CASE), "Rows that do not fit")).toEqual([LIST_COPY.problems.none]);
    expect(listView(clean, PROPOSAL, CASE).line).toBe("Staff list: 6 people, 3 fit");
  });

  it("offers the staff file as a link that makes it again, and no link when nobody fits", () => {
    expect(view.downloads).toEqual([{ name: "staff", label: "staff.jsonl, 3 records", aria: "Download staff.jsonl", href: `/api/team/readings/${PROPOSAL}/staff?case=${CASE}` }]);
    expect(listFileHref(CASE, PROPOSAL, "staff")).toBe(view.downloads[0]!.href);
    expect(listView({ ...staff(), files: [{ name: "staff", count: 0, sha256: SHA }] }, PROPOSAL, CASE).downloads).toEqual([]);
  });

  it("fills the form with the columns as read and every post, the ones waiting for an answer first", () => {
    const form = view.form;
    if (form.reader !== "staff_list") throw new Error("expected a staff list's form");
    expect(form.columns.map((c) => [c.letter, c.heading, c.role])).toEqual([
      ["A", "S.No.", "skip"],
      ["B", "Emp. Code", "code"],
      ["C", "Name of Employee", "name"],
      ["D", "Designation", "post"],
      ["E", "Mobile No.", "phone"],
      ["F", "Date of Joining", "joinedOn"],
    ]);
    expect(form.roles.find((r) => r.value === "post")).toEqual({ value: "post", label: "Post" });
    expect(form.posts[0]).toEqual({ key: "art craft", label: `"Art & Craft", 1 person`, placed: "Not placed yet", answer: "" });
    expect(form.posts[1]).toEqual({ key: "principal", label: `"Principal", 1 person`, placed: "As Rahat placed it: Principal", answer: "" });
    expect(form.placements.map((k) => k.value)).toEqual(["principal", "teacher", "counselor", "office", "accounts", "medical", "library_lab", "transport", "support", "admin"]);
    expect(form.placements.at(-1)!.label).toBe("The school's admin");
  });

  it("keeps the member's earlier answer in the form, so reading again does not lose it", () => {
    const form = listView(staff({ kinds: [{ key: "art craft", kind: "teacher" }] }), PROPOSAL, CASE).form;
    if (form.reader !== "staff_list") throw new Error("expected a staff list's form");
    expect(form.posts.find((p) => p.key === "art craft")).toEqual({ key: "art craft", label: `"Art & Craft", 1 person`, placed: "Not placed yet", answer: "teacher" });
  });

  it("names a kind of account as School set-up does", () => {
    expect(placementName("counselor")).toBe("Counsellor");
    expect(placementName("admin")).toBe("The school's admin");
    expect(placementName("something else")).toBe("something else");
  });
});

describe("a student list's reading", () => {
  const view = listView(students(), PROPOSAL, CASE);

  it("says in one line how many children the list holds, how many fit in how many Sections, and how many rows want a look", () => {
    expect(view.title).toBe("Student list");
    expect(view.line).toBe("Student list: 4 children, 2 fit in 2 Sections, 2 rows to look at");
  });

  it("says the session the places are in, that no admission day was named, and how many parents were read", () => {
    expect(lines(view, "The children")).toEqual([
      "4 rows are children; 2 of them fit.",
      "Their places are in the session 2026-27, which begins on 1 April 2026.",
      "You named no admission day for children whose row gives none, so those rows do not fit.",
      "1 parent or guardian record, with 2 links to children.",
    ]);
  });

  it("lists each Class as Rahat read it, with how the list writes it and the children who fit in each Section", () => {
    expect(rows(view, "Classes and Sections")).toEqual([
      ["Class V", "V", "Its numeral", "A: 1"],
      ["Class VIII", "VIII, 8th", "Its numeral", "B: 1"],
    ]);
  });

  it("names the words it cannot read as a Class, and every row that does not fit with what to do about it", () => {
    expect(lines(view, "Words Rahat can't read as a Class")).toEqual([`"Daffodils", in row 7. Say which Class it is below.`]);
    expect(rows(view, "Rows that do not fit")).toEqual([
      ["6", "No admission day. Name one day for such rows below, or say which column holds it."],
      ["7", `Rahat can't read "Daffodils" under "Class" as a Class. Say which Class it is below.`],
    ]);
  });

  it("says what it noticed about a family, without deciding it", () => {
    expect(lines(view, "What Rahat noticed")).toEqual([
      "Admitted before this session, and the list does not say into which Class: the Class they are in now is written, for the school to correct. 2 children, in rows 4 and 5.",
      "One parent record, Mr. Rajesh Sharma, for the children in rows 4 and 5: the same name, and the same phone or email.",
    ]);
  });

  it("shows the member's answers in the reading: the admission day, the Class named and every child now fitting", () => {
    const answered = listView(students({ admittedOn: "2026-04-06", under: "VIII-B", classWord: "Grade", classes: [{ key: "daffodils", choice: { kind: "named", level: -2 } }] }), PROPOSAL, CASE);
    expect(answered.line).toBe("Student list: 4 children, 4 fit in 3 Sections");
    expect(lines(answered, "The children")).toContain("Children whose row gives no admission day are given 6 April 2026, the day you named.");
    expect(lines(answered, "The children")).toContain("The whole sheet is read as VIII-B.");
    expect(rows(answered, "Classes and Sections")![0]).toEqual(["Daffodils", "Daffodils", "Your answer", "Rose: 1"]);
    expect(lines(answered, "Words Rahat can't read as a Class")).toBeNull();
    expect(lines(answered, "Rows that do not fit")).toEqual([LIST_COPY.problems.none]);
    expect(lines(answered, "What Rahat noticed")![0]).toBe("The admission day you named, not the list's, is written for the child in row 6.");
  });

  it("offers the six import files as links, each with how many records it holds, and leaves out one that holds none", () => {
    expect(view.downloads.map((d) => d.label)).toEqual([
      "classes.jsonl, 2 records",
      "sections.jsonl, 2 records",
      "children.jsonl, 2 records",
      "places.jsonl, 2 records",
      "guardians.jsonl, 1 record",
      "guardian_links.jsonl, 2 records",
    ]);
    expect(view.downloads[5]!.href).toBe(`/api/team/readings/${PROPOSAL}/guardian_links?case=${CASE}`);
    const noParents = { ...students(), files: students().files.map((f) => (f.name.startsWith("guardian") ? { ...f, count: 0 } : f)) };
    expect(listView(noParents, PROPOSAL, CASE).downloads.map((d) => d.name)).toEqual(["classes", "sections", "children", "places"]);
  });

  it("fills the form with the session it was read for and the words waiting for an answer", () => {
    const form = view.form;
    if (form.reader !== "student_list") throw new Error("expected a student list's form");
    expect(form).toMatchObject({ sessionName: "2026-27", sessionStartsOn: "2026-04-01", admittedOn: "", under: "", classWord: "", classWords: ["Class", "Grade", "Standard"], columnsYours: false });
    expect(form.classes).toEqual([{ key: "daffodils", label: `"Daffodils", 1 row`, choice: null }]);
    expect(form.columns.map((c) => c.role)).toEqual(["skip", "admissionNo", "name", "class", "section", "admittedOn", "fatherName", "fatherPhone"]);
    expect(form.roles.find((r) => r.value === "fatherPhone")).toEqual({ value: "fatherPhone", label: "Father's phone" });
  });

  it("keeps every earlier answer in the form, a Class's shown as the list writes it", () => {
    const form = listView(students({ admittedOn: "2026-04-06", under: "VIII-B", classWord: "Grade", classes: [{ key: "daffodils", choice: { kind: "named", level: -2, shortName: "Daff" } }] }), PROPOSAL, CASE).form;
    if (form.reader !== "student_list") throw new Error("expected a student list's form");
    expect(form).toMatchObject({ admittedOn: "2026-04-06", under: "VIII-B", classWord: "Grade" });
    expect(form.classes).toEqual([{ key: "daffodils", label: `"Daffodils", answered before`, choice: { kind: "named", level: -2, shortName: "Daff" } }]);
  });
});

describe("the choices the form offers for a Class", () => {
  it("are Class I to XII, and for a Class of its own no level, the years before Class I, or beside one of the twelve", () => {
    expect(NUMBERED_CLASSES).toHaveLength(12);
    expect(NUMBERED_CLASSES[0]).toEqual({ value: "1", label: "Class I" });
    expect(NUMBERED_CLASSES[11]).toEqual({ value: "12", label: "Class XII" });
    expect(NAMED_LEVELS.map((l) => l.value)).toEqual(["", "-3", "-2", "-1", "0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12"]);
    expect(NAMED_LEVELS[0]!.label).toBe("Not in the order of Classes");
    expect(NAMED_LEVELS[4]!.label).toBe("The year before Class I (as UKG)");
    expect(NAMED_LEVELS[5]!.label).toBe("Beside Class I");
  });
});

describe("a list's reading on the source's page and the case's list", () => {
  const row = (body: ListProposal): ProposalRead => ({ id: PROPOSAL, source_id: id(2), kind: body.kind, body: JSON.parse(JSON.stringify(body)), checked_at: null, added_at: "2026-11-24T05:00:00+00:00", removed_at: null });

  it("is drawn from the case's own JSON with its downloads and its form, and no salary columns", () => {
    const view = proposalView(row(students()), [], CASE);
    expect(view).toMatchObject({ kind: "student_list", title: "Student list", cannotShow: false, salaryColumns: null, line: "Student list: 4 children, 2 fit in 2 Sections, 2 rows to look at" });
    expect(view.downloads).toHaveLength(6);
    expect(view.listForm?.reader).toBe("student_list");
    expect(proposalView(row(staff()), [], CASE)).toMatchObject({ title: "Staff list", listForm: { reader: "staff_list" } });
  });

  it("gives the case's list its line under the document it was read from", () => {
    const source = { id: id(2), kind: "document", removed_at: null };
    expect(readLines([source] as never, [row(staff())], [], CASE).get(id(2))).toEqual([expect.objectContaining({ line: "Staff list: 6 people, 3 fit, 3 rows to look at" })]);
  });
});

describe("the words", () => {
  it("say rows as a person would", () => {
    expect(rowsInWords([4])).toBe("row 4");
    expect(rowsInWords([4, 9])).toBe("rows 4 and 9");
    expect(rowsInWords([4, 9, 12])).toBe("rows 4, 9 and 12");
    expect(rowsInWords(Array.from({ length: 25 }, (_, i) => i + 2))).toBe("rows 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21 and 5 more");
  });

  it("never say cover, agent, assistant or AI", () => {
    // The words and the source of every function that makes words, as the reading's own copy is checked.
    const all = JSON.stringify(LIST_COPY, (_k, v) => (typeof v === "function" ? String(v) : v));
    expect(all).not.toMatch(/\b(cover|agent|assistant|AI)\b/);
  });
});
