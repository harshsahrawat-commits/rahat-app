import { describe, expect, it } from "vitest";
import { checkRecord } from "../../scripts/school-import/package.mjs";
import {
  columnProblems,
  classKey,
  findHeadings,
  guessColumn,
  plainClass,
  readColumns,
  readStudentList,
  STUDENT_LIST_MAX_ROWS,
  type ClassChoice,
  type ReadOptions,
} from "./student-list";

const SESSION = { id: "2026-27", startsOn: "2026-04-01" };

/** Read a whole list as the case file's wiring will: find the headings, guess the columns, read the rows. */
function read(rows: string[][], options: Partial<ReadOptions> = {}) {
  const headings = findHeadings(rows);
  if (headings === null) throw new Error("no headings");
  const columns = readColumns(rows[headings]!);
  expect(columnProblems(columns)).toEqual([]);
  return readStudentList(rows, headings, columns, { session: SESSION, ...options });
}

/** A list of one child whose Class cell (and Section cell, where given) holds these words: where Rahat places them. */
function place(classWords: string, sectionWords?: string, classes?: Map<string, ClassChoice>) {
  const reading = read(
    [
      ["Name", "Class", ...(sectionWords === undefined ? [] : ["Section"]), "Date of Admission"],
      ["Asha Rani", classWords, ...(sectionWords === undefined ? [] : [sectionWords]), "06/04/2026"],
    ],
    { classes },
  );
  const child = reading.children[0]!;
  const section = reading.records.sections[0];
  return { classId: child.classId, section: section ? section.name : undefined, problems: reading.problems.map((p) => p.kind) };
}

// A list the way an Indian school's office keeps one: a title above the
// headings, every Class written a little differently, a brother and sister,
// and the headings printed again on the second page.
const HEADINGS = ["S.No.", "Adm. No.", "Student's Name", "Class", "Section", "Roll No.", "D.O.B.", "Date of Admission", "Father's Name", "Father's Mobile No.", "Mother's Name", "Mother's Mobile", "E-mail ID"];
const LIST: string[][] = [
  ["Green Valley Public School, Students 2026-27"],
  [],
  HEADINGS,
  ["1", "GV/2019/014", "Aarav  Sharma", "VIII", "B", "1", "12/05/2013", "01/04/2019", "Mr. Rajesh Sharma", "98100 00001", "Mrs. Neha Sharma", "+91 98100 00002", ""],
  ["2", "GV/2021/101", "Diya Sharma", "Class V", "A", "14", "03/09/2016", "05/04/2021", "Mr. Rajesh Sharma", "9810000001", "Mrs. Neha Sharma", "", ""],
  ["3", "GV/2026/007", "Kabir Khan", "8th", "b", "2", "2013-11-30", "06/04/2026", "Imran Khan", "", "", "", "IMRAN@EXAMPLE.TEST"],
  HEADINGS,
  ["4", "GV/2026/008", "Meera Nair", "U.K.G.", "Rose", "", "1 Jan 2021", "06/04/2026", "", "", "Lakshmi Nair", "09810000004", "NA"],
  ["5", "GV/2024/050", "Rohan Das", "VIII", "A", "-", "", "10/07/2024", "Sunil Das", "9810000005", "Rina Das", "9810000006", "das.family@example.test"],
  ["", "", "", "", "", "", "", "", "", "", "", "", ""],
];

describe("finding the headings and the columns", () => {
  it("finds the headings under a title and guesses what each column holds", () => {
    expect(findHeadings(LIST)).toBe(2);
    expect(readColumns(LIST[2]!).map((c) => c.role)).toEqual([
      "skip",
      "admissionNo",
      "name",
      "class",
      "section",
      "rollNo",
      "dateOfBirth",
      "admittedOn",
      "fatherName",
      "fatherPhone",
      "motherName",
      "motherPhone",
      "email",
    ]);
  });

  it("reads the headings school registers use", () => {
    expect(guessColumn("Name of the Student")).toBe("name");
    expect(guessColumn("Scholar No.")).toBe("admissionNo");
    expect(guessColumn("Class & Section")).toBe("class");
    expect(guessColumn("Date of Birth (DD/MM/YYYY)")).toBe("dateOfBirth");
    expect(guessColumn("D.O.A.")).toBe("admittedOn");
    expect(guessColumn("Class admitted in")).toBe("admittedClass");
    expect(guessColumn("Mother's E-mail ID")).toBe("motherEmail");
    expect(guessColumn("Contact No. of Father")).toBe("fatherPhone");
    expect(guessColumn("Parent/Guardian Name")).toBe("guardianName");
    expect(guessColumn("Relation with student")).toBe("guardianRelation");
    expect(guessColumn("Parent's Mobile No.")).toBe("phone");
    expect(guessColumn("Surname")).toBe("lastName");
    // Words in brackets that say whose a column is are read; a contact with other words in its brackets may be anyone's.
    expect(guessColumn("Mobile No. (Father)")).toBe("fatherPhone");
    expect(guessColumn("Email (Mother)")).toBe("motherEmail");
    expect(guessColumn("Name (Father)")).toBe("fatherName");
    expect(guessColumn("Mobile No. - Father")).toBe("fatherPhone");
    expect(guessColumn("Mobile No. (Parent)")).toBe("phone");
    expect(guessColumn("Mobile No. (WhatsApp)")).toBe("phone");
    expect(guessColumn("Mobile (10 digits)")).toBe("phone");
    expect(guessColumn("Mobile (Office)")).toBe("skip");
    expect(guessColumn("Email (School)")).toBe("skip");
    expect(guessColumn("Father's Mobile (Office)")).toBe("skip");
    expect(guessColumn("Emergency Contact No.")).toBe("skip");
    // What Rahat does not keep is left out, never guessed into a column it does keep.
    expect(guessColumn("Aadhaar No.")).toBe("skip");
    expect(guessColumn("Gender")).toBe("skip");
    expect(guessColumn("Address")).toBe("skip");
    expect(guessColumn("Constructor")).toBe("skip");
  });

  it("finds no headings in a sheet with no column naming the child", () => {
    expect(findHeadings([["Class", "Section"], ["VIII", "B"]])).toBeNull();
  });

  it("takes the Rahat team's own choice of columns, one per column", () => {
    const headings = ["Name", "Ph."];
    expect(readColumns(headings).map((c) => c.role)).toEqual(["name", "skip"]);
    expect(readColumns(headings, ["name", "fatherPhone"]).map((c) => c.role)).toEqual(["name", "fatherPhone"]);
    // A choice that does not fit the columns is not used.
    expect(readColumns(headings, ["name"]).map((c) => c.role)).toEqual(["name", "skip"]);
  });

  it("names what is wrong with the columns before any row is read", () => {
    expect(columnProblems(readColumns(["Class", "Section"]))).toEqual([{ kind: "noName" }]);
    expect(columnProblems(readColumns(["Name", "Class", "Grade"]))).toEqual([{ kind: "twoColumns", role: "class" }]);
    expect(columnProblems(readColumns(["Name", "First name", "Class"]))).toEqual([{ kind: "twoColumns", role: "name" }]);
  });
});

describe("reading a Class and its Section", () => {
  it("reads Class I to XII however the list writes it", () => {
    for (const words of ["8", "VIII", "viii", "8th", "Class 8", "Class-VIII", "Std. VIII", "STD.VIII", "Grade 8", "Eight", "Eighth", "Class: 8th"]) {
      expect(place(words), words).toEqual({ classId: "class-8", section: null, problems: [] });
    }
    expect(place("XI").classId).toBe("class-11");
    expect(place("XII").classId).toBe("class-12");
    expect(place("I").classId).toBe("class-1");
    expect(place("1st").classId).toBe("class-1");
  });

  it("reads the Classes before Class I that go by one name everywhere", () => {
    expect(place("Nursery").classId).toBe("class-m2");
    expect(place("Pre-Nursery").classId).toBe("class-m3");
    expect(place("L.K.G.").classId).toBe("class-m1");
    expect(place("KG-1").classId).toBe("class-m1");
    expect(place("UKG").classId).toBe("class-0");
    expect(place("Prep").classId).toBe("class-0");
    expect(place("Balvatika 3").classId).toBe("class-0");
  });

  it("reads a Class and its Section from one cell", () => {
    const cases: [string, string, string][] = [
      ["8-B", "class-8", "B"],
      ["VIII B", "class-8", "B"],
      ["8th b", "class-8", "B"],
      ["Class 8 (B)", "class-8", "B"],
      ["10A", "class-10", "A"],
      ["XA", "class-10", "A"],
      ["VIIIc", "class-8", "C"],
      ["XI Science", "class-11", "Science"],
      ["XII-Commerce B", "class-12", "Commerce B"],
      ["LKG-A", "class-m1", "A"],
      ["UKGB", "class-0", "B"],
      ["KG-1 Rose", "class-m1", "Rose"],
      ["Pre-Nursery (Tulip)", "class-m3", "Tulip"],
      ["Nursery / Lotus", "class-m2", "Lotus"],
      ["Nursery (A)", "class-m2", "A"],
    ];
    for (const [words, classId, section] of cases) expect(place(words), words).toEqual({ classId, section, problems: [] });
  });

  it("reads the school's word for Class after the number, and leaves out what only repeats the cell", () => {
    const cases: [string, string | null][] = [
      ["8th Class", null],
      ["8th Std", null],
      ["VIII Standard", null],
      ["8 (Eight)", null],
      ["VIII (8)", null],
      ["VIII 'B'", "B"],
      ["8-B Sec", "B"],
      ["VIII-B.", "B"],
      ["8th Class B", "B"],
      ["Class 8 Section B", "B"],
    ];
    for (const [words, section] of cases) expect(place(words), words).toEqual({ classId: "class-8", section, problems: [] });
    expect(place("8th Class", "B")).toEqual({ classId: "class-8", section: "B", problems: [] });
    expect(place("VIII", "B Section")).toEqual({ classId: "class-8", section: "B", problems: [] });
    expect(place("VIII", "(B)")).toEqual({ classId: "class-8", section: "B", problems: [] });
    // Class X's Section X is a Section: only the Class written another way is left out.
    expect(place("X-X")).toEqual({ classId: "class-10", section: "X", problems: [] });
  });

  it("reads a whole number a spreadsheet wrote as a decimal as that number, never as its digits", () => {
    expect(place("1.0")).toEqual({ classId: "class-1", section: null, problems: [] });
    expect(place("10.0")).toEqual({ classId: "class-10", section: null, problems: [] });
    expect(place("1.5").problems).toEqual(["class"]);
    const reading = read([
      ["Adm. No.", "Name", "Class", "Roll No.", "Date of Admission", "Father's Name", "Father's Mobile"],
      ["1234.0", "Asha Rani", "2.0", "7.0", "06/04/2026", "Mohan Lal", "9810000001.0"],
    ]);
    expect(reading.problems).toEqual([]);
    expect(reading.records.children[0]).toMatchObject({ id: "1234", admission_no: "1234", class_on_admission: "class-2" });
    expect(reading.records.places[0]).toMatchObject({ roll_no: "7" });
    expect(reading.records.guardians[0]).toMatchObject({ phone: "9810000001" });
  });

  it("keeps a Section's name whole where it starts with its own Class's numeral", () => {
    expect(place("IV", "Ivy")).toEqual({ classId: "class-4", section: "Ivy", problems: [] });
    expect(place("X", "XL")).toEqual({ classId: "class-10", section: "XL", problems: [] });
    expect(place("V", "Violet")).toEqual({ classId: "class-5", section: "Violet", problems: [] });
    expect(place("8", "8B")).toEqual({ classId: "class-8", section: "B", problems: [] });
    // A lone cell that may be a child's name is a heading only where its numeral is in capitals.
    const reading = read([
      ["Name", "Date of Admission"],
      ["VIIIB", ""],
      ["Asha Rani", "06/04/2026"],
      ["Via", ""],
      ["Vi Li", ""],
    ]);
    expect(reading.notes.filter((n) => n.kind === "group")).toEqual([{ kind: "group", row: 2, words: "VIIIB" }]);
    expect(reading.problems.map((p) => [p.row, p.kind])).toEqual([
      [4, "notAChild"],
      [5, "notAChild"],
    ]);
  });

  it("reads a Roman numeral as a whole before it reads a Section in it", () => {
    // Class XI, never Class X's Section I; Class VI, never Class V's Section I.
    expect(place("XI")).toEqual({ classId: "class-11", section: null, problems: [] });
    expect(place("VI")).toEqual({ classId: "class-6", section: null, problems: [] });
    expect(place("XII")).toEqual({ classId: "class-12", section: null, problems: [] });
  });

  it("takes the Section from its own column, also when that column repeats the Class", () => {
    expect(place("8", "B")).toEqual({ classId: "class-8", section: "B", problems: [] });
    expect(place("VIII", "Sec. B")).toEqual({ classId: "class-8", section: "B", problems: [] });
    expect(place("VIII", "8-B")).toEqual({ classId: "class-8", section: "B", problems: [] });
    expect(place("8-B", "B")).toEqual({ classId: "class-8", section: "B", problems: [] });
    expect(place("XI", "Science")).toEqual({ classId: "class-11", section: "Science", problems: [] });
    expect(place("8", "-")).toEqual({ classId: "class-8", section: null, problems: [] });
  });

  it("does not choose between two Sections a row names", () => {
    expect(place("8-B", "C")).toEqual({ classId: null, section: undefined, problems: ["twoSections"] });
  });

  it("leaves words it cannot read as a Class to the Rahat team, once for every row that holds them", () => {
    // "Prep-II" may be a Class of its own or Prep's Section II, so Rahat does not say. ("Class" alone names none: see #1024 below.)
    for (const words of ["KG", "Kindergarten", "Balvatika", "13", "0", "Prep-II", "Nursery 2", "LKG X", "Senior"]) {
      expect(place(words), words).toEqual({ classId: null, section: undefined, problems: ["class"] });
    }
    const reading = read([
      ["Name", "Class", "Date of Admission"],
      ["Asha Rani", "Prep-II A", "06/04/2026"],
      ["Ravi Kumar", "PREP II a", "06/04/2026"],
      ["Gopal Das", "Kindergarten", "06/04/2026"],
    ]);
    expect(reading.unread).toEqual([
      { words: "Prep-II A", key: "prep ii a", rows: [2, 3] },
      { words: "Kindergarten", key: "kindergarten", rows: [4] },
    ]);
    expect(reading.records.children).toEqual([]);
  });

  it("places a Class by the Rahat team's answer for its words, for the whole cell or its leading words", () => {
    expect(classKey("Std. Prep-II")).toBe("prep ii");
    const classes = new Map<string, ClassChoice>([
      ["prep ii", { kind: "named", level: 0 }],
      ["kindergarten", { kind: "named", level: -1, shortName: "KG" }],
      ["senior most", { kind: "numbered", level: 12 }],
    ]);
    const reading = read(
      [
        ["Name", "Class", "Date of Admission"],
        ["Asha Rani", "Prep-II A", "06/04/2026"],
        ["Ravi Kumar", "PREP II b", "06/04/2026"],
        ["Gopal Das", "Kindergarten", "06/04/2026"],
        ["Mala Roy", "Senior most", "06/04/2026"],
      ],
      { classes },
    );
    expect(reading.problems).toEqual([]);
    expect(reading.unread).toEqual([]);
    expect(reading.records.classes).toEqual([
      { id: "class-w-kindergarten", name: "Kindergarten", short_name: "KG", level: -1, order: 1 },
      { id: "class-w-prep-ii", name: "Prep-II", short_name: "Prep-II", level: 0, order: 2 },
      { id: "class-12", name: "Class XII", short_name: "XII", level: 12, order: 3 },
    ]);
    expect(reading.records.sections.map((s) => [s.class, s.name])).toEqual([
      ["class-w-kindergarten", null],
      ["class-w-prep-ii", "A"],
      ["class-w-prep-ii", "B"],
      ["class-12", null],
    ]);
    expect(reading.classes.map((c) => [c.id, c.placedBy, c.spellings])).toEqual([
      ["class-w-kindergarten", "chosen", ["Kindergarten"]],
      ["class-w-prep-ii", "chosen", ["Prep-II", "PREP II"]],
      ["class-12", "chosen", ["Senior most"]],
    ]);
  });

  it("asks for a short name where a Class's name is too long to start a Section's label", () => {
    const rows = [
      ["Name", "Class", "Date of Admission"],
      ["Asha Rani", "Lower Kindergarten", "06/04/2026"],
    ];
    expect(read(rows).problems).toEqual([{ row: 2, kind: "classShortName", words: "Lower Kindergarten" }]);
    const fixed = read(rows, { classes: new Map<string, ClassChoice>([["lower kindergarten", { kind: "named", level: -1, shortName: "LKG" }]]) });
    expect(fixed.problems).toEqual([]);
    expect(fixed.records.classes).toEqual([{ id: "class-w-lower-kindergarten", name: "Lower Kindergarten", short_name: "LKG", level: -1, order: 1 }]);
  });

  it("names two Classes that would get the same short name, since a school's Classes each have their own", () => {
    const reading = read(
      [
        ["Name", "Class", "Date of Admission"],
        ["Asha Rani", "Kindergarten", "06/04/2026"],
        ["Ravi Kumar", "LKG", "06/04/2026"],
      ],
      { classes: new Map<string, ClassChoice>([["kindergarten", { kind: "named", level: -1, shortName: "lkg" }]]) },
    );
    expect(reading.problems).toEqual([
      { row: 2, kind: "sameClassName", words: "lkg" },
      { row: 3, kind: "sameClassName", words: "LKG" },
    ]);
    expect(reading.records.classes).toEqual([]);
  });

  it("writes Class names the way most of the list does, with the school's own word for Class", () => {
    const roman = read([
      ["Name", "Class", "Date of Admission"],
      ["Asha Rani", "Grade VIII", "06/04/2026"],
      ["Ravi Kumar", "Grade IX", "06/04/2026"],
      ["Gopal Das", "8", "06/04/2026"],
    ]);
    expect(roman.records.classes.map((c) => [c.id, c.name, c.short_name])).toEqual([
      ["class-8", "Grade VIII", "VIII"],
      ["class-9", "Grade IX", "IX"],
    ]);
    expect(roman.classes[0]).toMatchObject({ spellings: ["VIII", "8"], placedBy: "numeral", rows: [2, 4], sections: [null] });
    const numbers = read(
      [
        ["Name", "Class", "Date of Admission"],
        ["Asha Rani", "8-A", "06/04/2026"],
        ["Ravi Kumar", "9-A", "06/04/2026"],
      ],
      { classWord: "Standard" },
    );
    expect(numbers.records.classes.map((c) => [c.name, c.short_name])).toEqual([
      ["Standard 8", "8"],
      ["Standard 9", "9"],
    ]);
  });

  it("does not place a child with no Section in a Class whose other rows name theirs", () => {
    const reading = read([
      ["Name", "Class", "Section", "Date of Admission"],
      ["Asha Rani", "8", "A", "06/04/2026"],
      ["Ravi Kumar", "8", "", "06/04/2026"],
      ["Gopal Das", "9", "", "06/04/2026"],
    ]);
    expect(reading.problems).toEqual([{ row: 3, kind: "noSection" }]);
    expect(reading.records.sections).toEqual([
      { id: "class-8/a", session: "2026-27", class: "class-8", name: "A" },
      { id: "class-9/-", session: "2026-27", class: "class-9", name: null },
    ]);
  });
});

