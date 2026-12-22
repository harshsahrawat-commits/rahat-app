import { describe, expect, it } from "vitest";
import type { RawReading } from "@/lib/calendar/planner";
import type { CardReading } from "@/lib/documents/example-layout";
import { calendarProposal, layoutProposal, readTimetableNames, salaryLayoutProposal } from "./proposals";

/**
 * What Rahat proposes for an onboarding school's set-up from a reading
 * (proposals.ts): a planner's days checked against the session the Rahat team
 * named, a card rebuilt as a checked layout, a timetable sheet read by names
 * alone for a school with no lists in Rahat yet, and a salary sheet's layout
 * with no person's row or amount in it.
 */

const SESSION = { name: "2026-27", startsOn: "2026-04-01", endsOn: "2027-03-31" };
const day = (over: Partial<RawReading["days"][number]> = {}): RawReading["days"][number] => ({
  kind: "closed",
  name: "Diwali break",
  starts_on: "2026-11-07",
  ends_on: "2026-11-11",
  whole_school: true,
  classes: [],
  unsure: false,
  note: null,
  ...over,
});

describe("a planner's proposal", () => {
  it("keeps the checked days with the Classes by the ids given, and the Saturdays", () => {
    const classes = [
      { id: "class-vi", name: "Class VI" },
      { id: "class-vii", name: "Class VII" },
      { id: "class-viii", name: "Class VIII" },
    ];
    const proposal = calendarProposal(
      {
        saturdays: "second_fourth_off",
        days: [
          day(),
          day({ kind: "exam", name: "Half-yearly examination", starts_on: "2026-09-21", ends_on: "2026-09-30", whole_school: false, classes: ["VI", "Class VII"] }),
          day({ kind: "event", name: "Sports Day", starts_on: "2026-12-12", ends_on: "2026-12-12", unsure: true, note: "The date is smudged." }),
        ],
      },
      SESSION,
      classes,
    );
    expect(proposal.kind).toBe("calendar");
    expect(proposal.session).toEqual(SESSION);
    expect(proposal.saturdays).toBe("second_fourth_off");
    expect(proposal.left).toBe(0);
    expect(proposal.days).toEqual([
      { kind: "exam", name: "Half-yearly examination", startsOn: "2026-09-21", endsOn: "2026-09-30", wholeSchool: false, classes: ["class-vi", "class-vii"], flags: [], note: null, noClasses: false },
      { kind: "closed", name: "Diwali break", startsOn: "2026-11-07", endsOn: "2026-11-11", wholeSchool: true, classes: [], flags: [], note: null, noClasses: false },
      { kind: "event", name: "Sports Day", startsOn: "2026-12-12", endsOn: "2026-12-12", wholeSchool: true, classes: [], flags: ["unsure"], note: "The date is smudged.", noClasses: false },
    ]);
  });

  it("with no Classes given, marks a day for some Classes as naming none, and leaves out days outside the session", () => {
    const proposal = calendarProposal(
      {
        saturdays: "unclear",
        days: [day({ kind: "exam", name: "Unit Test 1", starts_on: "2026-07-14", ends_on: "2026-07-18", whole_school: false, classes: ["VI"] }), day({ starts_on: "2027-05-01", ends_on: "2027-05-31", name: "Summer vacation" })],
      },
      SESSION,
      [],
    );
    expect(proposal.saturdays).toBeNull();
    expect(proposal.left).toBe(1);
    expect(proposal.days).toHaveLength(1);
    expect(proposal.days[0]).toMatchObject({ name: "Unit Test 1", wholeSchool: false, classes: [], flags: ["classes"], noClasses: true });
  });

  it("is plain JSON, so the case file keeps it as it is", () => {
    const proposal = calendarProposal({ saturdays: "all", days: [day()] }, SESSION, []);
    expect(JSON.parse(JSON.stringify(proposal))).toEqual(proposal);
  });
});

describe("a card's or a document's layout", () => {
  const run = (text: string, record = "none") => ({ text, record, bold: false });
  const block = (b: Partial<CardReading["blocks"][number]> & Pick<CardReading["blocks"][number], "kind">) => ({ align: "left" as const, runs: [], rows: [], column_widths: [], ...b });

  it("is the page rebuilt and checked, with the places left to fill", () => {
    const layout = layoutProposal({
      blocks: [
        block({ kind: "letterhead" }),
        block({ kind: "heading1", align: "center", runs: [run("Report Card")] }),
        block({ kind: "paragraph", runs: [run("Name of the student: "), run("", "child.name")] }),
        block({ kind: "paragraph", runs: [run("House: ")] }),
      ],
      unplaced: [{ label: "House", block: 3, reason: "no_record", maybe: "none", note: "The child's house, after the name." }],
    } as CardReading);
    expect(layout).not.toBeNull();
    expect(layout!.placed).toBe(1);
    expect(layout!.body).toMatchObject({ type: "doc" });
    expect(layout!.unplaced).toHaveLength(1);
    expect(layout!.unplaced[0]).toMatchObject({ label: "House", reason: "no_record", maybe: null });
    expect(JSON.parse(JSON.stringify(layout))).toEqual(layout);
  });
});

