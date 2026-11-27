import { describe, expect, it } from "vitest";
import { calendarProposal, readTimetableNames, salaryLayoutProposal } from "@/lib/adapting/proposals";
import { READ_COPY } from "./reading-copy";
import { columnLetter, proposalView, readLines, readerChoices, readingsOf, ROWS_SHOWN, type ProposalRead } from "./reading-view";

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
    expect(proposalView(row({ kind: "student_list", body: {} }), [], CASE)).toMatchObject({ title: "Student list", cannotShow: true, downloads: [], listForm: null });
    expect(proposalView(row({ kind: "fees", body: {} }), [], CASE).title).toBe("fees");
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
        { reader: "timetable", kind: "timetable", label: "Timetable sheet", blocked: null },
        { reader: "salary_sheet", kind: "salary_sheet", label: "Salary sheet", blocked: null },
        { reader: "staff_list", kind: "staff_list", label: "Staff list", blocked: null },
        { reader: "student_list", kind: "student_list", label: "Student list", blocked: null },
      ],
      hint: null,
    });
  });

  it("offers a PDF the letterhead too, and says why it cannot be read as one", () => {
    const { choices, hint } = readerChoices([f("application/pdf")]);
    expect(choices.map((c) => [c.reader, c.blocked === null])).toEqual([
      ["planner", true],
      ["report_card", true],
      ["document", true],
      ["letterhead", false],
    ]);
    expect(choices[3]!.blocked).toBe(READ_COPY.misfit.letterheadPdf);
    expect(hint).toBeNull();
  });

  it("says what each reader takes when none fits, and that there is no file when there is none", () => {
    expect(readerChoices([f("text/plain")])).toEqual({ choices: [], hint: READ_COPY.ask.noneFit });
    expect(readerChoices([])).toEqual({ choices: [], hint: READ_COPY.misfit.none });
  });

  it("says a file is too large when that is why no reader takes it, and offers nothing", () => {
    // A 12 MB scanned planner: its kind is right for three readers, and each takes 10 MB.
    expect(readerChoices([f("application/pdf", 12 * 1024 * 1024)])).toEqual({ choices: [], hint: READ_COPY.ask.tooLarge });
    expect(readerChoices([f("text/csv", 6 * 1024 * 1024)])).toEqual({ choices: [], hint: READ_COPY.ask.tooLarge });
    // A sheet of 3 MB is too large for every sheet's reader but the student list's.
    expect(readerChoices([f("text/csv", 3 * 1024 * 1024)]).choices.map((c) => c.reader)).toEqual(["student_list"]);
  });

  it("says so when several files are why no reader takes them", () => {
    const four = [f("image/jpeg"), f("image/jpeg"), f("image/jpeg"), f("image/jpeg")];
    expect(readerChoices(four)).toEqual({ choices: [], hint: READ_COPY.ask.several });
  });
});

describe("the words", () => {
  it("never say cover, agent, assistant or AI", () => {
    const all = JSON.stringify(READ_COPY, (_k, v) => (typeof v === "function" ? String(v) : v));
    expect(all).not.toMatch(/\b(cover|agent|assistant|AI)\b/);
  });
});