describe("readStudentList", () => {
  const reading = read(LIST);

  it("reads each child's row, leaving out the title, the repeated headings and the empty rows", () => {
    expect(reading.problems).toEqual([]);
    expect(reading.children.map((c) => [c.row, c.id, c.name, c.classId, c.sectionId])).toEqual([
      [4, "GV/2019/014", "Aarav Sharma", "class-8", "class-8/b"],
      [5, "GV/2021/101", "Diya Sharma", "class-5", "class-5/a"],
      [6, "GV/2026/007", "Kabir Khan", "class-8", "class-8/b"],
      [8, "GV/2026/008", "Meera Nair", "class-0", "class-0/rose"],
      [9, "GV/2024/050", "Rohan Das", "class-8", "class-8/a"],
    ]);
    expect(reading.cutShort).toBe(false);
  });

  it("gives the Classes and Sections the list holds, youngest first", () => {
    expect(reading.records.classes).toEqual([
      { id: "class-0", name: "U.K.G.", short_name: "U.K.G.", level: 0, order: 1 },
      { id: "class-5", name: "Class V", short_name: "V", level: 5, order: 2 },
      { id: "class-8", name: "Class VIII", short_name: "VIII", level: 8, order: 3 },
    ]);
    expect(reading.records.sections).toEqual([
      { id: "class-0/rose", session: "2026-27", class: "class-0", name: "Rose" },
      { id: "class-5/a", session: "2026-27", class: "class-5", name: "A" },
      { id: "class-8/b", session: "2026-27", class: "class-8", name: "B" },
      { id: "class-8/a", session: "2026-27", class: "class-8", name: "A" },
    ]);
    expect(reading.classes.map((c) => [c.id, c.spellings, c.placedBy, c.sections, c.rows])).toEqual([
      ["class-0", ["U.K.G."], "name", ["Rose"], [8]],
      ["class-5", ["V"], "numeral", ["A"], [5]],
      ["class-8", ["VIII", "8th"], "numeral", ["B", "A"], [4, 6, 9]],
    ]);
  });

  it("writes each child with the days as dates, and a place from the later of the admission day and the session's first day", () => {
    // Aarav, Diya and Rohan were admitted before this session and the list names no Class they joined, so the Class they are in
    // now is marked as Rahat's own filling-in, which a certificate leaves empty (#1895, option B, the coordinator's choice of 26 December 2026).
    expect(reading.records.children).toEqual([
      { id: "GV/2019/014", full_name: "Aarav Sharma", admission_no: "GV/2019/014", date_of_birth: "2013-05-12", father_name: "Mr. Rajesh Sharma", mother_name: "Mrs. Neha Sharma", admitted_on: "2019-04-01", class_on_admission: "class-8", class_on_admission_filled_in: true },
      { id: "GV/2021/101", full_name: "Diya Sharma", admission_no: "GV/2021/101", date_of_birth: "2016-09-03", father_name: "Mr. Rajesh Sharma", mother_name: "Mrs. Neha Sharma", admitted_on: "2021-04-05", class_on_admission: "class-5", class_on_admission_filled_in: true },
      { id: "GV/2026/007", full_name: "Kabir Khan", admission_no: "GV/2026/007", date_of_birth: "2013-11-30", father_name: "Imran Khan", admitted_on: "2026-04-06", class_on_admission: "class-8" },
      { id: "GV/2026/008", full_name: "Meera Nair", admission_no: "GV/2026/008", date_of_birth: "2021-01-01", mother_name: "Lakshmi Nair", admitted_on: "2026-04-06", class_on_admission: "class-0" },
      { id: "GV/2024/050", full_name: "Rohan Das", admission_no: "GV/2024/050", father_name: "Sunil Das", mother_name: "Rina Das", admitted_on: "2024-07-10", class_on_admission: "class-8", class_on_admission_filled_in: true },
    ]);
    expect(reading.records.places).toEqual([
      { id: "place/GV/2019/014", child: "GV/2019/014", section: "class-8/b", from: "2026-04-01", roll_no: "1" },
      { id: "place/GV/2021/101", child: "GV/2021/101", section: "class-5/a", from: "2026-04-01", roll_no: "14" },
      { id: "place/GV/2026/007", child: "GV/2026/007", section: "class-8/b", from: "2026-04-06", roll_no: "2" },
      { id: "place/GV/2026/008", child: "GV/2026/008", section: "class-0/rose", from: "2026-04-06" },
      { id: "place/GV/2024/050", child: "GV/2024/050", section: "class-8/a", from: "2026-04-01" },
    ]);
  });

  it("gives a brother and sister one parent record only where the name and a phone or email both match", () => {
    expect(reading.records.guardians).toEqual([
      // The father's name and phone match on both rows: one record.
      { id: "father/GV/2019/014", full_name: "Mr. Rajesh Sharma", phone: "9810000001" },
      { id: "mother/GV/2019/014", full_name: "Mrs. Neha Sharma", phone: "9810000002" },
      // The mother's name matches and nothing else does: her own record, never joined by a name.
      { id: "mother/GV/2021/101", full_name: "Mrs. Neha Sharma" },
      { id: "father/GV/2026/007", full_name: "Imran Khan", email: "imran@example.test" },
      { id: "mother/GV/2026/008", full_name: "Lakshmi Nair", phone: "9810000004" },
      { id: "father/GV/2024/050", full_name: "Sunil Das", phone: "9810000005" },
      { id: "mother/GV/2024/050", full_name: "Rina Das", phone: "9810000006" },
    ]);
    expect(reading.records.guardian_links).toEqual([
      { id: "father/GV/2019/014>GV/2019/014", child: "GV/2019/014", guardian: "father/GV/2019/014", relation: "father" },
      { id: "mother/GV/2019/014>GV/2019/014", child: "GV/2019/014", guardian: "mother/GV/2019/014", relation: "mother" },
      { id: "father/GV/2019/014>GV/2021/101", child: "GV/2021/101", guardian: "father/GV/2019/014", relation: "father" },
      { id: "mother/GV/2021/101>GV/2021/101", child: "GV/2021/101", guardian: "mother/GV/2021/101", relation: "mother" },
      // The only parent the row names is the one the school calls first.
      { id: "father/GV/2026/007>GV/2026/007", child: "GV/2026/007", guardian: "father/GV/2026/007", relation: "father", primary_contact: true },
      { id: "mother/GV/2026/008>GV/2026/008", child: "GV/2026/008", guardian: "mother/GV/2026/008", relation: "mother", primary_contact: true },
      { id: "father/GV/2024/050>GV/2024/050", child: "GV/2024/050", guardian: "father/GV/2024/050", relation: "father" },
      { id: "mother/GV/2024/050>GV/2024/050", child: "GV/2024/050", guardian: "mother/GV/2024/050", relation: "mother" },
    ]);
  });

  it("lists everything it wrote that the list does not say, for the Rahat team to read once", () => {
    expect(reading.notes).toEqual([
      // Admitted in earlier years, and the list does not say into which Class.
      { kind: "classOnAdmission", rows: [4, 5, 9] },
      // An email the list does not say whose it is, in a row with two parents: left off.
      { kind: "contactOfWhom", what: "email", rows: [9] },
      { kind: "sameParent", name: "Mr. Rajesh Sharma", rows: [4, 5] },
    ]);
  });

  it("gives the rows that fit as import records the loader's own check passes, each naming records the reading holds", () => {
    const { records } = reading;
    for (const [kind, list] of Object.entries(records)) {
      for (const record of list) expect(checkRecord(kind, record), `${kind} ${record.id}`).toEqual([]);
      expect(new Set(list.map((r) => r.id)).size, kind).toBe(list.length);
    }
    const ids = (list: { id: string }[]) => new Set(list.map((r) => r.id));
    for (const s of records.sections) expect(ids(records.classes).has(s.class)).toBe(true);
    for (const c of records.children) expect(ids(records.classes).has(c.class_on_admission)).toBe(true);
    for (const p of records.places) {
      expect(ids(records.children).has(p.child)).toBe(true);
      expect(ids(records.sections).has(p.section)).toBe(true);
    }
    for (const l of records.guardian_links) {
      expect(ids(records.children).has(l.child)).toBe(true);
      expect(ids(records.guardians).has(l.guardian)).toBe(true);
    }
    // No link is marked confirmed: that is the school's to say, or the parent's once they sign in.
    expect(records.guardian_links.some((l) => "confirmed" in l)).toBe(false);
  });
});