/** A sheet as rows of words, with a title above its headings as schools write them. */
const sheet = (...rows: string[][]) => [["Time Table 2026-27, Green Valley School"], [], ...rows];
const HEAD = ["Day", "Period", "Section", "Subject", "Teacher", "Room"];

describe("a timetable read by names alone", () => {
  it("lists the periods, Sections, subjects, rooms, teachers, who teaches what and the week", () => {
    const read = readTimetableNames(
      sheet(
        HEAD,
        ["Monday", "1", "4-A", "Mathematics", "Sara Khan", "Room 4"],
        ["Monday", "2", "4-A", "English", "Ravi Verma", ""],
        ["Tuesday", "P1", "4 B", "Mathematics", "Sara Khan", "Room 5"],
        ["Tue", "Period 2", "4-a", "English", "Meena Rao", "room 4"],
      ),
    );
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    const p = read.proposal;
    expect(p.kind).toBe("timetable");
    expect(p.periods).toEqual(["1", "2"]);
    expect(p.sections).toEqual(["4-A", "4 B"]);
    expect(p.subjects).toEqual(["Mathematics", "English"]);
    expect(p.rooms).toEqual(["Room 4", "Room 5"]);
    expect(p.teachers.map((t) => [t.name, t.lessons])).toEqual([
      ["Sara Khan", 2],
      ["Ravi Verma", 1],
      ["Meena Rao", 1],
    ]);
    expect(p.teaching).toEqual([
      { section: "4-A", subject: "Mathematics", teachers: ["Sara Khan"] },
      { section: "4-A", subject: "English", teachers: ["Ravi Verma", "Meena Rao"] },
      { section: "4 B", subject: "Mathematics", teachers: ["Sara Khan"] },
    ]);
    expect(p.lessons).toEqual([
      { row: 4, day: 1, period: "1", section: "4-A", subject: "Mathematics", teacher: "Sara Khan", room: "Room 4" },
      { row: 5, day: 1, period: "2", section: "4-A", subject: "English", teacher: "Ravi Verma", room: null },
      { row: 6, day: 2, period: "1", section: "4 B", subject: "Mathematics", teacher: "Sara Khan", room: "Room 5" },
      { row: 7, day: 2, period: "2", section: "4-A", subject: "English", teacher: "Meena Rao", room: "Room 4" },
    ]);
    expect(p.problems).toEqual([]);
    expect(p.notes).toEqual([]);
  });

  it("puts numbered periods in the order they ring, and others as the sheet first names them", () => {
    const numbered = readTimetableNames(sheet(HEAD, ["Mon", "3", "4-A", "Art", "Sara Khan", ""], ["Mon", "P1", "4-A", "Hindi", "Ravi Verma", ""], ["Mon", "Period 10", "4-A", "Music", "Meena Rao", ""]));
    expect(numbered.ok && numbered.proposal.periods).toEqual(["P1", "3", "Period 10"]);
    const named = readTimetableNames(sheet(HEAD, ["Mon", "Second", "4-A", "Art", "Sara Khan", ""], ["Mon", "First", "4-A", "Hindi", "Ravi Verma", ""], ["Mon", "1", "4-A", "Music", "Meena Rao", ""]));
    expect(named.ok && named.proposal.periods).toEqual(["Second", "First", "1"]);
  });

  it("reads a Class column beside the Section column, and a Section cell that already names its Class", () => {
    const read = readTimetableNames(
      sheet(
        ["Day", "Period", "Class", "Section", "Subject", "Teacher"],
        ["Monday", "1", "4", "A", "Mathematics", "Sara Khan"],
        ["Monday", "2", "4", "4-B", "Mathematics", "Sara Khan"],
        ["Monday", "3", "Class 10", "A", "Science", "Ravi Verma"],
      ),
    );
    expect(read.ok && read.proposal.sections).toEqual(["4 A", "4-B", "Class 10 A"]);
  });

  it("never takes a named Section that only begins with its Class's letters as naming its Class", () => {
    const read = readTimetableNames(
      sheet(
        ["Day", "Period", "Class", "Section", "Subject", "Teacher"],
        ["Monday", "1", "V", "Violet", "Mathematics", "Sara Khan"],
        ["Monday", "1", "VI", "Violet", "Science", "Ravi Verma"],
        ["Monday", "2", "I", "Iris", "English", "Meena Joshi"],
        ["Monday", "2", "II", "Iris", "Hindi", "Anil Rao"],
        ["Monday", "3", "4", "4A", "Art", "Anil Rao"],
        ["Monday", "4", "VI", "VI-Violet", "Art", "Anil Rao"],
      ),
    );
    expect(read.ok && read.proposal.sections).toEqual(["V Violet", "VI Violet", "I Iris", "II Iris", "4A"]);
    expect(read.ok && read.proposal.problems).toEqual([]);
  });

  it("takes a Section joined to its Class in Roman numerals or letters, or in brackets, as written", () => {
    const read = readTimetableNames(
      sheet(
        ["Day", "Period", "Class", "Section", "Subject", "Teacher"],
        ["Monday", "1", "X", "XA", "Mathematics", "Sara Khan"],
        ["Monday", "2", "X", "X-A", "Science", "Ravi Verma"],
        ["Monday", "1", "IX", "IXB", "English", "Meena Joshi"],
        ["Monday", "1", "XII", "XIIC", "Hindi", "Anil Rao"],
        ["Monday", "2", "VI", "VIA", "Art", "Anil Rao"],
        ["Monday", "3", "KG", "KGA", "Music", "Anil Rao"],
        ["Monday", "4", "4", "4(A)", "Art", "Anil Rao"],
      ),
    );
    // "XA" and "X-A" are one Section, kept as the sheet first writes it.
    expect(read.ok && read.proposal.sections).toEqual(["XA", "IXB", "XIIC", "VIA", "KGA", "4(A)"]);
    expect(read.ok && read.proposal.problems).toEqual([]);
  });

  it("takes a teacher's name from a later cell when an earlier one gave only the email, whatever its letters' case", () => {
    const read = readTimetableNames(
      sheet(HEAD, ["Monday", "1", "4-A", "Mathematics", "Sara.Khan@School.test", ""], ["Monday", "2", "4-A", "Mathematics", "Sara Khan (sara.khan@school.test)", ""]),
    );
    expect(read.ok && read.proposal.teachers.map((t) => [t.name, t.email, t.lessons])).toEqual([["Sara Khan", "sara.khan@school.test", 2]]);
  });

  it("takes the template's 'Mathematics (4-A)' as Mathematics, and keeps any other bracket in the name", () => {
    const read = readTimetableNames(
      sheet(HEAD, ["Monday", "1", "4-A", "Mathematics (4-A)", "Sara Khan", ""], ["Monday", "2", "4-A", "Mathematics", "Sara Khan", ""], ["Monday", "3", "4-A", "Hindi (Second language)", "Ravi Verma", ""]),
    );
    expect(read.ok && read.proposal.subjects).toEqual(["Mathematics", "Hindi (Second language)"]);
    expect(read.ok && read.proposal.teaching.map((t) => t.subject)).toEqual(["Mathematics", "Hindi (Second language)"]);
  });

  it("reads a teacher named with an email in brackets, or by an email alone, as one person per email", () => {
    const read = readTimetableNames(
      sheet(
        HEAD,
        ["Monday", "1", "4-A", "Mathematics", "ravi@school.test", ""],
        ["Monday", "2", "4-A", "Mathematics", "Ravi Verma (Ravi@School.test)", ""],
        ["Monday", "3", "4-A", "English", "Meena Rao", ""],
      ),
    );
    expect(read.ok && read.proposal.teachers).toEqual([
      { words: "ravi@school.test", name: "Ravi Verma", email: "ravi@school.test", staffId: null, sameName: false, lessons: 2 },
      { words: "Meena Rao", name: "Meena Rao", email: null, staffId: null, sameName: false, lessons: 1 },
    ]);
    expect(read.ok && read.proposal.lessons.map((l) => l.teacher)).toEqual(["ravi@school.test", "ravi@school.test", "Meena Rao"]);
  });

  it("keeps two teachers who share a name and are told apart by email, as the template asks", () => {
    const staff = [
      { id: "s-sara-1", name: "Sara Khan", email: "sara1@school.test" },
      { id: "s-sara-2", name: "Sara Khan", email: "sara2@school.test" },
    ];
    const read = readTimetableNames(
      sheet(HEAD, ["Monday", "1", "4-A", "Mathematics", "Sara Khan (sara1@school.test)", ""], ["Monday", "1", "5-B", "English", "Sara Khan (sara2@school.test)", ""], ["Monday", "2", "4-A", "Art", "Sara Khan", ""]),
      staff,
    );
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.proposal.teachers.map((t) => [t.words, t.staffId, t.sameName, t.lessons])).toEqual([
      ["Sara Khan (sara1@school.test)", "s-sara-1", false, 1],
      ["Sara Khan (sara2@school.test)", "s-sara-2", false, 1],
      ["Sara Khan", null, true, 1],
    ]);
    expect(read.proposal.notes).toEqual([]);
    expect(read.proposal.teaching.map((t) => t.teachers)).toEqual([["Sara Khan (sara1@school.test)"], ["Sara Khan (sara2@school.test)"], ["Sara Khan"]]);
  });

  it("matches each teacher to the staff list by email, else by name, and says when two people share the name", () => {
    const staff = [
      { id: "s-sara", name: "Sara  Khan" },
      { id: "s-ravi", name: "Ravi Verma", email: "Ravi@school.test" },
      { id: "s-rao-1", name: "Mrs. Rao" },
      { id: "s-rao-2", name: "Mrs Rao" },
    ];
    const read = readTimetableNames(
      sheet(
        HEAD,
        ["Monday", "1", "4-A", "Mathematics", "sara khan", ""],
        ["Monday", "2", "4-A", "English", "R. Verma (ravi@school.test)", ""],
        ["Monday", "3", "4-A", "Hindi", "Mrs Rao", ""],
        ["Monday", "4", "4-A", "Art", "Anil Joshi", ""],
      ),
      staff,
    );
    expect(read.ok && read.proposal.teachers.map((t) => [t.name, t.staffId, t.sameName])).toEqual([
      ["sara khan", "s-sara", false],
      ["R. Verma", "s-ravi", false],
      ["Mrs Rao", null, true],
      ["Anil Joshi", null, false],
    ]);
  });

  it("names the rows it leaves out, and notes a teacher in two places at once", () => {
    const read = readTimetableNames(
      sheet(
        HEAD,
        ["Monday", "1", "4-A", "Mathematics", "Sara Khan", ""],
        ["Monday", "1", "4-A", "", "Ravi Verma", ""],
        ["Sunday", "1", "4-B", "English", "Ravi Verma", ""],
        ["Monday", "1", "4-A", "Mathematics", "Sara Khan", "Room 4"],
        ["Monday", "1", "5-A", "Science", "Sara Khan", ""],
        ["Monday", "2", "6-A", "Sanskrit", "Meena Rao", ""],
        ["Monday", "2", "6-B", "Sanskrit", "Meena Rao", ""],
      ),
    );
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.proposal.problems).toEqual([
      { row: 5, kind: "missing", column: "subject" },
      { row: 6, kind: "day", words: "Sunday" },
      { row: 7, kind: "twice", other: 4 },
    ]);
    // Sanskrit for 6-A and 6-B at once is one lesson taught together: no note.
    expect(read.proposal.notes).toEqual([{ row: 8, kind: "teacherTwice", other: 4 }]);
    expect(read.proposal.lessons.map((l) => l.row)).toEqual([4, 8, 9, 10]);
    // What the rows left out for a cell do say is kept, the same lesson twice being on the list already.
    expect(read.proposal.leftOut).toEqual([
      { row: 5, day: 1, period: "1", section: "4-A", subject: null, teacher: "Ravi Verma" },
      { row: 6, day: null, period: "1", section: "4-B", subject: "English", teacher: "Ravi Verma" },
    ]);
  });

  it("says when a sheet has no headings it knows, nothing under them, or more rows than any week", () => {
    expect(readTimetableNames([["Name", "Phone"], ["Sara", "98"]])).toEqual({ ok: false, problem: "noHeader" });
    expect(readTimetableNames(sheet(HEAD, [], ["", ""]))).toEqual({ ok: false, problem: "empty" });
    const many = Array.from({ length: 3001 }, (_, i) => ["Monday", String((i % 8) + 1), `S${i}`, "Art", "Sara Khan", ""]);
    expect(readTimetableNames(sheet(HEAD, ...many))).toEqual({ ok: false, problem: "tooMany" });
  });
});

