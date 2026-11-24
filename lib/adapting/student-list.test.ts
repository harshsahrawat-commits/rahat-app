import { describe, expect, it } from "vitest";
import { checkRecord } from "../../scripts/school-import/package.mjs";
import {
  columnProblems,
  classKey,
  findHeadings,
  guessColumn,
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
    // "Prep-II" may be a Class of its own or Prep's Section II, so Rahat does not say.
    for (const words of ["KG", "Kindergarten", "Balvatika", "13", "0", "Prep-II", "Nursery 2", "LKG X", "Senior", "Class"]) {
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
    expect(reading.records.children).toEqual([
      { id: "GV/2019/014", full_name: "Aarav Sharma", admission_no: "GV/2019/014", date_of_birth: "2013-05-12", father_name: "Mr. Rajesh Sharma", mother_name: "Mrs. Neha Sharma", admitted_on: "2019-04-01", class_on_admission: "class-8" },
      { id: "GV/2021/101", full_name: "Diya Sharma", admission_no: "GV/2021/101", date_of_birth: "2016-09-03", father_name: "Mr. Rajesh Sharma", mother_name: "Mrs. Neha Sharma", admitted_on: "2021-04-05", class_on_admission: "class-5" },
      { id: "GV/2026/007", full_name: "Kabir Khan", admission_no: "GV/2026/007", date_of_birth: "2013-11-30", father_name: "Imran Khan", admitted_on: "2026-04-06", class_on_admission: "class-8" },
      { id: "GV/2026/008", full_name: "Meera Nair", admission_no: "GV/2026/008", date_of_birth: "2021-01-01", mother_name: "Lakshmi Nair", admitted_on: "2026-04-06", class_on_admission: "class-0" },
      { id: "GV/2024/050", full_name: "Rohan Das", admission_no: "GV/2024/050", father_name: "Sunil Das", mother_name: "Rina Das", admitted_on: "2024-07-10", class_on_admission: "class-8" },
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
    expect(named.notes).toEqual([
      { kind: "admittedOnChosen", rows: [2] },
      // The list has no column for a parent, and says so for every child it wrote.
      { kind: "noParent", rows: [2, 3] },
    ]);
    // A named day that is not a day is no day.
    expect(read(rows, { admittedOn: "1 April" }).problems).toContainEqual({ row: 2, kind: "noAdmissionDay" });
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
      { row: 15, kind: "notAChild", words: "45" },
      { row: 16, kind: "noClass" },
    ]);
    // The rows under a lone cell carry its words, for the Rahat team to say which Class they are, or to correct the sheet.
    expect(reading.unread).toEqual([
      { words: "Nur Jahan", key: "nur jahan", rows: [12] },
      { words: "8th Rose", key: "8th rose", rows: [14] },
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
