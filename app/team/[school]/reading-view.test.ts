import { describe, expect, it, vi } from "vitest";

// The lists are read by the real readers, through propose.ts, which also
// holds the model's readers: Anthropic's client is mocked so nothing paid can run.
vi.mock("@anthropic-ai/sdk", () => {
  class Anthropic {
    messages = { parse: vi.fn(), create: vi.fn() };
  }
  return { default: Anthropic, AnthropicError: Error };
});

import { readList, type CaseFile } from "@/lib/adapting/propose";
import { calendarProposal, readTimetableNames, salaryLayoutProposal } from "@/lib/adapting/proposals";
import { READ_COPY } from "./reading-copy";
import {
  classChoiceWords,
  columnLetter,
  listAnswersView,
  proposalView,
  readLines,
  readerChoices,
  readingsOf,
  recordsHref,
  rowsInWords,
  ROWS_SHOWN,
  staffNoteWords,
  staffProblemWords,
  studentNoteWords,
  studentProblemWords,
  type ProposalRead,
} from "./reading-view";

/**
 * What Rahat read in a file of a school's case, as the Rahat team sees it
 * (reading-view.ts): each kept proposal as a line for the case's list and
 * as sections to check against the file, the readings in use apart from the
 * earlier ones, and the readers a file is offered.
 */

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const CASE = id(1);
const SOURCE = id(2);
const SESSION = { name: "2026-27", startsOn: "2026-04-01", endsOn: "2027-03-31" };

const row = (over: Partial<ProposalRead> & Pick<ProposalRead, "kind" | "body">): ProposalRead => ({
  id: id(10),
  source_id: SOURCE,
  checked_at: null,
  added_at: "2026-11-24T05:00:00+00:00",
  removed_at: null,
  ...over,
});

const planner = calendarProposal(
  {
    saturdays: "second_fourth_off",
    days: [
      { kind: "closed", name: "Diwali break", starts_on: "2026-11-07", ends_on: "2026-11-11", whole_school: true, classes: [], unsure: false, note: null },
      { kind: "event", name: "Sports Day", starts_on: "2026-12-12", ends_on: "2026-12-12", whole_school: true, classes: [], unsure: true, note: "The date is smudged." },
      { kind: "exam", name: "Unit Test 1", starts_on: "2026-07-14", ends_on: "2026-07-18", whole_school: false, classes: ["VI"], unsure: false, note: null },
      { kind: "closed", name: "Summer vacation", starts_on: "2027-05-01", ends_on: "2027-05-31", whole_school: true, classes: [], unsure: false, note: null },
    ],
  },
  SESSION,
  [],
);

const week = readTimetableNames([
  ["Day", "Period", "Section", "Subject", "Teacher", "Room"],
  ["Monday", "1", "4-A", "Maths", "Sara Khan (sara@school.test)", "12"],
  ["Monday", "2", "4-A", "English", "Asha Rao", ""],
  ["Funday", "1", "4-A", "Art", "Asha Rao", ""],
  ["Monday", "1", "4-B", "", "Asha Rao", ""],
  ["Monday", "1", "4-A", "Maths", "Sara Khan (sara@school.test)", "12"],
  ["Monday", "2", "4-B", "Hindi", "Asha Rao", ""],
]);
const pay = salaryLayoutProposal([["Salary register"], ["S.No.", "Employee Name", "Basic Pay", "HRA", "Bonus thing", "PF", "Net Pay"]], "csv");
if (!week.ok || !pay.ok) throw new Error("the fixtures should read");

describe("a year planner's reading", () => {
  const view = proposalView(row({ kind: "calendar", body: planner }), [], CASE);

  it("says in one line how many days were read and how many want a look", () => {
    expect(view.title).toBe("Year planner, 2026-27");
    expect(view.line).toBe("Year planner for 2026-27: 3 days, 2 to look at");
    expect(view.cannotShow).toBe(false);
  });

  it("gives the session, the Saturdays, each day in words and why one wants a look", () => {
    const [session, days] = view.sections;
    expect(session!.lines).toEqual(["2026-27: 1 April 2026 to 31 March 2027.", "The planner says: second and fourth Saturdays off."]);
    expect(days!.lines).toEqual(["3 days read, 2 to look at.", "1 line was left out: outside the session, with no real date or no name, or repeated."]);
    expect(days!.table!.columns).toEqual(["When", "What", "Kind", "For", "To look at"]);
    expect(days!.table!.rows).toEqual([
      ["14 July to 18 July 2026", "Unit Test 1", "Exam week", "Some Classes", "It names a Class Rahat couldn't place."],
      ["7 November to 11 November 2026", "Diwali break", "Holiday or break", "Whole school", ""],
      ["12 December 2026", "Sports Day", "Event", "Whole school", "Rahat wasn't sure: The date is smudged."],
    ]);
  });

  it("says so when the planner is unclear about Saturdays and names no day", () => {
    const empty = proposalView(row({ kind: "calendar", body: calendarProposal({ saturdays: "unclear", days: [] }, SESSION, []) }), [], CASE);
    expect(empty.line).toBe("Year planner for 2026-27: 0 days");
    expect(empty.sections[0]!.lines[1]).toBe("The planner doesn't say clearly which Saturdays the school opens.");
    expect(empty.sections[1]!.table).toBeNull();
  });
});