describe("a salary sheet's layout", () => {
  const SALARY = [
    ["Salary register for November 2026"],
    [],
    ["S.No.", "Employee Name", "Emp Code", "Basic Pay (₹)", "HRA", "Bank A/c No", "PF", "TDS", "Net Pay"],
    ["1", "Sunita Sharma", "GV-014", "42,000", "8,400", "123456789012", "5,040", "2,000", "43,360"],
    ["2", "Ravi Verma", "GV-020", "38,500", "7,700", "987654321098", "4,620", "0", "41,580"],
  ];

  it("is the headings Rahat knows, what each column holds, the layout for next month and the pay lines' names", () => {
    const read = salaryLayoutProposal(SALARY, "excel");
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    const p = read.proposal;
    expect(p.kind).toBe("salary_sheet");
    expect(p.columns.map((c) => [c.index, c.heading, c.role])).toEqual([
      [1, "Employee Name", "name"],
      [2, "Emp Code", "code"],
      [3, "Basic Pay (₹)", "earning"],
      [4, "HRA", "earning"],
      [6, "PF", "deduction"],
      [7, "TDS", "deduction"],
      [8, "Net Pay", "net"],
    ]);
    // "S.No." and "Bank A/c No" are headings Rahat does not know: their columns are named, their words left out.
    expect(p.unknown).toEqual([0, 5]);
    expect(p.layout).toMatchObject({ sheet: "Excel", header_row: 3 });
    expect(p.layout.columns).toContainEqual({ heading: "basic pay", role: "earning" });
    expect(p.earnings).toEqual(["Basic Pay (₹)", "HRA"]);
    expect(p.deductions).toEqual(["PF", "TDS"]);
    expect(p.problems).toEqual([]);
  });

  it("holds no person's name, code, account or amount", () => {
    const read = salaryLayoutProposal(SALARY, "csv");
    const json = JSON.stringify(read);
    for (const words of ["Sunita", "Ravi", "GV-014", "42,000", "42000", "8,400", "123456789012", "43,360", "5,040"]) expect(json).not.toContain(words);
    expect(read.ok && read.proposal.layout.sheet).toBe("CSV");
  });

  it("copies nothing from a payslip that writes a person's name and code beside their labels", () => {
    const read = salaryLayoutProposal([["Payslip for November 2026"], ["Employee Name", "Sunita Sharma", "Employee Code", "GV-014"]], "excel");
    expect(read.ok && read.proposal.columns.map((c) => c.heading)).toEqual(["Employee Name", "Employee Code"]);
    expect(read.ok && read.proposal.unknown).toEqual([1, 3]);
    const json = JSON.stringify(read);
    for (const words of ["Sunita", "sunita", "GV-014", "gv 014"]) expect(json).not.toContain(words);
  });

  it("never takes a row that holds an amount, a day or an email as the headings", () => {
    // A payslip's label and value side by side.
    expect(salaryLayoutProposal([["Name:", "Ramesh Kumar", "Net Pay", "38,200"]], "csv")).toEqual({ ok: false, problem: "noHeader" });
    // A register whose own headings Rahat does not know: the person's row under them reads like headings ("Employee", "IT").
    const unknownHeadings = [
      ["S.No", "Name of Staff", "Category", "Dept", "Salary"],
      ["4", "Ramesh Kumar", "Employee", "IT", "42000"],
    ];
    expect(salaryLayoutProposal(unknownHeadings, "csv")).toEqual({ ok: false, problem: "noHeader" });
    expect(salaryLayoutProposal([["Employee Name", "Net Pay", "01/11/2026"]], "csv")).toEqual({ ok: false, problem: "noHeader" });
    expect(salaryLayoutProposal([["Employee Name", "Net Pay", "ramesh@school.test"]], "csv")).toEqual({ ok: false, problem: "noHeader" });
  });

  it("takes the Rahat team's own choice of what each column it proposes holds", () => {
    const read = salaryLayoutProposal(SALARY, "csv", ["name", "code", "earning", "earning", "deduction", "skip", "net"]);
    expect(read.ok && read.proposal.deductions).toEqual(["PF"]);
    const noOne = salaryLayoutProposal(SALARY, "csv", ["skip", "skip", "earning", "earning", "deduction", "deduction", "net"]);
    expect(noOne.ok && noOne.proposal.problems).toEqual([{ kind: "noOne" }]);
  });

  it("says when the sheet has no headings row it knows", () => {
    expect(salaryLayoutProposal([["Month", "November"], ["Total", "4,00,000"]], "csv")).toEqual({ ok: false, problem: "noHeader" });
  });
});