describe("readStudentList, what it never makes up", () => {
  it("does not invent an admission day: the row does not fit until the Rahat team names one, and each child it was used for is listed", () => {
    const rows = [
      ["Name", "Class", "Date of Admission"],
      ["Asha Rani", "8", ""],
      ["Ravi Kumar", "8", "06/04/2026"],
      ["Gopal Das", "8", "31/02/2026"],
    ];
    const without = read(rows);
    expect(without.problems).toEqual([
      { row: 2, kind: "noAdmissionDay" },
      { row: 4, kind: "day", heading: "Date of Admission", words: "31/02/2026" },
    ]);
    expect(without.records.children.map((c) => c.full_name)).toEqual(["Ravi Kumar"]);

    const named = read(rows, { admittedOn: "2026-04-01" });
    // A day the list gives and Rahat cannot read is never replaced by the named day.
    expect(named.problems).toEqual([{ row: 4, kind: "day", heading: "Date of Admission", words: "31/02/2026" }]);
    expect(named.records.children.map((c) => [c.full_name, c.admitted_on])).toEqual([
      ["Asha Rani", "2026-04-01"],
      ["Ravi Kumar", "2026-04-06"],
    ]);
    expect(named.children.map((c) => c.admittedOnFrom)).toEqual(["chosen", "list", null]);
    // Asha's day is the Rahat team's, and so is her Class: nothing says when she joined, so a certificate asks for both (#1895).
    // Ravi's day is the list's own, in this session, so the Class he is in is the Class he joined.
    expect(named.records.children.map((c) => [c.full_name, c.admitted_on_filled_in ?? false, c.class_on_admission_filled_in ?? false])).toEqual([
      ["Asha Rani", true, true],
      ["Ravi Kumar", false, false],
    ]);
    expect(named.notes).toEqual([
      { kind: "admittedOnChosen", rows: [2] },
      // The list has no column for a parent, and says so for every child it wrote.
      { kind: "noParent", rows: [2, 3] },
    ]);
    // A named day that is not a day is no day.
    expect(read(rows, { admittedOn: "1 April" }).problems).toContainEqual({ row: 2, kind: "noAdmissionDay" });
  });

  it("marks Kabir's day and Class as Rahat's own when a school made in Rahat on 10 March 2027 loads a list with no admission days, naming 1 April 2027, the session's first day (#1895)", () => {
    // Kabir was admitted in 2019, but the list says neither when nor into which Class. The named day falls in the session, yet it is
    // the Rahat team's, so the Class he is in now is no evidence of the Class he joined: both are marked, and his certificate asks for both.
    const reading = read(
      [
        ["Name", "Class", "Section"],
        ["Kabir Khan", "7", "A"],
      ],
      { session: { id: "2027-28", startsOn: "2027-04-01" }, admittedOn: "2027-04-01" },
    );
    expect(reading.problems).toEqual([]);
    expect(reading.records.children.map((c) => [c.full_name, c.admitted_on, c.admitted_on_filled_in ?? false, c.class_on_admission_filled_in ?? false])).toEqual([
      ["Kabir Khan", "2027-04-01", true, true],
    ]);
  });

  it("writes the Class a child first joined only where the list says it, and lists the others admitted before this session", () => {
    const reading = read([
      ["Name", "Class", "Date of Admission", "Class admitted in"],
      ["Asha Rani", "8", "02/04/2020", "Class II"],
      ["Ravi Kumar", "8", "02/04/2020", ""],
      ["Gopal Das", "8", "06/04/2026", ""],
      ["Mala Roy", "8", "02/04/2020", "Junior"],
    ]);
    expect(reading.problems).toEqual([{ row: 5, kind: "class", heading: "Class admitted in", words: "Junior" }]);
    expect(reading.records.children.map((c) => [c.full_name, c.class_on_admission])).toEqual([
      ["Asha Rani", "class-2"],
      ["Ravi Kumar", "class-8"],
      ["Gopal Das", "class-8"],
    ]);
    // Only Ravi's Class is Rahat's guess, and it is marked so a certificate leaves it empty (#1895); no day is.
    expect(reading.records.children.map((c) => [c.full_name, c.admitted_on_filled_in ?? false, c.class_on_admission_filled_in ?? false])).toEqual([
      ["Asha Rani", false, false],
      ["Ravi Kumar", false, true],
      ["Gopal Das", false, false],
    ]);
    // Class II holds no child of this list today, and is still a Class of the school.
    expect(reading.records.classes.map((c) => c.id)).toEqual(["class-2", "class-8"]);
    expect(reading.records.sections.map((s) => s.id)).toEqual(["class-8/-"]);
    expect(reading.notes).toEqual([
      { kind: "classOnAdmission", rows: [3] },
      { kind: "noParent", rows: [2, 3, 4] },
    ]);
  });

  it("gives a phone or an email that does not say whose it is to the one parent the row names, and to nobody where it names two or none", () => {
    const reading = read([
      ["Name", "Class", "Date of Admission", "Father's Name", "Mother's Name", "Mobile No.", "Email"],
      ["Asha Rani", "8", "06/04/2026", "Mohan Lal", "", "9810000001", "mohan@example.test"],
      ["Ravi Kumar", "8", "06/04/2026", "Suresh Kumar", "Anita Kumar", "9810000002", ""],
      ["Gopal Das", "8", "06/04/2026", "", "", "9810000003", "das@example.test"],
    ]);
    expect(reading.problems).toEqual([]);
    expect(reading.records.guardians).toEqual([
      { id: "father/row-2", full_name: "Mohan Lal", phone: "9810000001", email: "mohan@example.test" },
      { id: "father/row-3", full_name: "Suresh Kumar" },
      { id: "mother/row-3", full_name: "Anita Kumar" },
    ]);
    expect(reading.notes).toEqual([
      { kind: "contactOfWhom", what: "phone", rows: [3, 4] },
      { kind: "contactOfWhom", what: "email", rows: [4] },
      { kind: "noParent", rows: [4] },
    ]);
    expect(reading.records.guardian_links.filter((l) => l.primary_contact).map((l) => l.child)).toEqual(["row-2"]);
  });

  it("leaves off a contact for a parent the row does not name", () => {
    const reading = read([
      ["Name", "Class", "Date of Admission", "Father's Name", "Father's Mobile", "Mother's Name", "Mother's Mobile"],
      ["Asha Rani", "8", "06/04/2026", "Mohan Lal", "9810000001", "", "9810000002"],
    ]);
    expect(reading.records.guardians).toEqual([{ id: "father/row-2", full_name: "Mohan Lal", phone: "9810000001" }]);
    expect(reading.notes).toEqual([{ kind: "contactNoName", who: "mother", rows: [2] }]);
  });

  it("never joins two families by a parent's name, and says where two children may be one family", () => {
    const reading = read([
      ["Name", "Class", "Date of Admission", "Father's Name", "Father's Mobile", "Mother's Name"],
      ["Asha Kumar", "8", "06/04/2026", "Suresh Kumar", "9810000001", "Anita Kumar"],
      ["Ravi Kumar", "5", "06/04/2026", "Suresh Kumar", "9810000009", "Anita Kumar"],
      ["Gopal Kumar", "3", "06/04/2026", "SURESH  KUMAR", "98100-00001", "Sunita Kumar"],
    ]);
    expect(reading.records.guardians.map((g) => [g.id, g.phone])).toEqual([
      ["father/row-2", "9810000001"],
      ["mother/row-2", undefined],
      ["father/row-3", "9810000009"],
      ["mother/row-3", undefined],
      ["mother/row-4", undefined],
    ]);
    expect(reading.records.guardian_links.filter((l) => l.guardian === "father/row-2").map((l) => l.child)).toEqual(["row-2", "row-4"]);
    expect(reading.notes).toEqual([
      { kind: "sameParent", name: "Suresh Kumar", rows: [2, 4] },
      // Rows 2 and 3 name the same father and mother, with no phone or email to join them by.
      { kind: "maybeSiblings", rows: [2, 3] },
    ]);
  });

  it("keeps two records where the same name has one phone and two emails, and notes an email two people share", () => {
    const reading = read([
      ["Name", "Class", "Date of Admission", "Father's Name", "Father's Mobile", "Father's Email", "Mother's Name", "Mother's Email"],
      ["Asha Kumar", "8", "06/04/2026", "Suresh Kumar", "9810000001", "suresh@example.test", "Anita Kumar", "suresh@example.test"],
      ["Ravi Kumar", "5", "06/04/2026", "Suresh Kumar", "9810000001", "other@example.test", "", ""],
      ["Gopal Kumar", "3", "06/04/2026", "Suresh Kumar", "", "suresh@example.test", "", ""],
    ]);
    expect(reading.records.guardians).toEqual([
      { id: "father/row-2", full_name: "Suresh Kumar", phone: "9810000001", email: "suresh@example.test" },
      { id: "mother/row-2", full_name: "Anita Kumar", email: "suresh@example.test" },
      // The same name and phone with another email: Rahat does not pick one, so this is a record of its own.
      { id: "father/row-3", full_name: "Suresh Kumar", phone: "9810000001", email: "other@example.test" },
    ]);
    expect(reading.records.guardian_links.map((l) => [l.child, l.guardian])).toEqual([
      ["row-2", "father/row-2"],
      ["row-2", "mother/row-2"],
      ["row-3", "father/row-3"],
      ["row-4", "father/row-2"],
    ]);
    expect(reading.notes).toEqual([
      { kind: "sameParent", name: "Suresh Kumar", rows: [2, 4] },
      { kind: "sameEmail", rows: [2, 4] },
    ]);
  });

  it("reads a guardian with their relation, and a guardian column that names the father again as the father", () => {
    const reading = read([
      ["Name", "Class", "Date of Admission", "Father's Name", "Guardian's Name", "Relation", "Guardian's Mobile"],
      ["Asha Rani", "8", "06/04/2026", "", "Kamla Devi", "Grandmother", "9810000001"],
      ["Ravi Kumar", "8", "06/04/2026", "Suresh Kumar", "suresh kumar", "Father", "9810000002"],
      ["Gopal Das", "8", "06/04/2026", "", "Hari Das", "", ""],
    ]);
    expect(reading.problems).toEqual([]);
    expect(reading.records.guardians).toEqual([
      { id: "guardian/row-2", full_name: "Kamla Devi", phone: "9810000001" },
      { id: "father/row-3", full_name: "Suresh Kumar", phone: "9810000002" },
      { id: "guardian/row-4", full_name: "Hari Das" },
    ]);
    expect(reading.records.guardian_links.map((l) => [l.child, l.relation, l.primary_contact])).toEqual([
      ["row-2", "grandmother", true],
      ["row-3", "father", true],
      ["row-4", "guardian", true],
    ]);
    // A guardian is not written as the child's father or mother.
    expect(reading.records.children[0]).not.toHaveProperty("father_name");
  });

  it("notes another phone for a parent the guardian column names again, and keeps the parent's own", () => {
    const reading = read([
      ["Name", "Class", "Date of Admission", "Father's Name", "Father's Mobile", "Guardian's Name", "Guardian's Mobile"],
      ["Asha Rani", "8", "06/04/2026", "Mohan Lal", "9810000001", "Mohan Lal", "9810000009"],
      ["Ravi Kumar", "8", "06/04/2026", "Suresh Kumar", "9810000002", "Suresh Kumar", "9810000002"],
    ]);
    expect(reading.records.guardians).toEqual([
      { id: "father/row-2", full_name: "Mohan Lal", phone: "9810000001" },
      { id: "father/row-3", full_name: "Suresh Kumar", phone: "9810000002" },
    ]);
    expect(reading.notes).toEqual([{ kind: "secondContact", what: "phone", rows: [2] }]);
  });
});

describe("readStudentList, other lists", () => {
  it("reads a list kept Section by Section, each under its own heading, and a sheet that is one Section's", () => {
    const reading = read([
      ["S.No.", "Name of Student", "Father's Name", "Date of Admission"],
      ["Class VIII-B (2026-27)", "", "", ""],
      ["1", "Asha Rani", "Mohan Lal", "06/04/2026"],
      ["2", "Ravi Kumar", "Suresh Kumar", "06/04/2026"],
      ["Total", "2", "", ""],
      ["", "LKG A", "", ""],
      ["1", "Gopal Das", "Hari Das", "06/04/2026"],
    ]);
    expect(reading.problems).toEqual([]);
    expect(reading.notes.filter((n) => n.kind === "group" || n.kind === "total")).toEqual([
      { kind: "group", row: 2, words: "Class VIII-B" },
      { kind: "total", row: 5, words: "Total" },
      { kind: "group", row: 6, words: "LKG A" },
    ]);
    expect(reading.children.map((c) => [c.name, c.sectionId, c.classWords])).toEqual([
      ["Asha Rani", "class-8/b", "Class VIII-B"],
      ["Ravi Kumar", "class-8/b", "Class VIII-B"],
      ["Gopal Das", "class-m1/a", "LKG A"],
    ]);

    const sheet = read(
      [
        ["Roll No.", "Name", "Date of Admission"],
        ["1", "Asha Rani", "06/04/2026"],
      ],
      { under: "IX-C" },
    );
    expect(sheet.records.places).toEqual([{ id: "place/row-2", child: "row-2", section: "class-9/c", from: "2026-04-06", roll_no: "1" }]);
  });

  it("takes a row's own Section under a heading that names only the Class, and a surname that is also a footer's word", () => {
    const reading = read([
      ["Name", "Section", "Date of Admission"],
      ["Std. IX", "", ""],
      ["Date Shubham Anil", "A", "06/04/2026"],
      ["Page Asha", "IX-B", "06/04/2026"],
    ]);
    expect(reading.problems).toEqual([]);
    expect(reading.children.map((c) => [c.name, c.sectionId])).toEqual([
      ["Date Shubham Anil", "class-9/a"],
      ["Page Asha", "class-9/b"],
    ]);
    expect(reading.records.classes).toEqual([{ id: "class-9", name: "Standard IX", short_name: "IX", level: 9, order: 1 }]);
  });

  it("never makes a child of a footer, a total or a lone cell, and does not place the rows under a lone cell in the Section above it", () => {
    const reading = read(
      [
        ["S.No.", "Name of Student", "Father's Name"],
        ["Class VIII-B", "", ""],
        ["1", "Asha Rani", "Mohan Lal"],
        ["", "Class Teacher: Mrs. Sharma", ""],
        ["", "Prepared by", "Head Clerk"],
        ["Class Teacher", "Mrs. Sunita Rao", ""],
        ["Principal", "Dr Anil Mehta", ""],
        ["Checked by:", "Ravi Kumar", "Suresh Kumar"],
        ["No. of Girls", "1", ""],
        ["Class VIII-B", "", ""],
        ["", "Nur Jahan", ""],
        ["2", "Ravi Kumar", "Suresh Kumar"],
        ["8th Rose", "", ""],
        ["3", "Gopal Das", "Hari Das"],
        ["45", "", ""],
        ["4", "Mala Roy", "Bimal Roy"],
      ],
      { admittedOn: "2026-04-01" },
    );
    expect(reading.notes.filter((n) => n.kind === "group" || n.kind === "total")).toEqual([
      { kind: "group", row: 2, words: "Class VIII-B" },
      { kind: "total", row: 9, words: "No. of Girls" },
      { kind: "group", row: 10, words: "Class VIII-B" },
    ]);
    expect(reading.problems).toEqual([
      { row: 4, kind: "notAChild", words: "Class Teacher: Mrs. Sharma" },
      // A footer's words in the first cell or the name cell, or a cell that ends in a colon, with a name beside them.
      { row: 5, kind: "notAChild", words: "Prepared by" },
      { row: 6, kind: "notAChild", words: "Class Teacher" },
      { row: 7, kind: "notAChild", words: "Principal" },
      { row: 8, kind: "notAChild", words: "Checked by:" },
      // A child with nothing but a name, or the next Section's heading ("Nur" is also how a list writes Nursery): Rahat cannot tell.
      { row: 11, kind: "notAChild", words: "Nur Jahan" },
      { row: 12, kind: "class", heading: "class", words: "Nur Jahan" },
      { row: 13, kind: "notAChild", words: "8th Rose" },
      { row: 14, kind: "class", heading: "class", words: "8th Rose" },
      // A lone number that is no Class's (a page, a count) names nothing and ends nothing: the row under it still carries "8th Rose".
      { row: 15, kind: "notAChild", words: "45" },
      { row: 16, kind: "class", heading: "class", words: "8th Rose" },
    ]);
    // The rows under a lone cell carry its words, for the Rahat team to say which Class they are, or to correct the sheet.
    expect(reading.unread).toEqual([
      { words: "Nur Jahan", key: "nur jahan", rows: [12] },
      { words: "8th Rose", key: "8th rose", rows: [14, 16] },
    ]);
    expect(reading.records.children.map((c) => c.full_name)).toEqual(["Asha Rani"]);
  });

  it("does not place the children under a heading it cannot read in the Section of the heading before it", () => {
    const rows = [
      ["S.No.", "Name of Student", "Date of Admission"],
      ["Nursery A", "", ""],
      ["1", "Asha Rani", "06/04/2026"],
      ["KG A", "", ""],
      ["1", "Ravi Kumar", "06/04/2026"],
      ["Class Prep-II B", "", ""],
      ["1", "Gopal Das", "06/04/2026"],
      ["Class:", "IX-A", ""],
      ["1", "Mala Roy", "06/04/2026"],
      ["Std", "Senior", "Sec", "C"],
      ["1", "Hari Om", "06/04/2026"],
    ];
    const reading = read(rows);
    expect(reading.children.map((c) => [c.name, c.sectionId])).toEqual([
      ["Asha Rani", "class-m2/a"],
      ["Ravi Kumar", null],
      ["Gopal Das", null],
      ["Mala Roy", "class-9/a"],
      ["Hari Om", null],
    ]);
    expect(reading.problems).toEqual([
      { row: 4, kind: "notAChild", words: "KG A" },
      { row: 5, kind: "class", heading: "class", words: "KG A" },
      { row: 7, kind: "class", heading: "class", words: "Class Prep-II B" },
      // A heading kept in several cells that Rahat cannot read is named, so its row is never left out in silence.
      { row: 10, kind: "notAChild", words: "Std Senior C" },
      { row: 11, kind: "class", heading: "class", words: "Std Senior C" },
    ]);
    expect(reading.unread).toEqual([
      { words: "KG A", key: "kg a", rows: [5] },
      { words: "Class Prep-II B", key: "prep ii b", rows: [7] },
      { words: "Std Senior C", key: "senior c", rows: [11] },
    ]);
    // Once the Rahat team says which Class each is, every heading is read and every child placed.
    const placed = read(rows, {
      classes: new Map<string, ClassChoice>([
        ["kg", { kind: "named", level: -1 }],
        ["prep ii", { kind: "named", level: 0 }],
        ["senior", { kind: "numbered", level: 12 }],
      ]),
    });
    expect(placed.problems).toEqual([]);
    expect(placed.children.map((c) => c.sectionId)).toEqual(["class-m2/a", "class-w-kg/a", "class-w-prep-ii/b", "class-9/a", "class-12/c"]);
  });

  it("does not choose between the Section a heading names and another the row names", () => {
    const reading = read([
      ["S.No.", "Name", "Section", "Date of Admission"],
      ["Class VIII-B", "", "", ""],
      ["1", "Asha Rani", "B", "06/04/2026"],
      ["2", "Ravi Kumar", "C", "06/04/2026"],
      ["3", "Gopal Das", "", "06/04/2026"],
    ]);
    expect(reading.problems).toEqual([{ row: 4, kind: "twoSections", words: "Class VIII-B", section: "C" }]);
    expect(reading.records.sections.map((s) => s.id)).toEqual(["class-8/b"]);
  });

  it("reads the Class and Section a sheet is for from its title or from the Rahat team, without the session's years", () => {
    const titled = read([
      ["Green Valley Public School"],
      ["Class X-A Session 2026-27"],
      ["Roll No.", "Name", "Date of Admission"],
      ["1", "Asha Rani", "06/04/2026"],
      // The second page: the title and the headings again.
      ["Green Valley Public School"],
      ["Roll No.", "Name", "Date of Admission"],
      ["2", "Ravi Kumar", "06/04/2026"],
    ]);
    expect(titled.problems).toEqual([]);
    expect(titled.notes.filter((n) => n.kind === "group")).toEqual([{ kind: "group", row: 2, words: "Class X-A" }]);
    expect(titled.records.sections).toEqual([{ id: "class-10/a", session: "2026-27", class: "class-10", name: "A" }]);
    expect(titled.records.places.map((p) => p.section)).toEqual(["class-10/a", "class-10/a"]);

    const named = read(
      [
        ["Roll No.", "Name", "Date of Admission"],
        ["1", "Asha Rani", "06/04/2026"],
      ],
      { under: "Class VIII-B (2026-27)" },
    );
    expect(named.records.sections).toEqual([{ id: "class-8/b", session: "2026-27", class: "class-8", name: "B" }]);
  });

  it("reads a row whose first cell is a word a total starts with as a child, where the row holds a child", () => {
    const reading = read([
      ["Category", "Name", "Class", "Date of Admission"],
      ["Girls", "Asha Rani", "VIII-B", "06/04/2026"],
      ["Total", "1", "", ""],
    ]);
    expect(reading.records.children.map((c) => c.full_name)).toEqual(["Asha Rani"]);
    expect(reading.notes.filter((n) => n.kind === "total")).toEqual([{ kind: "total", row: 3, words: "Total" }]);
  });

  it("joins a name kept in parts, and gives a row its own id when the list has no admission numbers", () => {
    const reading = read([
      ["First Name", "Middle Name", "Surname", "Class", "Date of Admission"],
      ["Asha", "", "Rani", "8", "06/04/2026"],
      ["Ravi", "Kumar", "Singh", "8", "06/04/2026"],
    ]);
    expect(reading.records.children.map((c) => [c.id, c.full_name])).toEqual([
      ["row-2", "Asha Rani"],
      ["row-3", "Ravi Kumar Singh"],
    ]);
    expect(reading.records.children[0]).not.toHaveProperty("admission_no");
  });

  it("names every row that does not fit, with why", () => {
    const long = "A".repeat(81);
    const reading = read([
      ["Adm. No.", "Name", "Class", "Section", "Roll No.", "D.O.B.", "Date of Admission", "Father's Name", "Father's Mobile", "Father's Email", "Guardian's Name", "Relation"],
      ["101", "", "8", "A", "", "", "06/04/2026", "", "", "", "", ""],
      ["102", long, "8", "A", "", "", "06/04/2026", "", "", "", "", ""],
      ["103", "Total 3", "8", "A", "", "", "06/04/2026", "", "", "", "", ""],
      ["104", "Asha Rani", "", "A", "", "", "06/04/2026", "", "", "", "", ""],
      ["105", "Ravi Kumar", "8", "An unusually long Section name", "", "", "06/04/2026", "", "", "", "", ""],
      ["106", "Gopal Das", "8", "A", "", "12.13.2013", "06/04/2026", "", "", "", "", ""],
      ["107", "Mala Roy", "8", "A", "", "07/04/2026", "06/04/2026", "", "", "", "", ""],
      ["A".repeat(33), "Hari Om", "8", "A", "", "", "06/04/2026", "", "", "", "", ""],
      ["109", "Sita Ram", "8", "A", "12345678901234567", "", "06/04/2026", "", "", "", "", ""],
      ["110", "Gita Bai", "8", "A", "", "", "06/04/2026", long, "", "", "", ""],
      ["111", "Ram Lal", "8", "A", "", "", "06/04/2026", "Mohan Lal", "98100", "mohan@", "", ""],
      ["112", "Sham Lal", "8", "A", "", "", "06/04/2026", "", "", "", "Kamla Devi", "A".repeat(41)],
      ["gv 113", "Tara Devi", "8", "A", "", "", "06/04/2026", "", "", "", "", ""],
      ["GV  113", "Uma Devi", "8", "A", "", "", "06/04/2026", "", "", "", "", ""],
      ["114", "Vani Rao", "8", "A", "", "", "06/04/2026", "", "", "", "", ""],
    ]);
    expect(reading.problems).toEqual([
      { row: 2, kind: "noName" },
      { row: 3, kind: "longName", words: "A".repeat(80) },
      { row: 4, kind: "name", words: "Total 3" },
      { row: 5, kind: "noClass" },
      { row: 6, kind: "longSection", words: "An unusually long Se" },
      { row: 7, kind: "day", heading: "D.O.B.", words: "12.13.2013" },
      { row: 8, kind: "bornAfterAdmission" },
      { row: 9, kind: "longAdmissionNo", words: "A".repeat(32) },
      { row: 10, kind: "longRollNo", words: "1234567890123456" },
      { row: 11, kind: "longParentName", who: "father", words: "A".repeat(80) },
      { row: 12, kind: "phone", heading: "Father's Mobile", words: "98100" },
      { row: 12, kind: "email", heading: "Father's Email", words: "mohan@" },
      { row: 13, kind: "longRelation", words: "a".repeat(40) },
      // An admission number is compared as the database compares it: whatever its case or its spaces.
      { row: 14, kind: "sameAdmissionNo", admissionNo: "GV 113" },
      { row: 15, kind: "sameAdmissionNo", admissionNo: "GV 113" },
    ]);
    expect(reading.records.children.map((c) => c.full_name)).toEqual(["Vani Rao"]);
    // Only the Sections that hold a child that fits are written.
    expect(reading.records.sections.map((s) => s.id)).toEqual(["class-8/a"]);
  });

  it("notes the same name twice in one Section or with one date of birth, and keeps both children", () => {
    const reading = read([
      ["Name", "Class", "D.O.B.", "Date of Admission"],
      ["Asha Rani", "8-A", "", "06/04/2026"],
      ["ASHA RANI", "8-A", "", "06/04/2026"],
      ["Ravi Kumar", "8-A", "01/02/2013", "06/04/2026"],
      ["Ravi Kumar", "8-B", "01/02/2013", "06/04/2026"],
      ["Gopal Das", "8-A", "", "06/04/2026"],
      ["Gopal Das", "8-B", "", "06/04/2026"],
    ]);
    expect(reading.notes.filter((n) => n.kind === "sameName")).toEqual([
      { kind: "sameName", name: "Asha Rani", rows: [2, 3] },
      { kind: "sameName", name: "Ravi Kumar", rows: [4, 5] },
    ]);
    expect(reading.records.children).toHaveLength(6);
  });

  it("reads '-', a dash or 'NA' in a cell as nothing", () => {
    const reading = read([
      ["Adm. No.", "Name", "Class", "Section", "D.O.B.", "Date of Admission", "Father's Name", "Mobile"],
      ["-", "Asha Rani", "8", "N/A", "NA", "06/04/2026", "Nil", "—"],
    ]);
    expect(reading.problems).toEqual([]);
    expect(reading.records.children).toEqual([{ id: "row-2", full_name: "Asha Rani", admitted_on: "2026-04-06", class_on_admission: "class-8" }]);
    expect(reading.records.guardians).toEqual([]);
  });

  it("reads no more than STUDENT_LIST_MAX_ROWS rows, and says the list was cut short", () => {
    const rows = [["Name", "Class", "Date of Admission"], ...Array.from({ length: STUDENT_LIST_MAX_ROWS + 1 }, (_, i) => [`Child ${String.fromCharCode(65 + (i % 26))}`, "8", "06/04/2026"])];
    const reading = read(rows);
    expect(reading.children).toHaveLength(STUDENT_LIST_MAX_ROWS);
    expect(reading.cutShort).toBe(true);
    const padded = read([["Name", "Class", "Date of Admission"], ...rows.slice(1, STUDENT_LIST_MAX_ROWS + 1), ["", "", ""]]);
    expect(padded.cutShort).toBe(false);
  });
});