describe("a timetable sheet's reading", () => {
  const view = proposalView(row({ kind: "timetable", body: week.proposal }), [], CASE);

  it("says in one line what the week holds and how many rows were left out", () => {
    expect(view.line).toBe("Timetable: 3 lessons for 2 Sections, 2 teachers, 3 rows left out");
  });

  it("lists what the week needs, the teachers, who teaches what, the rows left out with why, and the week", () => {
    const titles = view.sections.map((s) => s.title);
    expect(titles).toEqual(["What the week needs", "Teachers", "Who teaches what", "Rows left out", "Rows to look at", "The week as written"]);
    expect(view.sections[4]!.lines).toEqual(["Row 7: the same teacher as row 3, in the same period of the same day, with another subject."]);
    expect(view.sections[0]!.lines).toEqual(["Periods: 1, 2.", "Sections: 4-A, 4-B.", "Subjects: Maths, English, Hindi.", "Rooms: 12."]);
    expect(view.sections[1]!.table!.rows).toEqual([
      ["Sara Khan", "sara@school.test", "1", ""],
      ["Asha Rao", "", "2", ""],
    ]);
    expect(view.sections[3]!.table!.rows).toEqual([
      ["4", '"Funday" is not a weekday Rahat knows.'],
      ["5", "No subject is written."],
      ["6", "The same lesson as row 2."],
    ]);
    expect(view.sections[5]!.table!.rows[0]).toEqual(["2", "Monday", "1", "4-A", "Maths", "Sara Khan (sara@school.test)", "12"]);
  });

  it("draws only the first rows of a long week and says so", () => {
    const long = { ...week.proposal, lessons: Array.from({ length: ROWS_SHOWN + 5 }, (_, i) => ({ ...week.proposal.lessons[0]!, row: i + 2 })) };
    const table = proposalView(row({ kind: "timetable", body: long }), [], CASE).sections.at(-1)!.table!;
    expect(table.rows).toHaveLength(ROWS_SHOWN);
    expect(table.cut).toBe(`The first ${ROWS_SHOWN} of ${ROWS_SHOWN + 5} are shown.`);
  });
});

describe("a salary sheet's reading", () => {
  const view = proposalView(row({ kind: "salary_sheet", body: pay.proposal }), [], CASE);

  it("gives the columns by Excel's letters with what each holds, the pay lines, and the columns left out", () => {
    expect(view.line).toBe("Salary sheet: 5 columns read, 3 pay lines, 2 left out");
    expect(view.sections[0]!.lines[0]).toBe("The headings are on row 2. Only headings are read: no person's name or pay is copied.");
    expect(view.sections[0]!.table!.rows).toEqual([
      ["B", "Employee Name", "Name"],
      ["C", "Basic Pay", "An earning"],
      ["D", "HRA", "An earning"],
      ["F", "PF", "A deduction"],
      ["G", "Net Pay", "Net pay"],
    ]);
    expect(view.sections[1]!.lines).toEqual(["Earnings: Basic Pay, HRA.", "Deductions: PF."]);
    expect(view.sections[2]!.lines).toEqual(["2 columns have a heading Rahat does not know, so they are left out, words and all: A, E. Look at them in the file."]);
  });

  it("hands the form the columns as read, to be read again the member's way", () => {
    expect(view.salaryColumns).toEqual([
      { letter: "B", heading: "Employee Name", role: "name" },
      { letter: "C", heading: "Basic Pay", role: "earning" },
      { letter: "D", heading: "HRA", role: "earning" },
      { letter: "F", heading: "PF", role: "deduction" },
      { letter: "G", heading: "Net Pay", role: "net" },
    ]);
    // Two columns with one heading are told apart by their letters.
    const twice = salaryLayoutProposal([["Employee Name", "Allowance", "Net Pay", "Allowance"]], "excel");
    if (!twice.ok) throw new Error("should read");
    const columns = proposalView(row({ kind: "salary_sheet", body: twice.proposal }), [], CASE).salaryColumns!;
    expect(columns.filter((c) => c.heading === "Allowance").map((c) => READ_COPY.salary.holds(c.letter, c.heading))).toEqual(['Column B, "Allowance", holds', 'Column D, "Allowance", holds']);
    expect(proposalView(row({ kind: "calendar", body: planner }), [], CASE).salaryColumns).toBeNull();
  });

  it("puts what is wrong with the columns in the salary flow's own words", () => {
    const two = salaryLayoutProposal([["Employee Name", "Net Pay", "Net Salary"]], "excel");
    if (!two.ok) throw new Error("should read");
    const lines = proposalView(row({ kind: "salary_sheet", body: two.proposal }), [], CASE).sections[0]!.lines;
    expect(lines).toContain("Two columns are both read as Net pay. Choose Not used for one of them.");
  });

  it("names a column as Excel does", () => {
    expect([0, 1, 25, 26, 27, 59].map(columnLetter)).toEqual(["A", "B", "Z", "AA", "AB", "BH"]);
  });
});

const csv = (text: string): CaseFile => ({ name: "list.csv", type: "text/csv", bytes: Buffer.from(text, "utf8") });

const staffRead = await readList({
  reader: "staff_list",
  file: csv(
    [
      "Sunrise Public School,,,,",
      "S.No,Name of Employee,Designation,Mobile No,Date of Joining",
      "1,Asha Rao,PGT (Physics),9810000001,01/04/2015",
      "2,Vikram Singh,Bus Wala,9810000002,01/07/2019",
      "3,,TGT,9810000003,",
      "4,Meena Gupta,Principal,9810000004,15/06/2010",
      "5,Ravi Kumar,Admin,9810000005,",
      "6,Asha Rao,TGT,9810000006,",
    ].join("\n"),
  ),
  answers: { headingsRow: null, columns: null, kinds: [] },
});
const studentRead = await readList({
  reader: "student_list",
  session: SESSION,
  file: csv(
    [
      "Adm No,Student Name,Class,Section,Father Name,Father Mobile,Date of Admission",
      "101,Aarav Sharma,VIII,B,Rajesh Sharma,9810000101,2019-04-01",
      "102,Diya Verma,VIII,B,Sunil Verma,9810000102,",
      "103,Rose Thomas,Prep-II,A,Mathew Thomas,9810000103,2025-04-01",
      "104,Kabir Jain,Butterflies,,Anil Jain,9810000104,2025-04-01",
    ].join("\n"),
  ),
  answers: { headingsRow: null, columns: null, admittedOn: null, classes: [], under: null, classWord: null },
});
if (!staffRead.ok || !studentRead.ok || staffRead.proposal.kind !== "staff_list" || studentRead.proposal.kind !== "student_list") throw new Error("the lists should read");
const staffList = staffRead.proposal;
const studentList = studentRead.proposal;

describe("a staff list's reading", () => {
  const view = proposalView(row({ kind: "staff_list", body: staffList }), [], CASE);
  const titled = (title: string) => view.sections.find((x) => x.title === title);

  it("says in one line how many people are ready and how many rows to fix, the admin's row not among them", () => {
    expect(view.title).toBe("Staff list");
    expect(view.line).toBe("Staff list: 3 people ready to load, 2 rows to fix");
    expect(view.cannotShow).toBe(false);
  });

  it("gives the columns by Excel's letters, each post's kind of account, the rows that don't fit and the records", () => {
    expect(view.sections.map((x) => x.title)).toEqual(["How Rahat read the columns", "Posts", "Rows that don't fit", "To look at", "Ready to load"]);
    expect(titled("How Rahat read the columns")!.lines).toEqual(["The headings are on row 2."]);
    expect(titled("How Rahat read the columns")!.table!.rows).toEqual([
      ["A", "S.No", "Left out"],
      ["B", "Name of Employee", "Name"],
      ["C", "Designation", "Post"],
      ["D", "Mobile No", "Phone"],
      ["E", "Date of Joining", "Day they joined"],
    ]);
    expect(titled("Posts")!.table!.rows).toContainEqual(["Bus Wala", "Bus Wala", "", "1", "Rahat can't place it. Choose one below."]);
    expect(titled("Posts")!.table!.rows).toContainEqual(["PGT (Physics)", "PGT", "Teacher", "1", ""]);
    expect(titled("Rows that don't fit")!.table!.rows).toEqual([
      ["4", 'Rahat can\'t place the post "Bus Wala": choose its kind below.'],
      ["5", "No name."],
    ]);
    expect(titled("Ready to load")!.table!.rows[0]).toEqual(["Asha Rao", "Teacher", "PGT", "1 April 2015", "", "", "9810000001"]);
  });

  it("says once, under To look at, that the admin's row is not a staff record, beside the people on two rows", () => {
    expect(titled("To look at")!.lines).toEqual([
      "The list gives Ravi Kumar as the admin, on row 7: school:create makes the admin's account, so that row is not a staff record.",
      "Asha Rao is on rows 3 and 8: two people, never joined. Check they are not one person entered twice.",
    ]);
  });

  it("hands the form the columns and the posts, and says which a member placed", () => {
    expect(view.listAnswers).toMatchObject({ reader: "staff_list", headingsRow: null, readRow: 2 });
    const answers = view.listAnswers!;
    if (answers.reader !== "staff_list") throw new Error("a staff list");
    expect(answers.columns.map((c) => `${c.letter}:${c.role}`)).toEqual(["A:skip", "B:name", "C:post", "D:phone", "E:joinedOn"]);
    expect(answers.posts.find((x) => x.post === "Bus Wala")).toEqual({ key: "bus wala", post: "Bus Wala", rows: 1, chosen: null, reads: "" });
    expect(answers.posts.find((x) => x.post === "TGT")).toEqual({ key: "tgt", post: "TGT", rows: 2, chosen: null, reads: "Teacher" });
  });

  it("offers the records to download, from the reading's own link", () => {
    expect(view.download).toEqual({ href: `/api/team/readings/${id(10)}?case=${CASE}`, lead: READ_COPY.download.lead });
    expect(recordsHref(CASE, id(10))).toBe(`/api/team/readings/${id(10)}?case=${CASE}`);
  });
});