describe("readStudentList, a Section only from words that name it", () => {
  const H = ["S.No", "Adm No", "Student Name", "DOB", "Date of Admission", "Father's Name", "Mobile No."];
  const child = (n: number, name: string) => [String(n), `GV/0${50 + n}`, name, "12/05/2013", "06/04/2026", "", ""];
  /** A list of two Sections, the second under this heading row: where its two children are placed. */
  const under = (heading: string[], classes?: Map<string, ClassChoice>) => {
    const reading = read([H, ["Class VIII-B"], child(1, "Asha Rani"), heading, child(5, "Ravi Kumar"), child(6, "Gopal Das")], { classes });
    return { sections: reading.children.map((c) => c.sectionId), problems: reading.problems.map((p) => [p.row, p.kind]), unread: reading.unread };
  };

  it("reads a heading kept across cells, and only the cells that name the Class and the Section", () => {
    for (const heading of [
      ["Class : IX", "", "", "Section : A"],
      ["Class IX", "Section A"],
      ["Class:", "IX", "Section:", "A"],
      ["Class IX-A", "Strength: 42"],
      ["Class IX-A", "Class Teacher: Mrs Rao"],
      ["Class:", "IX-A", "Class Teacher:", "Mrs. Rao"],
      ["Std. IX", "Sec. A", "Session 2026-27"],
      // A name alone beside the heading, in the name column, is its teacher's, not a child's.
      ["Class IX-A", "", "Mrs. Sunita Rao"],
    ]) {
      expect(under(heading), heading.join(" | ")).toEqual({ sections: ["class-8/b", "class-9/a", "class-9/a"], problems: [], unread: [] });
    }
    // A count beside the Class is not a Section's name.
    expect(under(["Class:", "IX", "Total Students:", "42"]).sections).toEqual(["class-8/b", "class-9/-", "class-9/-"]);
    // The Class's cell and the Section's cell name two Sections: Rahat does not choose.
    expect(under(["Class IX-A", "Section B"])).toEqual({
      sections: ["class-8/b", null, null],
      problems: [
        [4, "notAChild"],
        [5, "class"],
        [6, "class"],
      ],
      unread: [{ words: "Class IX-A B", key: "ix a b", rows: [5, 6] }],
    });
  });

  it("never leaves the children under a heading it cannot read in the Section above it, also where the heading is kept across cells", () => {
    const waits = {
      sections: ["class-8/b", null, null],
      problems: [
        [4, "notAChild"],
        [5, "class"],
        [6, "class"],
      ],
      unread: [{ words: "IX A", key: "ix a", rows: [5, 6] }],
    };
    expect(under(["IX", "A"])).toEqual(waits);
    expect(under(["", "IX", "", "A"])).toEqual(waits);
    // A day beside the words does not make the row a child's.
    expect(under(["IX", "", "", "", "01/04/2026", "A"])).toEqual({ ...waits, unread: [{ words: "IX 01/04/2026 A", key: "ix 01 04 2026 a", rows: [5, 6] }] });
    // A child's row that starts with "Class", in a list whose Class column Rahat was not told of, is never read as a heading.
    const untold = read([
      ["Cls", "Student Name", "Date of Admission"],
      ["Class VIII", "Asha Rani", "06/04/2026"],
      ["Class VIII", "Ravi Kumar", "06/04/2026"],
    ]);
    expect(untold.notes).toEqual([{ kind: "classColumn", heading: "Cls", rows: [2, 3] }]);
    expect(untold.problems).toEqual([
      { row: 2, kind: "noClass" },
      { row: 3, kind: "noClass" },
    ]);
    // The Rahat team says which Class the words are, and the heading is read with its Section.
    expect(under(["IX", "A"], new Map<string, ClassChoice>([["ix a", { kind: "numbered", level: 9 }]]))).toEqual({ sections: ["class-8/b", "class-9/a", "class-9/a"], problems: [], unread: [] });

    // A child's row with the name left out is still a child's row: it is named, and the Section carries on.
    const reading = read([H, ["Class VIII-B"], child(1, "Asha Rani"), ["2", "GV/099", "", "12/05/2013", "06/04/2026", "Hari Om", ""], child(5, "Ravi Kumar")]);
    expect(reading.problems).toEqual([{ row: 4, kind: "noName" }]);
    expect(reading.children.map((c) => c.sectionId)).toEqual(["class-8/b", "class-8/b", "class-8/b"]);
  });

  it("does not make a Section of a title's words", () => {
    for (const title of ["Class VIII-B Student List", "Class X Board Students", "Class I to XII Students", "Class I-XII", "Class 1-8", "Class X Students"]) {
      // Above the headings no child is placed by it; in the list itself it ends the Section above it, and the children under it wait.
      const reading = read([[title], H, child(1, "Asha Rani"), ["Class VIII-B"], child(2, "Ravi Kumar"), [title], child(3, "Gopal Das")]);
      expect(reading.problems, title).toEqual([
        { row: 3, kind: "noClass" },
        { row: 7, kind: "class", heading: "class", words: title },
      ]);
      expect(reading.records.sections.map((s) => s.id), title).toEqual(["class-8/b"]);
    }
    // A Section named by one plain word after the Class is still read.
    const science = read([["Class XI Science"], H, child(1, "Asha Rani")]);
    expect(science.records.sections.map((s) => [s.id, s.name])).toEqual([["class-11/science", "Science"]]);
    const ninth = read([["Class V-I"], H, child(1, "Asha Rani")]);
    expect(ninth.records.sections.map((s) => [s.id, s.name])).toEqual([["class-5/i", "I"]]);

    // Under such words in the list itself the children wait. An answer that names only the Class says nothing of the words after it,
    // so they still wait; an answer that names the Section too, or says there is none, places them.
    const rows = [H, ["Class VIII-B"], child(1, "Asha Rani"), ["Class X Board Students"], child(5, "Ravi Kumar")];
    const waiting = read(rows);
    expect(waiting.children.map((c) => c.sectionId)).toEqual(["class-8/b", null]);
    expect(waiting.unread).toEqual([{ words: "Class X Board Students", key: "x board students", rows: [5] }]);
    for (const key of ["x", "x board students"]) {
      const classOnly = read(rows, { classes: new Map<string, ClassChoice>([[key, { kind: "numbered", level: 10 }]]) });
      expect(classOnly.children.map((c) => c.sectionId), key).toEqual(["class-8/b", null]);
      expect(classOnly.unread, key).toEqual(waiting.unread);
    }
    const answered = (section: string | null) => read(rows, { classes: new Map<string, ClassChoice>([["x board students", { kind: "withSection", classWords: "X", section }]]) });
    expect(answered(null).problems).toEqual([]);
    expect(answered(null).records.sections.map((s) => [s.id, s.name])).toEqual([
      ["class-8/b", "B"],
      ["class-10/-", null],
    ]);
    expect(answered("Board").records.sections.map((s) => [s.id, s.name])).toEqual([
      ["class-8/b", "B"],
      ["class-10/board", "Board"],
    ]);
  });

  it("does not choose where a Section cell names another Class, and reads a Section cell that repeats the row's own", () => {
    expect(place("8", "9A").problems).toEqual(["twoSections"]);
    expect(place("VIII", "IX-A").problems).toEqual(["twoSections"]);
    expect(place("VIII", "IX A").problems).toEqual(["twoSections"]);
    expect(place("X", "XA")).toEqual({ classId: "class-10", section: "A", problems: [] });
    expect(place("VIII", "VIIIB")).toEqual({ classId: "class-8", section: "B", problems: [] });
    expect(place("VIII", "VIII-B")).toEqual({ classId: "class-8", section: "B", problems: [] });
    // A glued numeral and letter that is another Class's is a Section's own name.
    expect(place("XI", "IB")).toEqual({ classId: "class-11", section: "IB", problems: [] });
    // Under a heading too: a row's Section cell that names another Class is not placed.
    const reading = read([
      ["S.No.", "Name", "Section", "Date of Admission"],
      ["Class VIII", "", "", ""],
      ["1", "Asha Rani", "B", "06/04/2026"],
      ["2", "Ravi Kumar", "9A", "06/04/2026"],
    ]);
    expect(reading.problems).toEqual([{ row: 4, kind: "twoSections", words: "Class VIII", section: "9A" }]);
  });

  it("reads a lone heading with a named Section once the Rahat team has answered for its words or its Class", () => {
    const rows = [H, ["Class VIII-B"], child(1, "Asha Rani"), ["8th Rose"], child(5, "Ravi Kumar"), ["KG Lotus"], child(6, "Gopal Das")];
    expect(read(rows).unread).toEqual([
      { words: "8th Rose", key: "8th rose", rows: [5] },
      { words: "KG Lotus", key: "kg lotus", rows: [7] },
    ]);
    for (const key of ["8th rose", "8th"]) {
      const reading = read(rows, {
        classes: new Map<string, ClassChoice>([
          [key, { kind: "numbered", level: 8 }],
          ["kg", { kind: "named", level: -1 }],
        ]),
      });
      expect(reading.problems, key).toEqual([]);
      expect(reading.records.sections.map((s) => [s.id, s.name]), key).toEqual([
        ["class-w-kg/lotus", "Lotus"],
        ["class-8/b", "B"],
        ["class-8/rose", "Rose"],
      ]);
      expect(reading.records.classes.map((c) => c.name), key).toEqual(["KG", "Class VIII"]);
    }
  });
});