describe("a student list's reading", () => {
  const view = proposalView(row({ kind: "student_list", body: studentList }), [], CASE);
  const titled = (title: string) => view.sections.find((x) => x.title === title);

  it("says in one line the session, the children ready, the rows to fix and the Classes' words to answer", () => {
    expect(view.title).toBe("Student list, 2026-27");
    expect(view.line).toBe("Student list for 2026-27: 1 child ready to load, 3 rows to fix, 2 Classes' words to answer");
  });

  it("gives the session, the columns, the Classes, the words it could not read and why rows wait", () => {
    expect(titled("The session and your answers")!.lines).toEqual([
      "The children's places are in 2026-27, from 1 April 2026.",
      "No admission day is named for children whose row gives none, so those rows wait.",
    ]);
    expect(titled("Classes and Sections")!.table!.rows).toEqual([["Class VIII", "VIII", "B", "2", "Its numeral"]]);
    expect(titled("Words Rahat could not read as a Class")!.table!.rows).toEqual([
      ["Prep-II", "row 4"],
      ["Butterflies", "row 5"],
    ]);
    expect(titled("Rows that don't fit")!.table!.rows[0]).toEqual(["3", "No admission day: name one below for children whose row gives none."]);
  });

  it("counts what is ready without keeping a child's record in the case", () => {
    expect(titled("Ready to load")!.lines).toEqual([
      "1 child ready to load, of 4 children's rows read: 1 Class, 1 Section, 1 place in a Section, 1 parent's record and 1 link between a child and a parent.",
      "The records are not kept a second time in the case: they are made again from the file when you download them.",
    ]);
    expect(titled("Ready to load")!.table).toBeNull();
    expect(JSON.stringify(view)).not.toContain("Aarav");
  });

  it("hands the form the session, the columns and each Class's words still to answer", () => {
    const answers = view.listAnswers!;
    if (answers.reader !== "student_list") throw new Error("a student list");
    expect(answers.session).toEqual(SESSION);
    expect(answers.classes).toEqual([
      { key: "prep ii", words: "Prep-II", rows: 1, choice: null },
      { key: "butterflies", words: "Butterflies", rows: 1, choice: null },
    ]);
    expect(view.download).toEqual({ href: `/api/team/readings/${id(10)}?case=${CASE}`, lead: READ_COPY.download.studentLead });
  });

  it("takes the member's answers back, and the words answered stay on the form with their answer", async () => {
    const again = await readList({
      reader: "student_list",
      session: SESSION,
      file: csv(
        [
          "Adm No,Student Name,Class,Section,Father Name,Father Mobile,Date of Admission",
          "101,Aarav Sharma,VIII,B,Rajesh Sharma,9810000101,2019-04-01",
          "103,Rose Thomas,Prep-II,A,Mathew Thomas,9810000103,2025-04-01",
        ].join("\n"),
      ),
      answers: { headingsRow: 1, columns: null, admittedOn: "2026-04-01", classes: [{ key: "prep ii", words: "Prep-II", choice: { kind: "named", level: -1, shortName: "Prep II" } }], under: null, classWord: null },
    });
    if (!again.ok) throw new Error("should read");
    const answered = listAnswersView(again.proposal)!;
    if (answered.reader !== "student_list") throw new Error("a student list");
    expect(answered.headingsRow).toBe(1);
    expect(answered.admittedOn).toBe("2026-04-01");
    expect(answered.classes).toEqual([{ key: "prep ii", words: "Prep-II", rows: 0, choice: { kind: "named", level: -1, shortName: "Prep II" } }]);
    const shown = proposalView(row({ kind: "student_list", body: again.proposal }), [], CASE);
    expect(shown.sections[0]!.lines).toContain("1 answer for words Rahat could not read as a Class.");
    expect(shown.sections[1]!.lines[0]).toBe("The headings are on row 1, as you said.");
  });
});