describe("readStudentList, Classes it does not join", () => {
  it("keeps two Classes before Class I apart where they go by different names, and asks which is which", () => {
    const rows = (first: string, second: string) => [
      ["Name", "Class", "Section", "Date of Admission", "Admitted in Class"],
      ["Asha Rani", first, "A", "06/04/2026", ""],
      ["Ravi Kumar", second, "A", "06/04/2026", ""],
    ];
    for (const [first, second] of [
      ["Play Group", "Pre-Nursery"],
      ["Prep", "UKG"],
    ] as const) {
      const reading = read(rows(first, second));
      expect(reading.problems.map((p) => [p.row, p.kind]), first).toEqual([
        [2, "class"],
        [3, "class"],
      ]);
      expect(reading.unread, first).toEqual([
        { words: first, key: classKey(first), rows: [2] },
        { words: second, key: classKey(second), rows: [3] },
      ]);
      expect(reading.records.children, first).toEqual([]);
      // Each answered, they are two Classes, each with a Section A of its own.
      const placed = read(rows(first, second), {
        classes: new Map<string, ClassChoice>([
          [classKey(first), { kind: "named", level: null }],
          [classKey(second), { kind: "named", level: null }],
        ]),
      });
      expect(placed.problems, first).toEqual([]);
      expect(placed.records.classes.map((c) => c.name), first).toEqual([first, second]);
      expect(placed.records.sections.map((s) => s.class), first).toEqual([`class-w-${classKey(first).replace(/ /g, "-")}`, `class-w-${classKey(second).replace(/ /g, "-")}`]);
    }
    // One Class written two ways is still one Class.
    const one = read(rows("KG-1", "LKG"));
    expect(one.problems).toEqual([]);
    expect(one.classes.map((c) => [c.id, c.spellings])).toEqual([["class-m1", ["KG-1", "LKG"]]]);
    // The Class a child was admitted into counts too.
    const admitted = read([
      ["Name", "Class", "Date of Admission", "Admitted in Class"],
      ["Asha Rani", "I", "06/04/2024", "Prep"],
      ["Ravi Kumar", "UKG", "06/04/2026", ""],
    ]);
    expect(admitted.problems.map((p) => [p.row, p.kind])).toEqual([
      [2, "class"],
      [3, "class"],
    ]);
    expect(admitted.unread.map((u) => u.key)).toEqual(["prep", "ukg"]);
    const withSection = read([
      ["Name", "Class", "Date of Admission", "Admitted in Class"],
      ["Asha Rani", "I", "06/04/2024", "Prep B"],
      ["Ravi Kumar", "UKG", "06/04/2026", ""],
    ]);
    expect(withSection.unread).toEqual([
      { words: "Prep", key: "prep", rows: [2] },
      { words: "UKG", key: "ukg", rows: [3] },
    ]);
  });

  it("asks the Rahat team for words it cannot read in the 'admitted in' column, and never writes the Class the child is in now in their place", () => {
    const rows = [
      ["Name", "Class", "Date of Admission", "Admitted in Class"],
      ["Asha Rani", "II", "06/04/2024", "KG"],
      ["Ravi Kumar", "III", "06/04/2023", "KG"],
    ];
    const reading = read(rows);
    expect(reading.problems).toEqual([
      { row: 2, kind: "class", heading: "Admitted in Class", words: "KG" },
      { row: 3, kind: "class", heading: "Admitted in Class", words: "KG" },
    ]);
    expect(reading.unread).toEqual([{ words: "KG", key: "kg", rows: [2, 3] }]);
    expect(reading.children.map((c) => c.classOnAdmission)).toEqual([null, null]);
    const placed = read(rows, { classes: new Map<string, ClassChoice>([["kg", { kind: "named", level: -1 }]]) });
    expect(placed.problems).toEqual([]);
    expect(placed.records.children.map((c) => c.class_on_admission)).toEqual(["class-w-kg", "class-w-kg"]);
  });

  it("reads an admission number and a roll number a spreadsheet wrote with decimals as the number", () => {
    const reading = read([
      ["Name", "Adm No", "Roll No", "Class", "Date of Admission"],
      ["Asha Rani", "13.00", "7.00", "II", "06/04/2026"],
      ["Ravi Kumar", "13", "8.0", "II", "06/04/2026"],
      ["Gopal Das", "14.000", "9", "II", "06/04/2026"],
    ]);
    expect(reading.problems).toEqual([
      { row: 2, kind: "sameAdmissionNo", admissionNo: "13" },
      { row: 3, kind: "sameAdmissionNo", admissionNo: "13" },
    ]);
    expect(reading.children.map((c) => [c.admissionNo, c.rollNo])).toEqual([
      ["13", "7"],
      ["13", "8"],
      ["14", "9"],
    ]);
  });
});

describe("a Class named in plain words", () => {
  it("is one Class however it is written, and none where the words say more", () => {
    for (const same of [["Class VIII", "8th", "Std. 8", "VIII", "Grade 8"], ["LKG", "Junior KG", "Lower KG", "L.K.G."], ["Nursery", "NURSERY"]]) {
      expect(new Set(same.map(plainClass)).size).toBe(1);
      expect(plainClass(same[0]!)).not.toBeNull();
    }
    expect(plainClass("Class XI")).not.toBe(plainClass("Class XII"));
    for (const more of ["XI Science", "XI Commerce", "VIII Rose", "Day care", ""]) expect([more, plainClass(more)]).toEqual([more, null]);
  });
});

describe("readStudentList, families it does not join and parents it does not call", () => {
  const H = ["Name", "Class", "Date of Admission", "Father's Name", "Mother's Name", "Mobile No.", "Email"];

  it("leaves off a phone that is nobody's, and never joins two families by it", () => {
    const reading = read([
      H,
      ["Aarav Kumar", "8-A", "06/04/2026", "Rajesh Kumar", "", "9999999999", ""],
      ["Priya Kumar", "3-B", "06/04/2026", "Rajesh Kumar", "", "9999999999", "rajesh.b@example.test"],
      ["Kiran Das", "3-B", "06/04/2026", "Kiran Bala", "", "0000000000", ""],
      ["Mala Roy", "3-B", "06/04/2026", "", "Kiran Bala", "00000 00000", ""],
      ["Hari Om", "3-B", "06/04/2026", "Suresh Om", "", "1234567890", ""],
    ]);
    expect(reading.problems).toEqual([]);
    expect(reading.records.guardians).toEqual([
      { id: "father/row-2", full_name: "Rajesh Kumar" },
      { id: "father/row-3", full_name: "Rajesh Kumar", email: "rajesh.b@example.test" },
      { id: "father/row-4", full_name: "Kiran Bala" },
      { id: "mother/row-5", full_name: "Kiran Bala" },
      { id: "father/row-6", full_name: "Suresh Om" },
    ]);
    expect(reading.notes).toContainEqual({ kind: "placeholderPhone", rows: [2, 3, 4, 5, 6] });
    expect(reading.notes.filter((n) => n.kind === "sameParent")).toEqual([]);
  });

  it("never joins two families by a phone or an email that rows naming other people also carry", () => {
    const reading = read([
      H,
      // The school's own address typed for every family that gave none.
      ["Aarav Kumar", "8-A", "06/04/2026", "Rajesh Kumar", "", "", "office@school.test"],
      ["Priya Kumar", "3-B", "06/04/2026", "Rajesh Kumar", "", "", "office@school.test"],
      ["Kabir Shah", "3-B", "06/04/2026", "Amit Shah", "", "", "office@school.test"],
      // A number one father has in every row that holds it still joins his two children.
      ["Diya Sharma", "5-A", "06/04/2026", "Mohan Sharma", "", "9810000001", ""],
      ["Dev Sharma", "2-A", "06/04/2026", "Mohan Sharma", "", "98100 00001", ""],
    ]);
    expect(reading.problems).toEqual([]);
    expect(reading.records.guardians.map((g) => g.id)).toEqual(["father/row-2", "father/row-3", "father/row-4", "father/row-5"]);
    expect(reading.notes.filter((n) => n.kind === "sameParent")).toEqual([{ kind: "sameParent", name: "Mohan Sharma", rows: [5, 6] }]);
    expect(reading.notes).toContainEqual({ kind: "sameEmail", rows: [2, 3, 4] });

    // A father and a mother who share one number are still each joined across their two children.
    const shared = read([
      ["Name", "Class", "Date of Admission", "Father's Name", "Father's Mobile", "Mother's Name", "Mother's Mobile"],
      ["Diya Sharma", "5-A", "06/04/2026", "Mohan Sharma", "9810000001", "Neha Sharma", "9810000001"],
      ["Dev Sharma", "2-A", "06/04/2026", "Mohan Sharma", "9810000001", "Neha Sharma", "9810000001"],
    ]);
    expect(shared.records.guardians.map((g) => g.id)).toEqual(["father/row-2", "mother/row-2"]);
  });

  it("says which phones and emails on the list are nobody's in particular, a row that does not fit included", () => {
    const reading = read([
      H,
      ["Veer Jain", "8-A", "06/04/2026", "Rakesh Jain", "", "9810000000", "office@school.test"],
      // No Class, so she does not fit; her father's number is still on the list.
      ["Tara Nair", "", "06/04/2026", "Vijay Nair", "", "98100 00000", ""],
      ["Kabir Shah", "3-B", "06/04/2026", "Amit Shah", "", "9810000003", "Office@School.test"],
      // One father of two children, and a father and a mother with one number.
      ["Diya Sharma", "5-A", "06/04/2026", "Mohan Sharma", "", "9810000001", ""],
      ["Dev Sharma", "2-A", "06/04/2026", "Mohan Sharma", "", "9810000001", ""],
      ["Mala Roy", "3-B", "06/04/2026", "Bimal Roy", "Rina Roy", "9810000004", ""],
    ]);
    expect(reading.records.children.map((c) => c.full_name)).not.toContain("Tara Nair");
    expect(reading.sharedContacts.toSorted()).toEqual(["9810000000", "office@school.test"]);
  });

  it("gives a parent the list marks as having died no record, no phone and no place as the one the school calls first", () => {
    const reading = read([
      H,
      ["Aarav Jain", "8-A", "06/04/2026", "Late Shri Anil Jain", "", "9810000002", ""],
      ["Priya Rao", "8-A", "06/04/2026", "Expired", "", "9810000003", ""],
      ["Kabir Kumar", "8-A", "06/04/2026", "Late", "Sunita Kumar", "9810000001", ""],
      ["Mala Roy", "8-A", "06/04/2026", "Bimal Roy (Late)", "Rina Roy", "9810000004", ""],
      ["Hari Om", "8-A", "06/04/2026", "Lateef Om", "(Late) Smt. Gita Om", "9810000005", ""],
    ]);
    expect(reading.problems).toEqual([]);
    expect(reading.records.guardians).toEqual([
      { id: "mother/row-4", full_name: "Sunita Kumar", phone: "9810000001" },
      { id: "mother/row-5", full_name: "Rina Roy", phone: "9810000004" },
      { id: "father/row-6", full_name: "Lateef Om", phone: "9810000005" },
    ]);
    expect(reading.records.guardian_links.map((l) => [l.child, l.relation, l.primary_contact])).toEqual([
      ["row-4", "mother", true],
      ["row-5", "mother", true],
      ["row-6", "father", true],
    ]);
    // The name stays on the child's own record as the list writes it; "Late" or "Expired" alone is no name.
    expect(reading.records.children.map((c) => [c.father_name, c.mother_name])).toEqual([
      ["Late Shri Anil Jain", undefined],
      [undefined, undefined],
      [undefined, "Sunita Kumar"],
      ["Bimal Roy (Late)", "Rina Roy"],
      ["Lateef Om", "(Late) Smt. Gita Om"],
    ]);
    expect(reading.children.map((c) => c.late)).toEqual([
      [{ who: "father", name: "Late Shri Anil Jain" }],
      [{ who: "father", name: "Expired" }],
      [{ who: "father", name: "Late" }],
      [{ who: "father", name: "Bimal Roy (Late)" }],
      [{ who: "mother", name: "(Late) Smt. Gita Om" }],
    ]);
    expect(reading.notes).toContainEqual({ kind: "lateParent", rows: [2, 3, 4, 5, 6] });
    // With no living parent named, the family's phone is nobody's in particular: left off and listed.
    expect(reading.notes).toContainEqual({ kind: "contactOfWhom", what: "phone", rows: [2, 3] });
    expect(reading.notes).toContainEqual({ kind: "noParent", rows: [2, 3] });
  });
});