describe("a student list whose Class cells hold nothing of a Class", () => {
  it("asks for no answer it could not take, and lists those rows as naming no Class", async () => {
    const read = await readList({
      reader: "student_list",
      session: SESSION,
      file: csv(["Adm No,Student Name,Class,Section,Date of Admission", "1,Aarav Sharma,Std.,A,2020-04-01", "2,Diya Verma,?,A,2020-04-01", "3,Rose Thomas,Prep-II,A,2020-04-01", "4,Kabir Jain,VIII,A,2020-04-01"].join("\n")),
      answers: { headingsRow: null, columns: null, admittedOn: null, classes: [], under: null, classWord: null },
    });
    if (!read.ok || read.proposal.kind !== "student_list") throw new Error("should read");
    expect(read.proposal.unread.map((u) => u.key)).toEqual(["prep ii"]);
    const view = proposalView(row({ kind: "student_list", body: read.proposal }), [], CASE);
    const words = view.sections.find((x) => x.title === "Words Rahat could not read as a Class")!;
    expect(words.lines).toEqual(["Say below what each is, and read the list again."]);
    expect(words.table!.rows).toEqual([["Prep-II", "row 4"]]);
    expect(view.sections.find((x) => x.title === "Rows that don't fit")!.table!.rows.slice(0, 2)).toEqual([
      ["2", "No Class: the row names none, and no heading above it does."],
      ["3", "No Class: the row names none, and no heading above it does."],
    ]);
    expect(view.line).toBe("Student list for 2026-27: 1 child ready to load, 3 rows to fix, 1 Class's words to answer");
    const answers = view.listAnswers!;
    if (answers.reader !== "student_list") throw new Error("a student list");
    expect(answers.classes.map((c) => c.key)).toEqual(["prep ii"]);
  });

  it("still asks nothing for empty-keyed words in a reading made before the reader named such rows as having no Class", async () => {
    const read = await readList({
      reader: "student_list",
      session: SESSION,
      file: csv(["Adm No,Student Name,Class,Section,Date of Admission", "3,Rose Thomas,Prep-II,A,2020-04-01", "4,Kabir Jain,VIII,A,2020-04-01"].join("\n")),
      answers: { headingsRow: null, columns: null, admittedOn: null, classes: [], under: null, classWord: null },
    });
    if (!read.ok || read.proposal.kind !== "student_list") throw new Error("should read");
    const older = {
      ...read.proposal,
      unread: [...read.proposal.unread, { words: "Std.", key: "", rows: [5] }],
      problems: [...read.proposal.problems, { row: 5, kind: "class" as const, heading: "Class", words: "Std." }],
    };
    const view = proposalView(row({ kind: "student_list", body: older }), [], CASE);
    const words = view.sections.find((x) => x.title === "Words Rahat could not read as a Class")!;
    expect(words.lines).toEqual([
      "Say below what each is, and read the list again.",
      "Rahat can take no answer for words with nothing of a Class in them, on row 5: correct them in the list and upload it again.",
    ]);
    expect(words.table!.rows).toEqual([["Prep-II", "row 2"]]);
    expect(view.sections.find((x) => x.title === "Rows that don't fit")!.table!.rows).toContainEqual(["5", '"Std." under "Class" names no Class: correct it in the list and upload it again.']);
    const answers = view.listAnswers!;
    if (answers.reader !== "student_list") throw new Error("a student list");
    expect(answers.classes.map((c) => c.key)).toEqual(["prep ii"]);
  });
});

describe("a student list whose layout a model read", () => {
  const PREP_LIST = ["Adm No,Student Name,Class,Section,Date of Admission", "1,Rose Thomas,Prep-II,A,2020-04-01", "2,Kabir Jain,VIII,A,2020-04-01"].join("\n");
  const prep = { key: "prep ii", words: "Prep-II", choice: { kind: "named" as const, level: -1 } };

  it("says which answers are Rahat's from the layout, what it was unsure of and what its checks left out", async () => {
    const read = await readList({
      reader: "student_list",
      session: SESSION,
      file: csv(PREP_LIST),
      answers: { headingsRow: 1, columns: null, admittedOn: null, classes: [prep], under: null, classWord: null },
    });
    if (!read.ok || read.proposal.kind !== "student_list") throw new Error("should read");
    const body = {
      ...read.proposal,
      layout: {
        read: true as const,
        proposed: [{ what: "headingsRow" as const, row: 1 }, { what: "columns" as const, letters: ["A"] }, { what: "class" as const, key: "prep ii", words: "Prep-II" }],
        unsure: [{ about: "Prep-II", why: "It could also be the school's UKG." }],
        dropped: [{ what: "under" as const, words: "IX-A", why: "notInSheet" as const }],
      },
    };
    const view = proposalView(row({ kind: "student_list", body }), [], CASE);
    expect(view.sections[0]).toEqual({
      title: READ_COPY.layout.title,
      lines: [
        READ_COPY.layout.proposed,
        "The headings are on row 1.",
        "What column A holds.",
        `"Prep-II" is a Class of the school's own, at the level of ${READ_COPY.lists.levels["-1"]}.`,
        "Unsure: Prep-II. It could also be the school's UKG.",
        "Left out by Rahat's checks: the whole sheet for IX-A, as the sheet does not show it there.",
      ],
      table: null,
      words: null,
    });
    const answers = view.sections.find((x) => x.title === "The session and your answers")!;
    expect(answers.lines.some((l) => l.includes("for words Rahat could not read as a Class"))).toBe(false);
    expect(view.sections.find((x) => x.title === "How Rahat read the columns")!.lines[0]).toBe(`The headings are on row 1${READ_COPY.layout.asProposed}.`);
    const classes = view.sections.find((x) => x.title === "Classes and Sections")!;
    expect(classes.table!.rows.find((r) => r[0] === "Prep-II")?.[4]).toBe(READ_COPY.layout.readFrom);
    expect(classes.table!.rows.find((r) => r[1] === "VIII")?.[4]).toBe("Its numeral");
  });

  it("says when the layout could not be read, and when it added nothing", async () => {
    const read = await readList({ reader: "student_list", session: SESSION, file: csv(PREP_LIST), answers: { headingsRow: null, columns: null, admittedOn: null, classes: [], under: null, classWord: null } });
    if (!read.ok || read.proposal.kind !== "student_list") throw new Error("should read");
    const failed = proposalView(row({ kind: "student_list", body: { ...read.proposal, layout: { read: false, reason: "no_key" } } }), [], CASE);
    expect(failed.sections[0]).toEqual({ title: READ_COPY.layout.title, lines: [READ_COPY.layout.failed.no_key], table: null, words: null });
    const odd = proposalView(row({ kind: "student_list", body: { ...read.proposal, layout: { read: false, reason: "odd" } } as never }), [], CASE);
    expect(odd.sections[0]!.lines).toEqual([READ_COPY.layout.failed.failed]);
    const nothing = proposalView(row({ kind: "student_list", body: { ...read.proposal, layout: { read: true, proposed: [], unsure: [], dropped: [{ what: "class", words: "Prep-II", why: "readNoBetter" }] } } }), [], CASE);
    expect(nothing.sections[0]!.lines).toEqual([READ_COPY.layout.nothing, `Left out by Rahat's checks: which Class "Prep-II" is, as read with it, the list placed no more children.`]);
    // A reading no model was asked for has no such section.
    expect(proposalView(row({ kind: "student_list", body: read.proposal }), [], CASE).sections[0]!.title).toBe("The session and your answers");
  });
});

describe("a list's reading with nothing ready", () => {
  it("offers no download", async () => {
    const none = await readList({ reader: "staff_list", file: csv("Name,Designation\n,TGT\n"), answers: { headingsRow: null, columns: null, kinds: [] } });
    if (!none.ok) throw new Error("should read");
    expect(proposalView(row({ kind: "staff_list", body: none.proposal }), [], CASE).download).toBeNull();
    expect(proposalView(row({ kind: "calendar", body: planner }), [], CASE).download).toBeNull();
    expect(proposalView(row({ kind: "calendar", body: planner }), [], CASE).listAnswers).toBeNull();
  });
});

describe("a list's words", () => {
  it("names rows as a person would", () => {
    expect(rowsInWords([4])).toBe("row 4");
    expect(rowsInWords([4, 7])).toBe("rows 4 and 7");
    expect(rowsInWords([4, 7, 9])).toBe("rows 4, 7 and 9");
    expect(rowsInWords(Array.from({ length: 32 }, (_, i) => i + 2))).toMatch(/^rows 2, 3, .*, 31 and 2 more$/);
  });

  it("says a Class's answer in words", () => {
    expect(classChoiceWords({ kind: "numbered", level: 8 })).toBe("Class VIII");
    expect(classChoiceWords({ kind: "named", level: -1, shortName: "Prep II" })).toBe(`A Class of the school's own, at the level of ${READ_COPY.lists.levels["-1"]}, short name Prep II`);
    expect(classChoiceWords({ kind: "withSection", classWords: "VIII", section: "B" })).toBe("Class VIII, Section B");
    expect(classChoiceWords({ kind: "none" })).toBe("Not a Class");
  });

  it("never says an empty sentence for a problem or a note", () => {
    const words = [
      staffProblemWords({ row: 2, kind: "post", words: "" }),
      staffProblemWords({ row: 2, kind: "post", words: "Coordinator", couldBe: ["teacher", "office"] }),
      staffNoteWords({ kind: "guessed", row: 4, placedBy: "department" }),
      staffNoteWords({ kind: "partOfSchool", row: 5, words: "Primary Wing", from: "post" }),
      staffNoteWords({ kind: "placeholderPhone", rows: [6, 7] }),
      studentProblemWords({ row: 2, kind: "longParentName", who: "mother", words: "x" }),
      studentNoteWords({ kind: "contactOfWhom", what: "phone", rows: [3] }),
    ];
    expect(words).toEqual([
      "No post is written, and nothing else in the row says what kind of staff this is.",
      'Rahat reads the post "Coordinator" two ways (Teacher or Office): choose its kind below.',
      "Row 4's post was placed by its department: check it.",
      'Row 5\'s post names one part of the school, "Primary Wing": give them "In charge of a part of the school" and its Classes, or they would see the whole school.',
      "A phone that is nobody's (one digit repeated, or the digits in order) is left off on rows 6 and 7.",
      'The mother\'s name "x" is longer than Rahat keeps.',
      "A phone the list does not say whose it is, in a row that names two parents or none: left off on row 3.",
    ]);
  });
});

describe("a rebuilt page's reading", () => {
  const body = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "This is to certify that" }] }] };
  const unplaced = [
    { id: "u1", label: "House", reason: "no_record", maybe: null, note: "Rahat keeps no Houses.", blockId: null },
    { id: "u2", label: "Roll", reason: "unsure", maybe: "Admission number", note: "", blockId: null },
  ];

  it("says how many places have a record and lists the ones a person settles", () => {
    const view = proposalView(row({ kind: "document", body: { kind: "document", documentKind: "certificate", body, unplaced, placed: 4 } }), [], CASE);
    expect(view.title).toBe("Certificate");
    expect(view.line).toBe("Certificate: 4 places given a record, 2 for a person to settle");
    expect(view.sections[0]!.words).toBe("This is to certify that");
    expect(view.sections[1]!.table!.rows).toEqual([
      ["House", "Rahat has no record for this.", "Rahat keeps no Houses."],
      ["Roll", "Rahat is unsure: it might be Admission number.", ""],
    ]);
  });

  it("calls a report card a report card", () => {
    const view = proposalView(row({ kind: "report_card", body: { kind: "report_card", body, unplaced: [], placed: 1 } }), [], CASE);
    expect(view.line).toBe("Report card: 1 place given a record");
    expect(view.sections).toHaveLength(1);
  });
});