describe("readStudentList, headings as schools keep them (second review)", () => {
  const H = ["S.No", "Adm No", "Student Name", "DOB", "Father's Name", "Mobile No."];
  const child = (n: number, name: string) => [String(n), `GV/0${50 + n}`, name, "12/05/2013", "", ""];
  const sections = (rows: string[][], classes?: [string, ClassChoice][], under?: string) => {
    const reading = read(rows, { admittedOn: "2026-04-06", under, classes: classes && new Map<string, ClassChoice>(classes) });
    return { sections: reading.children.map((c) => c.sectionId), problems: reading.problems.map((p) => [p.row, p.kind]), unread: reading.unread.map((u) => [u.key, u.rows]) };
  };
  /** Two Sections, each under its own heading row: where the one child of each is placed. */
  const two = (first: string[], second: string[], classes?: [string, ClassChoice][]) => sections([H, first, child(1, "Asha Rani"), second, child(2, "Ravi Kumar")], classes);

  it("reads a Section kept in a cell of its own beside the Class, and never joins two Sections as one", () => {
    const cases: [string[], string[], string, string][] = [
      [["Class:", "IX", "A"], ["Class:", "IX", "B"], "class-9/a", "class-9/b"],
      [["Class IX", "A"], ["Class IX", "B"], "class-9/a", "class-9/b"],
      [["Class IX", "", "Rose"], ["Class IX", "", "Lotus"], "class-9/rose", "class-9/lotus"],
      [["Std", "8", "B"], ["Std", "8", "C"], "class-8/b", "class-8/c"],
      [["Class XI", "Science"], ["Class XI", "Commerce"], "class-11/science", "class-11/commerce"],
      [["Class IX", "A", "Class Teacher: Mrs Rao"], ["Class IX", "B", "Class Teacher: Mrs Sen"], "class-9/a", "class-9/b"],
      // The cell that repeats the Class's own Section agrees with it.
      [["Class IX-A", "A"], ["Class IX-B", "", "B"], "class-9/a", "class-9/b"],
    ];
    for (const [first, second, a, b] of cases) {
      expect(two(first, second), first.join(" | ")).toEqual({ sections: [a, b], problems: [], unread: [] });
    }
    // A count, a teacher or a session beside the Class is still no Section.
    for (const beside of [["Strength: 42"], ["Total Students:", "42"], ["Mrs Rao"], ["2026-27"], ["42"], ["Boys"]]) {
      expect(two(["Class IX", ...beside], ["Class X", ...beside]).sections, beside.join(" | ")).toEqual(["class-9/-", "class-10/-"]);
    }
    // One word that is not the Section the Class's cell names, or two words that could each be the Section: Rahat does not choose,
    // and the Rahat team says which words are the Class and which the Section.
    expect(two(["Class IX-A", "Rao"], ["Class IX", "A", "Rao"])).toEqual({
      sections: [null, null],
      problems: [
        [2, "notAChild"],
        [3, "class"],
        [4, "notAChild"],
        [5, "class"],
      ],
      unread: [["ix a rao", [3, 5]]],
    });
    expect(two(["Class IX-A", "Rao"], ["Class IX", "A", "Rao"], [["ix a rao", { kind: "withSection", classWords: "IX", section: "A" }]])).toEqual({
      sections: ["class-9/a", "class-9/a"],
      problems: [],
      unread: [],
    });
  });

  it("never reads a child's row as a heading where the Class is in a column Rahat was not told of, and never places such a row by the heading above it", () => {
    const rows = [
      ["Class VIII-B", "1", "Asha Rani", "", ""],
      ["Class VIII-C", "2", "Bina Das", "Ravi Das", "9810000001"],
      ["Class IX-A", "3", "Chitra Sen", "Raj Sen", "9810000002"],
      ["Class IX-A", "4", "Dev Roy", "", ""],
      ["Class X-A", "5", "Esha Pal", "Om Pal", ""],
    ];
    const batch = read([["Batch", "Roll No", "Student Name", "Father's Name", "Mobile No."], ...rows], { admittedOn: "2026-04-06" });
    expect(batch.children.map((c) => c.name)).toEqual(["Asha Rani", "Bina Das", "Chitra Sen", "Dev Roy", "Esha Pal"]);
    expect(batch.problems).toEqual([2, 3, 4, 5, 6].map((row) => ({ row, kind: "noClass" })));
    // The Rahat team is told which column holds the Class.
    expect(batch.notes).toEqual([{ kind: "classColumn", heading: "Batch", rows: [2, 3, 4, 5, 6] }]);
    // Without the roll numbers too: the rows with a parent show the column is the children's, so the rows without one are children as well.
    const bare = read([["Batch", "Student Name", "Father's Name", "Mobile No."], ...rows.map((r) => [r[0]!, ...r.slice(2)])], { admittedOn: "2026-04-06" });
    expect(bare.children.map((c) => c.name)).toEqual(["Asha Rani", "Bina Das", "Chitra Sen", "Dev Roy", "Esha Pal"]);
    expect(bare.problems).toEqual([2, 3, 4, 5, 6].map((row) => ({ row, kind: "noClass" })));
    // Told the column is the Class's, every child is placed by their own row.
    const told = read([["Class", "Roll No", "Student Name", "Father's Name", "Mobile No."], ...rows], { admittedOn: "2026-04-06" });
    expect(told.problems).toEqual([]);
    expect(told.children.map((c) => c.sectionId)).toEqual(["class-8/b", "class-8/c", "class-9/a", "class-9/a", "class-10/a"]);
    // The headings some lists give that column.
    for (const heading of ["Std/Div", "Class with Section", "Studying in Class"]) expect(guessColumn(heading), heading).toBe("class");
    const std = read([["Std/Div", "Roll No", "Student Name"], ["Std 8 B", "1", "Asha Rani"], ["Std 8 C", "2", "Bina Das"]], { admittedOn: "2026-04-06" });
    expect(std.children.map((c) => c.sectionId)).toEqual(["class-8/b", "class-8/c"]);

    // A child's row that names its own Class, in a list kept under headings: it is not placed by the heading above it, and nor are
    // the rows after it, since it may be where the next Section starts (a list whose first row of each Section holds the Class).
    for (const own of [["Class IX", "5", "Rose"], ["IX-A", "6", "Mala Roy"], ["Class IX-A", "Strength 42", "Mrs Sunita Rao"]]) {
      expect(sections([H, ["Class VII-A"], child(1, "Asha Rani"), own, child(3, "Ravi Kumar")]), own.join(" | ")).toEqual({
        sections: ["class-7/a", null, null],
        problems: [
          [4, "noClass"],
          [5, "noClass"],
        ],
        unread: [],
      });
    }
    // A serial number written as a numeral is not a Class of the row's own.
    expect(sections([H, ["Class VII-A"], ["i", "GV/051", "Asha Rani"], ["ii", "GV/052", "Ravi Kumar"]]).sections).toEqual(["class-7/a", "class-7/a"]);
  });

  it("never takes a child's own admission or roll number for their Class, though it starts with a word for Class or looks like one (third review)", () => {
    const placed = (reading: ReturnType<typeof read>) => ({ sections: reading.children.map((c) => c.sectionId), problems: reading.problems, notes: reading.notes.filter((n) => n.kind === "classColumn") });
    const inB = { sections: ["class-8/b", "class-8/b", "class-8/b"], problems: [], notes: [] };
    const names = ["Asha Rani", "Bina Das", "Chitra Sen"];
    // The whole sheet is one Section's, and the school's own numbers start "STD".
    const ids = [["Student ID", "Name", "D.O.B.", "Father's Name"], ...names.map((name, i) => [`STD00${i + 1}`, name, "12/05/2013", "Hari Om"])];
    expect(guessColumn("Student ID")).toBe("admissionNo");
    expect(placed(read(ids, { admittedOn: "2026-04-06", under: "VIII-B" }))).toEqual(inB);
    // Under a heading row, with the number first, in the admission number's column or the roll number's.
    for (const heading of ["Adm No", "Roll No"]) {
      for (const numbers of [["STD/2024/001", "STD/2024/002", "STD/2024/003"], ["SEC-101", "SEC-102", "SEC-103"], ["DIV 1", "DIV 2", "DIV 3"], ["11A", "12A", "13A"]]) {
        const rows = [[heading, "Student Name", "DOB"], ["Class VIII-B"], ...names.map((name, i) => [numbers[i]!, name, "12/05/2013"])];
        expect(placed(read(rows, { admittedOn: "2026-04-06" })), `${heading}: ${numbers[0]}`).toEqual(inB);
      }
    }
    // A column Rahat leaves out is still asked: the "Batch" list above, and a row that starts with its own Class there.
    expect(sections([H, ["Class VII-A"], child(1, "Asha Rani"), ["IX-A", "GV/052", "Mala Roy"], child(3, "Ravi Kumar")]).sections).toEqual(["class-7/a", null, null]);
    // And what may be a heading kept across cells still waits, with the admission number's column first.
    const across = read([["Adm No", "Student Name", "DOB"], ["Class VIII-B"], ["GV/051", "Asha Rani", "12/05/2013"], ["IX", "A"], ["GV/052", "Ravi Kumar", "12/05/2013"]], { admittedOn: "2026-04-06" });
    expect(across.children.map((c) => c.sectionId)).toEqual(["class-8/b", null]);
    expect(across.unread.map((u) => [u.key, u.rows])).toEqual([["ix a", [5]]]);
  });

  it("ends a Section only at a row that may be a heading: never at a row of numbers or dashes, or a child's row with the name left out", () => {
    const placed = { sections: ["class-8/b", "class-8/b"], unread: [] };
    // The column numbers a register prints under its headings.
    expect(sections([["Class VIII-B"], H, ["1", "2", "3", "4", "5", "6"], child(1, "Asha Rani"), child(2, "Ravi Kumar")])).toEqual({ ...placed, problems: [[3, "notAChild"]] });
    // A struck-out row, a page's number and a rule of dashes.
    for (const row of [["2", "-", "-", "-", "-", "-"], ["45"], ["-----"], ["2026-27"]]) {
      expect(sections([["Class VIII-B"], H, child(1, "Asha Rani"), row, child(3, "Ravi Kumar")]), row.join(" | ")).toEqual({ ...placed, problems: [[4, "notAChild"]] });
    }
    // The name left blank beside the child's own admission number: a child's row, named, and the Section carries on.
    for (const row of [["2", "GV/099"], ["2", "GV/099", "", "", "", "TC issued"]]) {
      const reading = sections([H, ["Class VIII-B"], child(1, "Asha Rani"), row, child(3, "Ravi Kumar")]);
      expect(reading.sections, row.join(" | ")).toEqual(["class-8/b", "class-8/b", "class-8/b"]);
      expect(reading.problems[0], row.join(" | ")).toEqual([4, "noName"]);
      expect(reading.unread).toEqual([]);
    }
    // What may be the next Section's heading still ends the Section, and waits: a Class in letters beside a letter or a word, a
    // Class's number beside a letter wherever the cells fall, and a Class's number alone.
    for (const [row, key] of [
      [["IX", "A"], "ix a"],
      [["", "9", "A"], "9 a"],
      [["IX", "", "Rose"], "ix rose"],
      [["KG", "A"], "kg a"],
      [["8"], "8"],
    ] as [string[], string][]) {
      expect(sections([H, ["Class VIII-B"], child(1, "Asha Rani"), row, child(3, "Ravi Kumar")]), row.join(" | ")).toEqual({
        sections: ["class-8/b", null],
        problems: [
          [4, "notAChild"],
          [5, "class"],
        ],
        unread: [[key, [5]]],
      });
    }
    // Every such row has an answer: the Class it names, or that it names none (a remark beside a serial number, a page's number).
    const remark = [H, ["Class VIII-B"], child(1, "Asha Rani"), ["2", "", "", "", "", "TC issued"], child(3, "Ravi Kumar"), ["8"], child(4, "Gopal Das")];
    expect(sections(remark).unread).toEqual([
      ["2 tc issued", [5]],
      ["8", [7]],
    ]);
    expect(
      sections(remark, [
        ["2 tc issued", { kind: "none" }],
        ["8", { kind: "none" }],
      ]),
    ).toEqual({
      sections: ["class-8/b", "class-8/b", "class-8/b"],
      problems: [
        [4, "notAChild"],
        [6, "notAChild"],
      ],
      unread: [],
    });
    // Answered as Class 8, the lone "8" is a heading that names no Section, in a Class whose other rows name theirs: its child waits for one.
    expect(
      sections(remark, [
        ["2 tc issued", { kind: "none" }],
        ["8", { kind: "numbered", level: 8 }],
      ]),
    ).toEqual({
      sections: ["class-8/b", "class-8/b", null],
      problems: [
        [4, "notAChild"],
        [7, "noSection"],
      ],
      unread: [],
    });
    // A serial number written as a Roman numeral beside a child's name, in a row with nothing else of the child's, may be a heading
    // ("IX" beside "Rose"): it waits. Said to name no Class, it is a child's row after all, under the Section above it.
    const serials = [H, ["Class VIII-B"], child(1, "Asha Rani"), ["ii", "", "Ravi Kumar"], child(3, "Gopal Das")];
    expect(sections(serials)).toEqual({
      sections: ["class-8/b", null],
      problems: [
        [4, "notAChild"],
        [5, "class"],
      ],
      unread: [["ii ravi kumar", [5]]],
    });
    expect(sections(serials, [["ii ravi kumar", { kind: "none" }]])).toEqual({ sections: ["class-8/b", "class-8/b", "class-8/b"], problems: [], unread: [] });
  });

  it("takes a heading's Section from the Rahat team's answer only where the answer names it, and reads a row that names only a Section", () => {
    // A heading with a title's words: an answer for the Class alone leaves the children waiting; one that names the Section places them.
    const title = [H, ["Class VII-A"], child(1, "Asha Rani"), ["Class VIII-B Student List"], child(2, "Ravi Kumar")];
    const waits = { sections: ["class-7/a", null], problems: [[5, "class"]], unread: [["viii b student list", [5]]] };
    expect(sections(title)).toEqual(waits);
    expect(sections(title, [["viii b student list", { kind: "numbered", level: 8 }]])).toEqual(waits);
    expect(sections(title, [["viii", { kind: "numbered", level: 8 }]])).toEqual(waits);
    expect(sections(title, [["viii b student list", { kind: "withSection", classWords: "VIII", section: "B" }]])).toEqual({ sections: ["class-7/a", "class-8/b"], problems: [], unread: [] });
    // The Class in such an answer may itself be one the Rahat team placed.
    expect(
      sections(
        [H, ["KG Lotus House"], child(1, "Asha Rani"), ["KG Rose"], child(2, "Ravi Kumar")],
        [
          ["kg", { kind: "named", level: -1 }],
          ["kg lotus house", { kind: "withSection", classWords: "KG", section: "Lotus House" }],
        ],
      ).sections,
    ).toEqual(["class-w-kg/lotus-house", "class-w-kg/rose"]);

    // A list that names the Class once and each Section under it.
    const kept = [["Class VIII"], H, ["Section A"], child(1, "Asha Rani"), child(2, "Bina Das"), ["Section B"], child(3, "Ravi Kumar"), child(4, "Gopal Das")];
    const read8 = { sections: ["class-8/a", "class-8/a", "class-8/b", "class-8/b"], problems: [], unread: [] };
    expect(sections(kept)).toEqual(read8);
    // An answer that "Section A" is Class 8 is never used to place anyone in a Class with no Section.
    expect(
      sections(kept, [
        ["section a", { kind: "numbered", level: 8 }],
        ["section b", { kind: "numbered", level: 8 }],
      ]),
    ).toEqual(read8);
    // Kept across cells, after a footer, and under a Class the sheet is for.
    expect(sections([H, ["Class VIII"], ["Section:", "A", "Class Teacher: Mrs Rao"], child(1, "Asha Rani"), ["Class Teacher: Mrs Rao"], ["Sec. B", "Strength: 40"], child(3, "Ravi Kumar")]).sections).toEqual(["class-8/a", "class-8/b"]);
    expect(sections([H, ["Section A"], child(1, "Asha Rani"), ["Section B"], child(3, "Ravi Kumar")], undefined, "VIII").sections).toEqual(["class-8/a", "class-8/b"]);
    // Under a Class Rahat cannot read yet, the Rahat team is asked once, for the Class.
    const kg = [H, ["KG"], ["Section A"], child(1, "Asha Rani"), ["Section B"], child(3, "Ravi Kumar")];
    expect(sections(kg)).toEqual({
      sections: [null, null],
      problems: [
        [2, "notAChild"],
        [4, "class"],
        [6, "class"],
      ],
      unread: [["kg", [4, 6]]],
    });
    expect(sections(kg, [["kg", { kind: "named", level: -1 }]])).toEqual({ sections: ["class-w-kg/a", "class-w-kg/b"], problems: [], unread: [] });
    // With no Class named above it, a Section's heading places no one, and no answer for its words could say which Class's it is.
    expect(sections([H, ["Section A"], child(1, "Asha Rani"), ["Section B"], child(3, "Ravi Kumar")], [["section a", { kind: "numbered", level: 8 }]])).toEqual({
      sections: [null, null],
      problems: [
        [2, "notAChild"],
        [3, "noClass"],
        [4, "notAChild"],
        [5, "noClass"],
      ],
      unread: [],
    });
    // A Section's name of several words is asked for with its Class's words, so the same words under another Class are asked for again.
    const garden = [H, ["Class VIII"], ["Section Rose Garden"], child(1, "Asha Rani"), ["Class IX"], ["Section Rose Garden"], child(3, "Ravi Kumar")];
    expect(sections(garden).unread).toEqual([
      ["viii section rose garden", [4]],
      ["ix section rose garden", [7]],
    ]);
    expect(sections(garden, [["viii section rose garden", { kind: "withSection", classWords: "VIII", section: "Rose Garden" }]])).toEqual({
      sections: ["class-8/rose-garden", null],
      problems: [[7, "class"]],
      unread: [["ix section rose garden", [7]]],
    });
    // "Div" or "Sec" before a word, with no dot or colon, may be a person: never a Section's heading. The row is named and its words wait.
    expect(sections([H, ["Class VIII-B"], child(1, "Asha Rani"), ["Div Kumar"], child(2, "Ravi Kumar")])).toEqual({
      sections: ["class-8/b", null],
      problems: [
        [4, "notAChild"],
        [5, "class"],
      ],
      unread: [["div kumar", [5]]],
    });
    expect(sections([H, ["Class VIII-B"], child(1, "Asha Rani"), ["Div. Rose"], child(2, "Ravi Kumar"), ["Sec C"], child(3, "Gopal Das")]).sections).toEqual(["class-8/b", "class-8/rose", "class-8/c"]);
    // A row that names a Section and a Class together is read as a whole, never as a Section of the Class above.
    expect(sections([H, ["Class VIII-B"], child(1, "Asha Rani"), ["Section A", "Class IX"], child(2, "Ravi Kumar")]).unread).toEqual([["section a class ix", [5]]]);
  });
  it("never reads the list's own title as a Section when a later page prints it again, and never chooses between the two (third and fourth review)", () => {
    // "Section: Primary" is the part of the school the list is for, above the headings and again on page 2. Its words alone cannot
    // say whether it is the title or the next Section ("Section A"), so the child after it waits for the Rahat team's answer.
    for (const [title, key] of [["Section: Primary", "section primary"], ["Section Primary", "section primary"], ["Sec. Primary", "sec primary"]] as const) {
      const pages = [[title], H, ["Class IV-A"], child(1, "Asha Rao"), [title], H, child(2, "Bina Das")];
      expect(sections(pages), title).toEqual({ sections: ["class-4/a", null], problems: [[7, "class"]], unread: [[key, [7]]] });
      // Answered that the words name no Class, the child is placed by the heading above, as the list says.
      expect(sections(pages, [[key, { kind: "none" }]]), title).toEqual({ sections: ["class-4/a", "class-4/a"], problems: [], unread: [] });
    }
    // A Section named under a title that names the Class is still read, and so is one a later page names again.
    expect(sections([["Class VIII"], ["Section A"], H, child(1, "Asha Rao"), ["Section B"], child(2, "Bina Das"), ["Section B"], H, child(3, "Ravi Kumar")])).toEqual({
      sections: ["class-8/a", "class-8/b", "class-8/b"],
      problems: [],
      unread: [],
    });
  });
});