describe("a letterhead's reading", () => {
  const body = { kind: "letterhead", preset: "two_logos", name: "Sunrise Public School", lines: ["Sector 4, Rohtak", "Affiliated to CBSE"], font: "tinos", logo: true, boardLogo: true };
  const pictures = [
    { file_id: id(21), source_id: null, part_no: null, original_name: "board_logo.png", size_bytes: 10, proposal_id: id(10), role: "board_logo" },
    { file_id: id(22), source_id: null, part_no: null, original_name: "logo.png", size_bytes: 10, proposal_id: id(10), role: "logo" },
    { file_id: id(23), source_id: null, part_no: null, original_name: "logo.png", size_bytes: 10, proposal_id: id(11), role: "logo" },
    { file_id: id(24), source_id: SOURCE, part_no: 1, original_name: "paper.jpg", size_bytes: 10 },
  ];

  it("gives the layout, the name, the lines, the font and its own logos, the school's first", () => {
    const view = proposalView(row({ kind: "letterhead", body }), pictures, CASE);
    expect(view.line).toBe("Letterhead: Sunrise Public School, with the school's logo and the board's logo");
    expect(view.sections[0]!.lines).toEqual([
      "Layout: Two logos, one each side of the name.",
      "Name: Sunrise Public School",
      "Line 1: Sector 4, Rohtak",
      "Line 2: Affiliated to CBSE",
      "Font: Tinos, which looks like Times New Roman.",
      "Cut out of the picture: the school's logo and the board's logo.",
    ]);
    expect(view.pictures).toEqual([
      { id: id(22), label: "The school's logo", href: `/api/team/files/${id(22)}?case=${CASE}` },
      { id: id(21), label: "The board's logo", href: `/api/team/files/${id(21)}?case=${CASE}` },
    ]);
  });

  it("says when no logo was cut out", () => {
    expect(proposalView(row({ kind: "letterhead", body: { ...body, preset: "centred", logo: false, boardLogo: false } }), [], CASE).line).toBe("Letterhead: Sunrise Public School, no logo cut out");
  });
});

describe("a reading's marks", () => {
  it("says when it was read, and whether and when it was checked, by the day in India", () => {
    const fresh = proposalView(row({ kind: "calendar", body: planner, added_at: "2026-11-23T19:00:00+00:00" }), [], CASE);
    expect(fresh.readOn).toBe("Read on 24 Nov 2026");
    expect(fresh.checked).toBe(false);
    expect(fresh.checkedWords).toBe("Not checked against the file yet");
    expect(fresh.removedWords).toBeNull();
    const checked = proposalView(row({ kind: "calendar", body: planner, checked_at: "2026-11-25T05:00:00+00:00", removed_at: "2026-11-26T05:00:00+00:00" }), [], CASE);
    expect(checked.checkedWords).toBe("Checked against the file on 25 Nov 2026");
    expect(checked.removedWords).toBe("Set aside on 26 Nov 2026");
  });

  it("says it cannot show a body that is not a proposal of its kind, and never fails on one", () => {
    for (const body of [null, "x", { kind: "timetable" }, { kind: "calendar" }]) {
      const view = proposalView(row({ kind: "calendar", body }), [], CASE);
      expect(view.cannotShow).toBe(true);
      expect(view.sections).toEqual([]);
      expect(view.line).toBe(`Year planner: ${READ_COPY.read.cannotShow}`);
    }
    expect(proposalView(row({ kind: "student_list", body: {} }), [], CASE).title).toBe("Student list");
    expect(proposalView(row({ kind: "spreadsheet", body: { kind: "spreadsheet" } }), [], CASE).title).toBe("spreadsheet");
  });

  it("says it cannot show a body whose outline fits and whose items do not, and never fails on one", () => {
    const bodies = [
      { kind: "calendar", body: { kind: "calendar", session: {}, days: [{}], left: 0 } },
      { kind: "timetable", body: { ...week.proposal, teaching: [null] } },
      { kind: "salary_sheet", body: { ...pay.proposal, layout: {}, columns: [null] } },
    ];
    for (const b of bodies) {
      const view = proposalView(row(b), [], CASE);
      expect(view.cannotShow).toBe(true);
      expect(view.sections).toEqual([]);
      expect(view.line).toContain(READ_COPY.read.cannotShow);
    }
    // One such reading does not take the case's list down with it.
    expect(readLines([{ id: id(2), kind: "document", removed_at: null }], [row(bodies[0]!)]).get(id(2))).toHaveLength(1);
  });
});