describe("readStudentList, parents and families (second review)", () => {
  const L = ["Student Name", "Class", "Father's Name", "Mother's Name", "Mobile No.", "E-mail ID", "DOB"];

  it("reads every usual way a register marks a parent as having died, and no living parent's name as one", () => {
    const guardians = (father: string) => read([L, ["Asha Rani", "V", father, "", "9810000001", "", ""]], { admittedOn: "2026-04-06" });
    for (const father of [
      "Late Ramesh Kumar",
      "Sh. Late Ramesh Kumar",
      "Shri Late Ramesh Kumar",
      "Mr. Late Ramesh Kumar",
      "Late Shri Ramesh Kumar",
      "(Late) Ramesh Kumar",
      "Ramesh Kumar - Late",
      "Ramesh Kumar, Expired",
      "Ramesh Kumar (Late)",
      "Ramesh Kumar (Expired in 2021)",
      "Ramesh Kumar (Died 2020)",
      "Ramesh Kumar Expired",
      "Lt. Sh. Ramesh Kumar",
      "Sw. Shri Ramesh Kumar",
      "स्व. रमेश कुमार",
    ]) {
      const reading = guardians(father);
      expect(reading.records.guardians, father).toEqual([]);
      expect(reading.children[0]!.late, father).toEqual([{ who: "father", name: father }]);
      expect(reading.notes.filter((n) => n.kind === "lateParent"), father).toEqual([{ kind: "lateParent", rows: [2] }]);
    }
    for (const father of ["Lateef Khan", "Shri Lateef Khan", "Lata Devi", "Smt. Lata Devi", "Anita Late", "Ramesh Kumar (Retd.)", "Lt. Ramesh Kumar", "Lt Col Ramesh Kumar", "Swati Sharma", "Sh. Swapnil Rao"]) {
      const reading = guardians(father);
      expect(reading.records.guardians, father).toEqual([{ id: "father/row-2", full_name: father, phone: "9810000001" }]);
      expect(reading.children[0]!.late, father).toEqual([]);
    }
  });

  it("never joins two families by a number or an address another family's row also holds, kept on a parent or left off, in a row that fits or not", () => {
    const fathers = (third: string[]) => {
      const reading = read(
        [L, ["Asha Kumar", "V", "Rajesh Kumar", "", "9810000001", "office@school.test", ""], ["Bina Kumar", "VI", "Rajesh Kumar", "", "9810000001", "office@school.test", ""], third],
        { admittedOn: "2026-04-06" },
      );
      return { records: reading.records.guardians.filter((g) => g.full_name === "Rajesh Kumar").length, joined: reading.notes.filter((n) => n.kind === "sameParent") };
    };
    const apart = { records: 2, joined: [] };
    // The other family's row names two parents, so the shared number and address are left off there: they are still that family's too.
    expect(fathers(["Chitra Roy", "VII", "Om Roy", "Uma Roy", "9810000001", "office@school.test", ""])).toEqual(apart);
    // Only the address is the other family's too: the number is still Rajesh Kumar's alone, and joins his two children.
    expect(fathers(["Chitra Roy", "VII", "Om Roy", "Uma Roy", "", "office@school.test", ""])).toEqual({
      records: 1,
      joined: [{ kind: "sameParent", name: "Rajesh Kumar", rows: [2, 3] }],
    });
    // The other family's row does not fit (a day that is no day): whether two families share a record never depends on it.
    expect(fathers(["Chitra Roy", "VII", "Om Roy", "", "9810000001", "office@school.test", "31/02/2013"])).toEqual(apart);
    // The other row names no parent at all, or one who has died.
    expect(fathers(["Chitra Roy", "VII", "", "", "9810000001", "office@school.test", ""])).toEqual(apart);
    expect(fathers(["Chitra Roy", "VII", "Late Om Roy", "", "9810000001", "office@school.test", ""])).toEqual(apart);
    // One family: the father named alone in two rows with his number, and beside the mother in a third.
    expect(fathers(["Chitra Kumar", "VII", "Rajesh Kumar", "Uma Kumar", "9810000001", "office@school.test", ""])).toEqual({
      records: 2,
      joined: [{ kind: "sameParent", name: "Rajesh Kumar", rows: [2, 3] }],
    });
  });
});

describe("readStudentList, a Section named only in the heading above rows that hold their own Class (#1017)", () => {
  const H = ["S.No", "Student Name", "Class", "DOB"];
  const child = (n: number, name: string, classWords = "VIII") => [String(n), name, classWords, "12/05/2013"];
  const sections = (rows: string[][], options: Partial<ReadOptions> = {}) => {
    const reading = read(rows, { admittedOn: "2026-04-06", ...options });
    return { sections: reading.children.map((c) => c.sectionId), problems: reading.problems.map((p) => [p.row, p.kind]), unread: reading.unread.map((u) => [u.key, u.rows]) };
  };

  it("takes the Section from the heading above where the row's own Class cell names none", () => {
    const placed = { sections: ["class-8/a", "class-8/b"], problems: [], unread: [] };
    // Each Section under its own heading, with the Class again in every row.
    expect(sections([H, ["Class VIII-A"], child(1, "Asha Rani"), ["Class VIII-B"], child(2, "Bina Das")])).toEqual(placed);
    // The Class in one row and each Section in a row of its own.
    expect(sections([H, ["Class VIII"], ["Section A"], child(1, "Asha Rani"), ["Section B"], child(2, "Bina Das")])).toEqual(placed);
    // The Section the whole sheet is for.
    expect(sections([H, child(1, "Asha Rani"), child(2, "Bina Das")], { under: "VIII-B" }).sections).toEqual(["class-8/b", "class-8/b"]);
    // A heading that names only the Class adds nothing, and a row that names its own Section keeps it.
    expect(sections([H, ["Class VIII"], child(1, "Asha Rani"), child(2, "Bina Das")])).toEqual({ sections: ["class-8/-", "class-8/-"], problems: [], unread: [] });
    expect(sections([H, ["Class VIII-A"], child(1, "Asha Rani"), child(2, "Bina Das", "VIII-C")])).toEqual({ sections: ["class-8/a", "class-8/c"], problems: [], unread: [] });
  });

  it("does not choose where the heading names a Section of another Class, and waits on a heading it cannot read", () => {
    // The heading says VIII-A and the row says IX: listed, not placed.
    expect(sections([H, ["Class VIII-A"], child(1, "Asha Rani"), child(2, "Bina Das", "IX")])).toEqual({ sections: ["class-8/a", null], problems: [[4, "twoSections"]], unread: [] });
    // A heading Rahat cannot read may name the Section: the rows under it wait on its words, and are placed by the answer.
    const rose = [H, ["8th Rose"], child(1, "Asha Rani"), ["New admissions"], child(2, "Bina Das")];
    expect(sections(rose)).toEqual({
      sections: [null, null],
      problems: [
        [2, "notAChild"],
        [3, "class"],
        [4, "notAChild"],
        [5, "class"],
      ],
      unread: [
        ["8th rose", [3]],
        ["new admissions", [5]],
      ],
    });
    const answers = new Map<string, ClassChoice>([
      ["8th", { kind: "numbered", level: 8 }],
      ["new admissions", { kind: "none" }],
    ]);
    expect(sections(rose, { classes: answers }).sections).toEqual(["class-8/rose", "class-8/rose"]);
    // A footer ends the heading: the rows after it are placed by their own Class alone.
    expect(sections([H, ["Class VIII-A"], child(1, "Asha Rani"), ["Class Teacher:"], child(2, "Bina Das", "IX")]).sections).toEqual(["class-8/a", "class-9/-"]);
  });
});

describe("readStudentList, after the fourth review", () => {
  const sections = (rows: string[][], classes?: [string, ClassChoice][], under?: string) => {
    const reading = read(rows, { admittedOn: "2026-04-06", under, classes: classes && new Map<string, ClassChoice>(classes) });
    return { sections: reading.children.map((c) => c.sectionId), problems: reading.problems.map((p) => [p.row, p.kind]), unread: reading.unread.map((u) => [u.key, u.rows]) };
  };
  const inB = { sections: ["class-8/b", "class-8/b"], problems: [], unread: [] };

  it("never takes a child's own number for a heading, also in a list with nothing else beside the name (#1018)", () => {
    const short = ["Adm No", "Student Name", "Gender"];
    const lists: [string, string][] = [
      ["STD001", "STD002"],
      ["STD/2024/001", "STD/2024/002"],
      ["SEC-101", "SEC-102"],
      // Numbers apart from the word: a child's own where most of the column starts with that word.
      ["STD 001", "STD 002"],
      ["Div. 12", "Div. 13"],
      ["DIV 1", "DIV 2"],
    ];
    for (const [a, b] of lists) {
      expect(sections([short, ["Class VIII-B"], [a, "Asha Rani", "F"], [b, "Bina Das", "F"]]), a).toEqual(inB);
    }
    // Two columns only, and a list the Rahat team read under one Section.
    expect(sections([["Adm No", "Student Name"], ["Class VIII-B"], ["SEC-101", "Asha Rani"], ["SEC-102", "Bina Das"]])).toEqual(inB);
    expect(sections([["Student ID", "Name"], ["STD001", "Asha Rani"], ["STD002", "Bina Das"]], undefined, "VIII-B")).toEqual(inB);
    // A child's row with the name left out is still a child's row, listed as having no name.
    const nameless = read([["Adm No", "Student Name", "DOB"], ["Class VIII-B"], ["STD001", "Asha Rani", "12/05/2013"], ["STD002", "", "12/05/2013"]], { admittedOn: "2026-04-06" });
    expect(nameless.children.map((c) => c.sectionId)).toEqual(["class-8/b", "class-8/b"]);
    expect(nameless.problems.map((p) => [p.row, p.kind])).toEqual([[4, "noName"]]);
  });

  it("reads a column as the children's numbers where most of its numbers start with one word, whatever the other rows hold (#1018)", () => {
    const short = ["Adm No", "Student Name", "Gender"];
    const pad = (n: number) => String(n).padStart(3, "0");
    const names = ["Asha", "Bina", "Chitra", "Diya", "Esha", "Farah", "Gita", "Hema", "Indu", "Jaya", "Kavya", "Lata", "Meena", "Nisha", "Oindrila"];
    const kids = (numbers: string[]) => numbers.map((n, i) => [n, `${names[i % names.length]} ${names[(i * 7 + 3) % names.length]}`, "F"]);
    const numbered = (shape: (n: number) => string, count: number, from = 1) => Array.from({ length: count }, (_, i) => shape(from + i));
    // New admissions numbered another way ("NEW-1"), or an older plain number ("2019/001"), beside most children's "STD001".
    for (const others of [numbered((n) => `NEW-${n}`, 6), numbered((n) => `2019/${pad(n)}`, 8)]) {
      const all = sections([short, ["Class VIII-B"], ...kids([...numbered((n) => `STD${pad(n)}`, 20), ...others])]);
      expect(all, others[0]).toEqual({ sections: Array(20 + others.length).fill("class-8/b"), problems: [], unread: [] });
    }
    // Each Section's heading beside its Class teacher's name, which is no child's.
    const teachers = sections([short, ["Class VIII-A", "Mrs Rao"], ...kids(numbered((n) => `STD ${pad(n)}`, 3)), ["Class VIII-B", "Mrs Sen"], ...kids(numbered((n) => `STD ${pad(n)}`, 3, 4))]);
    expect(teachers).toEqual({ sections: [...Array(3).fill("class-8/a"), ...Array(3).fill("class-8/b")], problems: [], unread: [] });
  });

  it("lists a child's own number alone in its row, and keeps the rows after it in the Section above (#1018)", () => {
    for (const [a, b, c] of [
      ["STD001", "STD002", "STD003"],
      ["GV/051", "GV/052", "GV/053"],
      ["SEC-101", "SEC-102", "SEC-103"],
      ["DIV 1", "DIV 2", "DIV 3"],
    ]) {
      expect(sections([["Adm No", "Student Name"], ["Class VIII-B"], [a, "Asha Rani"], [b, ""], [c, "Bina Das"]]), b).toEqual({ ...inB, problems: [[4, "notAChild"]] });
    }
    // Where the lone words read as a Class as well ("Std 8 C" among "STD 001" numbers), Rahat does not choose: the rows under it wait.
    const rows = [["Adm No", "Student Name"], ["Class VIII-B"], ["STD 001", "Asha Rani"], ["STD 002", "Bina Das"], ["Std 8 C"], ["STD 003", "Chitra Sen"]];
    expect(sections(rows)).toEqual({ sections: ["class-8/b", "class-8/b", null], problems: [[5, "notAChild"], [6, "class"]], unread: [["8 c", [6]]] });
    // Answered, the child is placed as the Rahat team said: in Section C, or in the Section above where the words name no Class.
    expect(sections(rows, [["8 c", { kind: "withSection", classWords: "8", section: "C" }]]).sections).toEqual(["class-8/b", "class-8/b", "class-8/c"]);
    expect(sections(rows, [["8 c", { kind: "none" }]]).sections).toEqual(["class-8/b", "class-8/b", "class-8/b"]);
  });

  it("reads the sheet's own heading above the column headings, also where the children's numbers start with its word", () => {
    const H = ["Adm No", "Student Name", "Gender"];
    const kids = [["STD001", "Asha Rani", "F"], ["STD002", "Bina Das", "F"], ["STD003", "Chitra Sen", "F"]];
    const inB3 = { sections: ["class-8/b", "class-8/b", "class-8/b"], problems: [], unread: [] };
    for (const title of ["Std 8-B", "Std. 8th B", "STD 8-B"]) {
      expect(sections([[title], H, ...kids]), title).toEqual(inB3);
      expect(sections([["Green Valley School"], [title], H, ...kids]), title).toEqual(inB3);
    }
    expect(sections([["Std 8"], H, ...kids]).sections).toEqual(["class-8/-", "class-8/-", "class-8/-"]);
    // Printed again on a later page, the sheet's heading is that heading again: nothing waits.
    expect(sections([["Std 8-B"], H, kids[0]!, kids[1]!, ["Std 8-B"], H, kids[2]!])).toEqual(inB3);
  });

  it("still reads a heading kept in the admission number's column, and waits where it looks like the children's own numbers", () => {
    const short = ["Adm No", "Student Name", "Gender"];
    expect(sections([short, ["Class VIII-B", "Mrs Rao"], ["GV/051", "Asha Rani", "F"], ["GV/052", "Bina Das", "F"]])).toEqual(inB);
    expect(sections([short, ["Std 8", "B"], ["GV/051", "Asha Rani", "F"], ["Std 8", "C"], ["GV/052", "Bina Das", "F"]]).sections).toEqual(["class-8/b", "class-8/c"]);
    expect(sections([short, ["Class VIII"], ["Sec:", "B"], ["GV/051", "Asha Rani", "F"], ["GV/052", "Bina Das", "F"]])).toEqual(inB);
    // A heading glued to its Class ("Class-8th", beside the Class teacher's name) starts with a word the children's numbers do not:
    // it is still a heading, never a child, and the child under it is listed as having no Section rather than kept in VIII-A.
    const glued = read([short, ["Class VIII-A"], ["GV/051", "Asha Rani", "F"], ["Class-8th", "Mrs Rao"], ["GV/052", "Bina Das", "F"]], { admittedOn: "2026-04-06" });
    expect(glued.children.map((c) => [c.name, c.sectionId])).toEqual([
      ["Asha Rani", "class-8/a"],
      ["Bina Das", null],
    ]);
    expect(glued.problems.map((p) => [p.row, p.kind])).toEqual([[5, "noSection"]]);
    // Where the children's own numbers start "STD" too, a heading "Std 8" | "B" in that column cannot be told from a number:
    // Rahat does not choose, and the children wait on the heading's words, which the Rahat team can answer.
    const alike = sections([short, ["Std 8", "B"], ["STD 001", "Asha Rani", "F"], ["STD 002", "Bina Das", "F"], ["Std 8", "C"], ["STD 003", "Chitra Sen", "F"]]);
    expect(alike.sections).toEqual([null, null, null]);
    expect(alike.unread).toEqual([
      ["8 b", [3, 4]],
      ["8 c", [6]],
    ]);
  });

  it("asks nothing about words with nothing of a Class in them, since no answer could place the child (#1024)", () => {
    const H = ["Name", "Class", "Father's Name"];
    for (const words of ["Std.", "Std", "Class", "Grade", "?"]) {
      // Listed as having no Class, as "-" is, and never as a question for the Rahat team.
      expect(sections([H, ["Asha Rani", words, "Hari Om"], ["Bina Das", "VIII-B", "Om Das"]]), words).toEqual({ sections: [null, "class-8/b"], problems: [[2, "noClass"]], unread: [] });
    }
    // A heading row that says only "Class": the child under it has no Class, and nothing waits.
    const heading = sections([["S.No", "Adm No", "Student Name"], ["Class VIII-B"], ["1", "GV/051", "Asha Rani"], ["Class"], ["2", "GV/052", "Bina Das"]]);
    expect(heading.sections).toEqual(["class-8/b", null]);
    expect(heading.problems).toContainEqual([5, "noClass"]);
    expect(heading.unread).toEqual([]);
    // A row that says only "Std." between two children names no Section either: the child below is placed by their own Class.
    expect(sections([H, ["Asha Rani", "VIII", "Hari Om"], ["Std."], ["Bina Das", "VIII", "Om Das"]])).toEqual({ sections: ["class-8/-", "class-8/-"], problems: [[3, "notAChild"]], unread: [] });
    // In the "admitted in" column the words say no more than a blank: the child joined in the Class they are in now.
    const admitted = (words: string) => read([["Name", "Class", "Admitted in Class", "Date of Admission"], ["Asha Rani", "VIII-B", words, "06/04/2022"]]);
    for (const words of ["?", "Std."]) {
      const reading = admitted(words);
      expect(reading.unread, words).toEqual([]);
      expect({ problems: reading.problems, notes: reading.notes, records: reading.records }, words).toEqual({ problems: admitted("").problems, notes: admitted("").notes, records: admitted("").records });
    }
  });

  it("never places a child silently by a Section heading a later page prints again (#1019)", () => {
    const H = ["S.No", "Adm No", "Student Name", "DOB", "Father's Name", "Mobile No."];
    const child = (n: number, name: string) => [String(n), `GV/0${50 + n}`, name, "12/05/2013", "", ""];
    // The Class in two cells above a "Section A" page header, both printed again on the next page: the sheet is 8-A's throughout (#1035).
    const twoCells = sections([["Class:", "VIII"], ["Section A"], H, child(1, "Asha Rao"), ["Class:", "VIII"], ["Section A"], H, child(2, "Bina Das")]);
    expect(twoCells).toEqual({ sections: ["class-8/a", "class-8/a"], problems: [], unread: [] });
    // With Section B begun in between, the "Section A" printed again may be a new page's top or Section A again: the child waits.
    const rows = [["Class:", "VIII"], ["Section A"], H, child(1, "Asha Rao"), ["Section B"], child(2, "Bina Das"), ["Class:", "VIII"], ["Section A"], H, child(3, "Ravi Kumar")];
    expect(sections(rows)).toEqual({ sections: ["class-8/a", "class-8/b", null], problems: [[10, "class"]], unread: [["section a", [10]]] });
    expect(sections(rows, [["section a", { kind: "withSection", classWords: "VIII", section: "A" }]]).sections).toEqual(["class-8/a", "class-8/b", "class-8/a"]);
    expect(sections(rows, [["section a", { kind: "none" }]]).sections).toEqual(["class-8/a", "class-8/b", "class-8/b"]);
    // Told the list is Class VIII's, with a page per Section: the third page's child waits rather than staying in Section B.
    const pages = sections([["Section A"], H, child(1, "Asha Rao"), ["Section B"], H, child(2, "Bina Das"), ["Section A"], H, child(3, "Ravi Kumar")], undefined, "VIII");
    expect(pages.sections).toEqual([null, "class-8/b", null]);
    expect(pages.unread).toEqual([["section a", [9]]]);
    // Answered with the Section the words name, the child is placed there.
    const answered = sections([["Section A"], H, child(1, "Asha Rao"), ["Section B"], H, child(2, "Bina Das"), ["Section A"], H, child(3, "Ravi Kumar")], [["section a", { kind: "withSection", classWords: "VIII", section: "A" }]], "VIII");
    expect(answered.sections[2]).toBe("class-8/a");
  });
});

describe("readStudentList, the sheet's own heading above the column headings (#1034, #1035)", () => {
  const H = ["S.No", "Adm No", "Student Name", "DOB", "Father's Name", "Mobile No."];
  const child = (n: number, name: string) => [String(n), `GV/0${50 + n}`, name, "12/05/2013", "", ""];
  const sections = (rows: string[][], classes?: [string, ClassChoice][]) => {
    const reading = read(rows, { admittedOn: "2026-04-06", classes: classes && new Map<string, ClassChoice>(classes) });
    return { sections: reading.children.map((c) => c.sectionId), problems: reading.problems.map((p) => [p.row, p.kind]), unread: reading.unread.map((u) => [u.key, u.rows]) };
  };
  const placed = (...ids: (string | null)[]) => ({ sections: ids, problems: [], unread: [] });

  it("keeps the Section a page break fell in when a title naming only the Class is printed again with the headings (#1034)", () => {
    const sectionsUnder = (title: string[], a: string[], b: string[]) => [title, H, a, child(1, "Asha Rao"), b, child(2, "Bina Das"), title, H, child(3, "Ravi Kumar"), child(4, "Uma Sen")];
    expect(sections(sectionsUnder(["Std 8"], ["Section A"], ["Section B"]))).toEqual(placed("class-8/a", "class-8/b", "class-8/b", "class-8/b"));
    expect(sections(sectionsUnder(["Class VIII"], ["Class VIII-A"], ["Class VIII-B"]))).toEqual(placed("class-8/a", "class-8/b", "class-8/b", "class-8/b"));
    expect(sections(sectionsUnder(["Class :", "VIII"], ["Section A"], ["Section B"]))).toEqual(placed("class-8/a", "class-8/b", "class-8/b", "class-8/b"));
    // The school's name printed above it on every page as well.
    const school = [["Green Valley School"], ["Std 8"], H, ["Section A"], child(1, "Asha Rao"), ["Section B"], child(2, "Bina Das"), ["Green Valley School"], ["Std 8"], H, child(3, "Ravi Kumar")];
    expect(sections(school)).toEqual(placed("class-8/a", "class-8/b", "class-8/b"));
    // Children numbered "STD001", whose numbers start with the title's own word.
    const std = (n: number, name: string) => [String(n), `STD00${n}`, name, "12/05/2013", "", ""];
    const numbered = [["Std 8"], H, ["Section A"], std(1, "Asha Rao"), std(2, "Mira Jain"), ["Section B"], std(3, "Bina Das"), std(4, "Kiran Pal"), ["Std 8"], H, std(5, "Ravi Kumar")];
    expect(sections(numbered)).toEqual(placed("class-8/a", "class-8/a", "class-8/b", "class-8/b", "class-8/b"));
    // The school's name and session in two cells under the title, printed again too: no child's row, and the Section carries on.
    const twoCells = [["Std 8"], ["Green Valley School", "2026-27"], H, ["Section A"], child(1, "Asha Rao"), ["Section B"], child(2, "Bina Das"), ["Std 8"], ["Green Valley School", "2026-27"], H, child(3, "Ravi Kumar")];
    expect(sections(twoCells)).toEqual(placed("class-8/a", "class-8/b", "class-8/b"));
  });

  it("still reads the sheet's heading written again with no headings after it as that heading", () => {
    // Late admissions to 8-A written at the end under its heading again.
    expect(sections([["Class VIII-A"], H, child(1, "Asha Rao"), ["Class VIII-B"], child(2, "Bina Das"), ["Class VIII-A"], child(3, "Ravi Kumar")])).toEqual(
      placed("class-8/a", "class-8/b", "class-8/a"),
    );
    // A title naming only the Class, written again with no headings after it, is Class VIII with no Section named, as before:
    // the child is listed for the Rahat team, never left in Section B.
    expect(sections([["Std 8"], H, ["Section A"], child(1, "Asha Rao"), ["Section B"], child(2, "Bina Das"), ["Std 8"], child(3, "Ravi Kumar")])).toEqual({
      sections: ["class-8/a", "class-8/b", null],
      problems: [[8, "noSection"]],
      unread: [],
    });
  });

  it("reads a Class and Section given above the headings in several cells (#1035)", () => {
    const short = ["Adm No", "Student Name", "Gender"];
    const kids = [["GV/001", "Asha Rani", "F"], ["GV/002", "Bina Das", "F"]];
    const tops: string[][][] = [
      [["Class : VIII", "Section : B"]],
      [["Green Valley School"], ["Class : VIII", "Section : B"]],
      [["Class :", "VIII", "Section :", "B"]],
      [["Class VIII-B", "Class Teacher: Mrs Rao"]],
      [["Class VIII", "", "Section B"]],
    ];
    for (const top of tops) expect(sections([...top, short, ...kids]), JSON.stringify(top)).toEqual(placed("class-8/b", "class-8/b"));
    // Above the headings no cell sits under a column: the row is read where it begins in the Class column too.
    expect(sections([["Class : VIII", "Section : B"], ["Class", "Roll No", "Student Name"], ["", "1", "Asha Rani"], ["", "2", "Bina Das"]])).toEqual(placed("class-8/b", "class-8/b"));
    // A Section in a row of its own, under the Class in two cells.
    expect(sections([["Class :", "VIII"], ["Section :", "B"], short, ...kids])).toEqual(placed("class-8/b", "class-8/b"));
    // A Section's name of more than one word beside "Section" is not taken by itself, above the headings or under them.
    expect(sections([["Class : VIII", "Section : Rose Garden"], short, ...kids]).sections).toEqual([null, null]);
    expect(sections([short, ["Class : VIII", "Section : Rose Garden"], ...kids]).unread).toEqual([["viii rose garden", [3, 4]]]);
    // A row of several cells that names no Class is left alone, as before.
    const school = sections([["Green Valley School", "Session 2026-27"], short, ...kids]);
    expect(school.sections).toEqual([null, null]);
    expect(school.unread).toEqual([]);
    // A word beside the Class that may be a board, a medium or a label is never taken for the Section: the row is left alone.
    for (const top of [["Class : VIII", "Date :", "01/04/2026"], ["Class : VIII", "CBSE"], ["Class : VIII", "Term :", "2"], ["Class:", "VIII", "English"]]) {
      const reading = sections([top, short, ...kids]);
      expect(reading.sections, top.join(" | ")).toEqual([null, null]);
      expect(reading.problems, top.join(" | ")).toEqual([[3, "noClass"], [4, "noClass"]]);
    }
  });
});

describe("readStudentList, a school system's filter line and a Section heading under the next Class (#1043)", () => {
  const H = ["S.No", "Adm No", "Student Name", "DOB", "Father's Name", "Mobile No."];
  const child = (n: number, name: string) => [String(n), `GV/0${50 + n}`, name, "12/05/2013", "", ""];
  const short = ["Adm No", "Student Name", "Gender"];
  const kids = [["GV/001", "Asha Rani", "F"], ["GV/002", "Bina Das", "F"]];
  const withSection = ["Adm No", "Student Name", "Section"];
  const kidsAB = [["GV/001", "Asha Rani", "A"], ["GV/002", "Bina Das", "B"]];
  const sections = (rows: string[][]) => {
    const reading = read(rows, { admittedOn: "2026-04-06" });
    return { sections: reading.children.map((c) => c.sectionId), problems: reading.problems.map((p) => [p.row, p.kind]), unread: reading.unread.map((u) => [u.key, u.rows]) };
  };
  const placed = (...ids: (string | null)[]) => ({ sections: ids, problems: [], unread: [] });

  it("reads words that name no one Section as the Class alone, never as a Section called \"All\"", () => {
    for (const words of ["All", "--All--", "All Sections", "--Select--", "A to D", "A, B", "A-D", "N/A"]) {
      // Above the headings, as the line a school system prints a list's filter on.
      expect(sections([["Class : VIII", `Section : ${words}`], short, ...kids]), words).toEqual(placed("class-8/-", "class-8/-"));
      // With a Section column, each child is placed by it, with no clash.
      expect(sections([["Class : VIII", `Section : ${words}`], withSection, ...kidsAB]), words).toEqual(placed("class-8/a", "class-8/b"));
      // Under the headings, and in one cell, the same.
      expect(sections([short, ["Class : VIII", `Section : ${words}`], ...kids]), words).toEqual(placed("class-8/-", "class-8/-"));
    }
    expect(sections([["Class : VIII Section : All"], short, ...kids])).toEqual(placed("class-8/-", "class-8/-"));
    expect(sections([short, ["Class VIII Section All"], ...kids])).toEqual(placed("class-8/-", "class-8/-"));
    // A child's own Section cell that says "All" says no more than a blank: the child takes the heading's Section.
    expect(sections([["Class VIII-B"], withSection, ["GV/001", "Asha Rani", "All"], ["GV/002", "Bina Das", "B"]])).toEqual(placed("class-8/b", "class-8/b"));
  });

  it("reads no heading from a row that names two Classes", () => {
    for (const top of [["Class VIII", "Class IX", "Class X"], ["Class : VIII", "Class : IX"], ["Class :", "VIII", "Class :", "IX"]]) {
      const reading = sections([top, short, ...kids]);
      expect(reading.sections, top.join(" | ")).toEqual([null, null]);
      expect(reading.problems, top.join(" | ")).toEqual([[3, "noClass"], [4, "noClass"]]);
    }
    // The Class teacher beside the Class names no second Class.
    expect(sections([["Class VIII-B", "Class Teacher: Mrs Rao"], short, ...kids])).toEqual(placed("class-8/b", "class-8/b"));
  });

  it("reads a Section heading under the next Class, or with no headings after it, as that Class's Section", () => {
    // A whole-school list: "Section A" under Class IX is 9-A, never a wait shared by every later Class.
    const school = [["Class VIII"], ["Section A"], H, child(1, "Asha Rao"), ["Class IX"], ["Section A"], child(2, "Bina Das"), ["Class X"], ["Section A"], child(3, "Ravi Kumar")];
    expect(sections(school)).toEqual(placed("class-8/a", "class-9/a", "class-10/a"));
    // Late admissions to 8-A at the end, under its heading again with no headings after it.
    expect(sections([["Class VIII"], ["Section A"], H, child(1, "Asha Rao"), ["Section B"], child(2, "Bina Das"), ["Section A"], child(3, "Ravi Kumar")])).toEqual(
      placed("class-8/a", "class-8/b", "class-8/a"),
    );
    // The same words with the column headings after them, after Section B began, are a new page's top or Section A again: the child waits.
    expect(sections([["Class VIII"], ["Section A"], H, child(1, "Asha Rao"), ["Section B"], child(2, "Bina Das"), ["Section A"], H, child(3, "Ravi Kumar")])).toEqual({
      sections: ["class-8/a", "class-8/b", null],
      problems: [[9, "class"]],
      unread: [["section a", [9]]],
    });
  });
});