describe("a source's readings", () => {
  const proposals = [
    row({ id: id(11), kind: "calendar", body: planner, added_at: "2026-11-20T05:00:00+00:00", removed_at: "2026-11-22T05:00:00+00:00" }),
    row({ id: id(12), kind: "calendar", body: planner, added_at: "2026-11-22T05:00:00+00:00", checked_at: "2026-11-23T05:00:00+00:00" }),
    row({ id: id(13), kind: "timetable", body: week.proposal, added_at: "2026-11-23T05:00:00+00:00" }),
    row({ id: id(14), source_id: id(3), kind: "salary_sheet", body: pay.proposal }),
  ];

  it("keeps those in use, newest first, apart from the earlier ones, and only this source's", () => {
    const { inUse, earlier } = readingsOf(SOURCE, proposals, [], CASE);
    expect(inUse.map((p) => p.id)).toEqual([id(13), id(12)]);
    expect(earlier.map((p) => p.id)).toEqual([id(11)]);
  });

  it("gives the case's list a line for each reading in use under a document or a photo, and none for a note or a removed source", () => {
    const sources = [
      { id: SOURCE, kind: "document", removed_at: null },
      { id: id(3), kind: "photo", removed_at: "2026-11-23T05:00:00+00:00" },
      { id: id(4), kind: "owner_note", removed_at: null },
      { id: id(5), kind: "photo", removed_at: null },
    ];
    const lines = readLines(sources, proposals);
    expect([...lines.keys()]).toEqual([SOURCE, id(5)]);
    expect(lines.get(SOURCE)).toEqual([
      { line: "Timetable: 3 lessons for 2 Sections, 2 teachers, 3 rows left out", checked: false },
      { line: "Year planner for 2026-27: 3 days, 2 to look at", checked: true },
    ]);
    expect(lines.get(id(5))).toEqual([]);
  });
});

describe("the readers a file is offered", () => {
  const f = (content_type: string, size_bytes = 1000) => ({ content_type, size_bytes });

  it("offers only the readers that take the file, by name", () => {
    expect(readerChoices([f("text/csv")])).toEqual({
      choices: [
        { reader: "timetable", label: "Timetable sheet", blocked: null },
        { reader: "salary_sheet", label: "Salary sheet", blocked: null },
        { reader: "staff_list", label: "Staff list", blocked: null },
        { reader: "student_list", label: "Student list", blocked: null },
      ],
      hint: null,
    });
  });

  it("offers a PDF the letterhead too, and says why it cannot be read as one, then the reading into findings", () => {
    const { choices, hint } = readerChoices([f("application/pdf")]);
    expect(choices.map((c) => [c.reader, c.blocked === null])).toEqual([
      ["planner", true],
      ["report_card", true],
      ["document", true],
      ["letterhead", false],
      ["findings", true],
    ]);
    expect(choices[3]!.blocked).toBe(READ_COPY.misfit.letterheadPdf);
    expect(choices[4]!.label).toBe(READ_COPY.ask.findings);
    expect(hint).toBeNull();
  });

  it("offers only the reading into findings for what no set-up reader is for", () => {
    const findingsOnly = { choices: [{ reader: "findings", label: READ_COPY.ask.findings, blocked: null }], hint: null };
    // A text file of minutes, a 12 MB handbook too large for the set-up readers, and four photos of one rota.
    expect(readerChoices([f("text/plain")])).toEqual(findingsOnly);
    expect(readerChoices([f("application/pdf", 12 * 1024 * 1024)]).choices.map((c) => [c.reader, c.blocked === null])).toEqual([
      ["letterhead", false],
      ["findings", true],
    ]);
    expect(readerChoices([f("image/jpeg"), f("image/png"), f("image/webp"), f("image/jpeg")])).toEqual(findingsOnly);
  });

  it("says what each reader takes when none fits, and that there is no file when there is none", () => {
    expect(readerChoices([f("application/vnd.openxmlformats-officedocument.presentationml.presentation")])).toEqual({ choices: [], hint: READ_COPY.ask.noneFit });
    expect(readerChoices([f("application/msword")])).toEqual({ choices: [], hint: READ_COPY.ask.noneFit });
    expect(readerChoices([])).toEqual({ choices: [], hint: READ_COPY.misfit.none });
  });

  it("says a file is too large when that is why no reader takes it, and offers nothing", () => {
    // A 12 MB sheet: its kind is right for four readers, and none takes more than 10 MB.
    expect(readerChoices([f("text/csv", 12 * 1024 * 1024)])).toEqual({ choices: [], hint: READ_COPY.ask.tooLarge });
  });

  it("says so when several files are why no reader takes them", () => {
    expect(readerChoices([f("application/pdf"), f("image/jpeg")])).toEqual({ choices: [], hint: READ_COPY.ask.several });
  });
});

describe("the words", () => {
  it("never say cover, agent, assistant or AI", () => {
    const all = JSON.stringify(READ_COPY, (_k, v) => (typeof v === "function" ? String(v) : v));
    expect(all).not.toMatch(/\b(cover|agent|assistant|AI)\b/);
  });
});
