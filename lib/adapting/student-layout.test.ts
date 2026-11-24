import { describe, expect, it } from "vitest";
import type { StudentListAnswers } from "./list-proposals";
import { adoptLayout, layoutAsks, layoutAskText, readsBetter, sampleRows, sampleText, shownCell, showsNumber, type ListRead, type ProposedLayout } from "./student-layout";
import { findHeadings, readColumns, readStudentList } from "./student-list";

/**
 * The pure half of a model reading a student list's layout (A4, part 2):
 * when the model is asked, what it is shown, and how every answer it gives
 * is checked against the sheet before it joins the Rahat team's answers.
 * No model runs here: each answer is written out as the model might give it.
 */

const NONE: StudentListAnswers = { headingsRow: null, columns: null, admittedOn: null, classes: [], under: null, classWord: null };

/** Reads the rows with a set of answers, as readList does. */
function readerFor(rows: string[][]) {
  return (answers: StudentListAnswers): ListRead => {
    const at = answers.headingsRow !== null ? answers.headingsRow - 1 : findHeadings(rows);
    if (at === null || at < 0 || at >= rows.length || !rows[at]!.some((w) => w.trim() !== "")) return null;
    const columns = readColumns(rows[at]!, answers.columns);
    const reading = readStudentList(rows, at, columns, {
      session: { id: "session-2026-27", startsOn: "2026-04-01" },
      ...(answers.admittedOn ? { admittedOn: answers.admittedOn } : {}),
      classes: new Map(answers.classes.map((a) => [a.key, a.choice])),
      ...(answers.under ? { under: answers.under } : {}),
      ...(answers.classWord ? { classWord: answers.classWord } : {}),
    });
    return { headings: at, columns, reading };
  };
}

const layout = (over: Partial<ProposedLayout> = {}): ProposedLayout => ({ headings_row: null, columns: [], classes: [], under: null, unsure: [], ...over });

/** Asks the code what is left, then checks the model's answer as readList does. */
function adopt(rows: string[][], proposed: ProposedLayout, answers: StudentListAnswers = NONE, fileName = "list.csv") {
  const read = readerFor(rows);
  const first = read(answers);
  const asks = layoutAsks(first, answers);
  if (!asks) throw new Error("nothing was left to ask");
  return { first, asks, ...adoptLayout(proposed, { rows, answers, first, asks, fileName, read }) };
}

// Headings the code does not know: "Learner", "Form" and "Group".
const ODD_HEADINGS = [
  ["Learner", "Form", "Group", "Date of Admission"],
  ["Asha Rani", "8", "B", "06/04/2026"],
  ["Ravi Kumar", "8", "A", "06/04/2026"],
];

// A Class the code cannot read by itself.
const PREP = [
  ["Name", "Class", "Section", "Date of Admission"],
  ["Rose Thomas", "Prep-II", "A", "06/04/2026"],
  ["Kabir Jain", "VIII", "A", "06/04/2026"],
];

// A list for one Section, which only its file's name gives.
const ONE_SECTION = [
  ["Green Valley School - Student List"],
  ["Name", "Date of Admission"],
  ["Asha Rani", "06/04/2026"],
  ["Ravi Kumar", "06/04/2026"],
];

describe("when the model is asked", () => {
  it("is not asked when the code read everything", () => {
    const rows = [["Name", "Class", "Section", "Date of Admission"], ["Asha Rani", "VIII", "B", "06/04/2026"]];
    expect(layoutAsks(readerFor(rows)(NONE), NONE)).toBeNull();
  });

  it("is asked for the headings, the columns and the Classes where no headings were found", () => {
    expect(layoutAsks(readerFor(ODD_HEADINGS)(NONE), NONE)).toEqual({ headingsRow: true, columns: true, classes: true, under: false });
  });

  it("is asked only for the Class words where they alone are left", () => {
    expect(layoutAsks(readerFor(PREP)(NONE), NONE)).toEqual({ headingsRow: false, columns: false, classes: true, under: false });
  });

  it("is not asked for words the Rahat team answered", () => {
    const answers: StudentListAnswers = { ...NONE, classes: [{ key: "prep ii", words: "Prep-II", choice: { kind: "named", level: -1 } }] };
    expect(layoutAsks(readerFor(PREP)(answers), answers)).toBeNull();
  });

  it("is asked for the columns and the sheet's Class where rows name no Class", () => {
    expect(layoutAsks(readerFor(ONE_SECTION)(NONE), NONE)).toEqual({ headingsRow: false, columns: true, classes: true, under: true });
  });

  it("is not asked when the headings row the Rahat team named is empty: that row is theirs to correct", () => {
    const answers: StudentListAnswers = { ...NONE, headingsRow: 40 };
    expect(layoutAsks(readerFor(PREP)(answers), answers)).toBeNull();
  });

  it("is not asked for the headings or the columns the Rahat team gave", () => {
    const answers: StudentListAnswers = { ...NONE, columns: ["name", "skip"] };
    expect(layoutAsks(readerFor(ONE_SECTION)(answers), answers)).toEqual({ headingsRow: false, columns: false, classes: false, under: true });
  });
});

describe("what the model is shown", () => {
  it("hides a phone number's digits after the first two and an email's name, and keeps dates", () => {
    expect(shownCell("+91 98100 00002")).toBe("91XXXXXXXXXX");
    expect(shownCell("98100 00001")).toBe("98XXXXXXXX");
    expect(shownCell("das.family@example.test")).toBe("…@example.test");
    // Both parents' emails in one cell: every email's name is hidden, however they are joined; where nothing
    // parts them, the first one's domain goes too.
    for (const joined of [" / ", ", ", " & "]) expect(shownCell(`father@gmail.com${joined}mother@gmail.com`)).toBe(`…@gmail.com${joined}…@gmail.com`);
    for (const joined of ["/", "|", "&", ".", "-", ",", ";"]) expect(shownCell(`father@gmail.com${joined}mother@gmail.com`)).toBe("…@…@gmail.com");
    expect(shownCell("rakesh.kumar@gmail.com|sunita@yahoo.com")).toBe("…@…@yahoo.com");
    expect(shownCell("Rakesh <rakesh@gmail.com>")).toBe("Rakesh …@gmail.com>");
    // A typing slip, a name with "&" or "/", and an email in Hindi keep no name either.
    expect(shownCell("rakesh@.gmail.com")).toBe("…@.gmail.com");
    expect(shownCell("ram&sita@gmail.com")).toBe("…@gmail.com");
    expect(shownCell("a/b@x.com")).toBe("…@x.com");
    expect(shownCell("राकेश@उदाहरण.भारत")).toBe("…@उदाहरण.भारत");
    // A space typed before the "@", a non-breaking one included, or a comma typed for a dot.
    expect(shownCell("ramesh.kumar @gmail.com")).toBe("…@gmail.com");
    expect(shownCell("ramesh.kumar @ gmail.com")).toBe("…@ gmail.com");
    expect(shownCell("ramesh.kumar\u00a0@gmail.com")).toBe("…@gmail.com");
    expect(shownCell("rakesh @gmail.com, sunita @yahoo.com")).toBe("…@gmail.com, …@yahoo.com");
    expect(shownCell("ramesh,kumar@gmail.com")).toBe("…@gmail.com");
    expect(shownCell("12/05/2013")).toBe("12/05/2013");
    expect(shownCell("2013-11-30")).toBe("2013-11-30");
    expect(shownCell("GV/2019/014")).toBe("GV/2019/014");
    expect(shownCell("98765-43210")).toBe("98XXXXXXXX");
    expect(shownCell("987-654-3210")).toBe("98XXXXXXXX");
    expect(shownCell("98765.43210")).toBe("98XXXXXXXX");
    expect(shownCell("(011) 2345 6789")).toBe("01XXXXXXXXX");
    expect(shownCell("30-11-2013")).toBe("30-11-2013");
    expect(shownCell("30.11.2013")).toBe("30.11.2013");
    expect(shownCell("  Aarav   Sharma ")).toBe("Aarav Sharma");
    expect(Array.from(shownCell("x".repeat(100)))).toHaveLength(60);
  });

  it("shows the title, the headings, the first rows and the rows the code could not place, with a mark where rows are skipped", () => {
    const rows = [
      ["Green Valley Public School"],
      [],
      ["Name", "Class", "Father's Mobile", "Date of Admission"],
      ...Array.from({ length: 8 }, (_, i) => [`Child ${String.fromCharCode(65 + i)}`, "VIII", "9810000001", "06/04/2026"]),
      ["Rose Thomas", "Prep-II", "9810000002", "06/04/2026"],
    ];
    const first = readerFor(rows)(NONE);
    const picked = sampleRows(rows, first);
    expect(picked).toEqual([0, 2, 3, 4, 5, 6, 7, 11]);
    const text = sampleText(rows, picked);
    expect(text.split("\n")).toEqual([
      'Row 1: A "Green Valley Public School"',
      "…",
      'Row 3: A "Name" | B "Class" | C "Father\'s Mobile" | D "Date of Admission"',
      'Row 4: A "Child A" | B "VIII" | C "98XXXXXXXX" | D "06/04/2026"',
      'Row 5: A "Child B" | B "VIII" | C "98XXXXXXXX" | D "06/04/2026"',
      'Row 6: A "Child C" | B "VIII" | C "98XXXXXXXX" | D "06/04/2026"',
      'Row 7: A "Child D" | B "VIII" | C "98XXXXXXXX" | D "06/04/2026"',
      'Row 8: A "Child E" | B "VIII" | C "98XXXXXXXX" | D "06/04/2026"',
      "…",
      'Row 12: A "Rose Thomas" | B "Prep-II" | C "98XXXXXXXX" | D "06/04/2026"',
    ]);
  });

  it("tells the model what the code read, what the team answered, and only what to answer", () => {
    const answers: StudentListAnswers = { ...NONE, admittedOn: "2026-04-01" };
    const first = readerFor(PREP)(answers);
    const text = layoutAskText(PREP, first, answers, layoutAsks(first, answers)!, "class lists.csv");
    expect(text).toContain('The file: "class lists.csv".');
    expect(text).toContain("- The headings are on row 1.");
    expect(text).toContain('- Words it could not read as a Class: "Prep-II" (rows 2).');
    expect(text).toContain("Answer: classes. Leave everything else empty or null.");
    // The roles are listed only when the columns are asked for.
    expect(text).not.toContain("What a column can hold");
    const odd = readerFor(ODD_HEADINGS)(NONE);
    const asked = layoutAskText(ODD_HEADINGS, odd, NONE, layoutAsks(odd, NONE)!, "list.csv");
    expect(asked).toContain("- It found no row of headings it knows.");
    expect(asked).toContain("Answer: headings_row, columns, classes.");
    expect(asked).toContain("- admissionNo: the admission, registration, scholar or student ID number");
  });
});

describe("checking the model's answer", () => {
  it("takes a headings row and columns the code could not find, and the list reads", () => {
    const got = adopt(
      ODD_HEADINGS,
      layout({ headings_row: 1, columns: [{ column: "A", holds: "name" }, { column: "B", holds: "class" }, { column: "c", holds: "section" }] }),
    );
    expect(got.first).toBeNull();
    expect(got.answers).toEqual({ ...NONE, headingsRow: 1, columns: ["name", "class", "section", "admittedOn"] });
    expect(got.read?.reading.records.children).toHaveLength(2);
    expect(got.note).toEqual({ read: true, proposed: [{ what: "headingsRow", row: 1 }, { what: "columns", letters: ["A", "B", "C"] }], unsure: [], dropped: [] });
  });

  it("takes an answer for Class words the code could not read, and places the child", () => {
    const got = adopt(PREP, layout({ classes: [{ words: "Prep-II", kind: "named", level: -1, short_name: null, class_words: null, section: null }] }));
    expect(got.answers.classes).toEqual([{ key: "prep ii", words: "Prep-II", choice: { kind: "named", level: -1 } }]);
    expect(got.read?.reading.records.children).toHaveLength(2);
    expect(got.note).toEqual({ read: true, proposed: [{ what: "class", key: "prep ii", words: "Prep-II" }], unsure: [], dropped: [] });
  });

  it("passes over words the code read by itself, without a note", () => {
    const got = adopt(
      PREP,
      layout({
        classes: [
          { words: "VIII", kind: "numbered", level: 8, short_name: null, class_words: null, section: null },
          { words: "Prep-II", kind: "named", level: 0, short_name: null, class_words: null, section: null },
        ],
      }),
    );
    expect(got.answers.classes.map((a) => a.key)).toEqual(["prep ii"]);
    expect(got.note.read && got.note.dropped).toEqual([]);
  });

  it("leaves out a Class I to XII for words that show no such number", () => {
    const got = adopt(PREP, layout({ classes: [{ words: "Prep-II", kind: "numbered", level: 8, short_name: null, class_words: null, section: null }] }));
    expect(got.answers).toBe(NONE);
    expect(got.note).toEqual({ read: true, proposed: [], unsure: [], dropped: [{ what: "class", words: "Prep-II", why: "noNumber" }] });
  });

  it("leaves out a Class of the school's own placed after Class I, and a Section the words do not hold", () => {
    const after = adopt(PREP, layout({ classes: [{ words: "Prep-II", kind: "named", level: 3, short_name: null, class_words: null, section: null }] }));
    expect(after.note.read && after.note.dropped).toEqual([{ what: "class", words: "Prep-II", why: "bad" }]);
    const section = adopt(PREP, layout({ classes: [{ words: "Prep-II", kind: "with_section", level: null, short_name: null, class_words: "Prep", section: "Rose" }] }));
    expect(section.answers).toBe(NONE);
    expect(section.note.read && section.note.dropped).toEqual([{ what: "class", words: "Prep-II", why: "notInSheet" }]);
  });

  it("leaves out a Class of the school's own for words that show a Class I to XII, and keeps one for words before Class I", () => {
    const rows = [["Name", "Class", "Date of Admission"], ["Asha Rani", "Rose House 8", "06/04/2026"], ["Ravi Kumar", "KG Lotus 2", "06/04/2026"]];
    expect(readerFor(rows)(NONE)?.reading.unread.map((u) => u.words)).toEqual(["Rose House 8", "KG Lotus 2"]);
    const named = (words: string) => ({ words, kind: "named" as const, level: 0, short_name: null, class_words: null, section: null });
    const got = adopt(rows, layout({ classes: [named("Rose House 8"), named("KG Lotus 2")] }));
    expect(got.answers.classes).toEqual([{ key: "kg lotus 2", words: "KG Lotus 2", choice: { kind: "named", level: 0 } }]);
    expect(got.note.read && got.note.dropped).toEqual([{ what: "class", words: "Rose House 8", why: "showsNumber" }]);
  });

  it("takes the sheet's Class and Section from its file's name, and never one the sheet and its name do not show", () => {
    const got = adopt(ONE_SECTION, layout({ under: "VIII-B" }), NONE, "VIII-B students.xlsx");
    expect(got.answers.under).toBe("VIII-B");
    expect(got.read?.reading.records.children).toHaveLength(2);
    expect(got.note.read && got.note.proposed).toEqual([{ what: "under", words: "VIII-B" }]);
    const made = adopt(ONE_SECTION, layout({ under: "IX-A" }), NONE, "VIII-B students.xlsx");
    expect(made.answers).toBe(NONE);
    expect(made.note.read && made.note.dropped).toEqual([{ what: "under", words: "IX-A", why: "notInSheet" }]);
  });

  it("leaves out a headings row the sheet does not have, and a column no heading names", () => {
    const got = adopt(
      ODD_HEADINGS,
      layout({ headings_row: 99, columns: [{ column: "A", holds: "name" }] }),
    );
    expect(got.answers).toBe(NONE);
    expect(got.read).toBeNull();
    expect(got.note.read && got.note.dropped).toEqual([
      { what: "headingsRow", words: "99", why: "notInSheet" },
      { what: "columns", words: "", why: "notInSheet" },
    ]);
    const stray = adopt(ODD_HEADINGS, layout({ headings_row: 1, columns: [{ column: "A", holds: "name" }, { column: "B", holds: "class" }, { column: "Z", holds: "section" }] }));
    expect(stray.answers.columns).toEqual(["name", "class", "skip", "admittedOn"]);
    expect(stray.note.read && stray.note.dropped).toEqual([{ what: "columns", words: "Z", why: "notInSheet" }]);
  });

  it("leaves out a reading that places no more children: a children's row taken for the headings", () => {
    const got = adopt(ODD_HEADINGS, layout({ headings_row: 2 }));
    expect(got.answers).toBe(NONE);
    expect(got.read).toBeNull();
    expect(got.note).toEqual({ read: true, proposed: [], unsure: [], dropped: [{ what: "headingsRow", words: "2", why: "readNoBetter" }] });
  });

  it("keeps the sheet's Class and Section when the columns it proposed read worse", () => {
    const got = adopt(ONE_SECTION, layout({ columns: [{ column: "A", holds: "skip" }], under: "VIII-B" }), NONE, "VIII-B.csv");
    // Without a name column no child reads, so the columns are left out, and the sheet's Section is kept on the code's own columns.
    expect(got.answers).toEqual({ ...NONE, under: "VIII-B" });
    expect(got.read?.reading.records.children).toHaveLength(2);
    expect(got.note.read && got.note.proposed).toEqual([{ what: "under", words: "VIII-B" }]);
    expect(got.note.read && got.note.dropped).toEqual([{ what: "columns", words: "A", why: "readNoBetter" }]);
  });

  it("never keeps a column the code had named that the model relabelled for nothing, beside an answer that helped", () => {
    const rows = [
      ["Green Valley School - Student List"],
      ["Name", "Father's Mobile", "Mother's Mobile", "Date of Admission"],
      ["Asha Rani", "9810000001", "9810000002", "06/04/2026"],
      ["Ravi Kumar", "9810000003", "9810000004", "06/04/2026"],
    ];
    const got = adopt(rows, layout({ columns: [{ column: "B", holds: "motherPhone" }, { column: "C", holds: "fatherPhone" }], under: "VIII-B" }), NONE, "VIII-B.xlsx");
    expect(got.answers).toEqual({ ...NONE, under: "VIII-B" });
    expect(got.read?.reading.records.children).toHaveLength(2);
    expect(got.note.read && got.note.proposed).toEqual([{ what: "under", words: "VIII-B" }]);
    expect(got.note.read && got.note.dropped).toEqual([{ what: "columns", words: "B, C", why: "readNoBetter" }]);
  });

  it("takes the sheet's Class only as whole words of its title or file's name", () => {
    const rows = [["Vivekananda Vidyalaya Student List"], ...ONE_SECTION.slice(1)];
    const made = adopt(rows, layout({ under: "V-A" }), NONE, "students.xlsx");
    expect(made.note.read && made.note.dropped).toEqual([{ what: "under", words: "V-A", why: "notInSheet" }]);
    const joined = adopt(rows, layout({ under: "8-B" }), NONE, "8B.xlsx");
    expect(joined.answers.under).toBe("8-B");
  });

  it("takes a Class with its Section only as whole words of the words it answers", () => {
    const rows = [["Name", "Class", "Date of Admission"], ["Asha Rani", "Rose House 8", "06/04/2026"]];
    const first = readerFor(rows)(NONE);
    expect(first?.reading.unread.map((u) => u.words)).toEqual(["Rose House 8"]);
    const part = adopt(rows, layout({ classes: [{ words: "Rose House 8", kind: "with_section", level: null, short_name: null, class_words: "8", section: "Ho" }] }));
    expect(part.note.read && part.note.dropped).toEqual([{ what: "class", words: "Rose House 8", why: "notInSheet" }]);
    const whole = adopt(rows, layout({ classes: [{ words: "Rose House 8", kind: "with_section", level: null, short_name: null, class_words: "8", section: "Rose" }] }));
    expect(whole.answers.classes).toEqual([{ key: "rose house 8", words: "Rose House 8", choice: { kind: "withSection", classWords: "8", section: "Rose" } }]);
    expect(whole.read?.reading.records.children).toHaveLength(1);
  });

  it("matches an answer for long words on the words as the model was shown them", () => {
    const long = "Rose House of the Senior Wing, Morning Shift, Session 2026-27, Class 8";
    const rows = [["Name", "Class", "Date of Admission"], ["Asha Rani", long, "06/04/2026"]];
    expect(readerFor(rows)(NONE)?.reading.unread.map((u) => u.words)).toEqual([long]);
    const got = adopt(rows, layout({ classes: [{ words: shownCell(long), kind: "with_section", level: null, short_name: null, class_words: "Class 8", section: "Rose" }] }));
    expect(got.answers.classes.map((a) => a.words)).toEqual([long]);
    expect(got.read?.reading.records.children).toHaveLength(1);
  });

  it("leaves out a Class I to XII for a Class before Class I that ends in a numeral", () => {
    const got = adopt(PREP, layout({ classes: [{ words: "Prep-II", kind: "numbered", level: 2, short_name: null, class_words: null, section: null }] }));
    expect(got.answers).toBe(NONE);
    expect(got.note.read && got.note.dropped).toEqual([{ what: "class", words: "Prep-II", why: "noNumber" }]);
  });

  it("says each answer left out when nothing it proposed reads better, Class answers included", () => {
    const rows = [["Learner", "Form"], ["Asha Rani", "Prep-II"]];
    const got = adopt(rows, layout({ headings_row: 1, columns: [{ column: "A", holds: "name" }, { column: "B", holds: "class" }], classes: [{ words: "Prep-II", kind: "named", level: -1, short_name: null, class_words: null, section: null }] }));
    // No admission day in the list, so no child reads either way.
    expect(got.read).toBeNull();
    expect(got.note).toEqual({
      read: true,
      proposed: [],
      unsure: [],
      dropped: [
        { what: "headingsRow", words: "1", why: "readNoBetter" },
        { what: "columns", words: "A, B", why: "readNoBetter" },
        { what: "class", words: "Prep-II", why: "readNoBetter" },
      ],
    });
  });

  it("keeps the model's own notes, trimmed and at most ten", () => {
    const got = adopt(PREP, layout({ unsure: Array.from({ length: 12 }, (_, i) => ({ about: ` Row ${i + 2} `, why: "x".repeat(400) })) }));
    if (!got.note.read) throw new Error("read");
    expect(got.note.unsure).toHaveLength(10);
    expect(got.note.unsure[0]).toEqual({ about: "Row 2", why: "x".repeat(300) });
  });
});

/**
 * Answers the model gave in the paid try of 24 November 2026 (A4, part 2), on
 * sheets of lib/adapting/student-list.test.ts, that the code had thrown away:
 * a Class of the school's own with its Section, and the Section left in the
 * Class words. Each answer here is copied as the model gave it.
 */
describe("answers with a Section, as the model gave them in the paid try", () => {
  // As in lib/adapting/student-list.test.ts, "headings as schools keep them": no admission day in the list, so one is answered.
  const H = ["S.No", "Adm No", "Student Name", "DOB", "Father's Name", "Mobile No."];
  const child = (n: number, name: string) => [String(n), `GV/0${50 + n}`, name, "12/05/2013", "", ""];
  const ON: StudentListAnswers = { ...NONE, admittedOn: "2026-04-06" };
  const withSection = (words: string, classWords: string | null, section: string | null, level: number | null = null) => ({ words, kind: "with_section" as const, level, short_name: null, class_words: classWords, section });
  const sectionsOf = (got: ReturnType<typeof adopt>) => got.read?.reading.children.map((c) => c.sectionId);

  it("reads a Class of the school's own with its Section, and proposes the Class on its own for the Rahat team to check", () => {
    // Sheet 201 of the try.
    const rows = [H, ["KG Lotus House"], child(1, "Asha Rani"), ["KG Rose"], child(2, "Ravi Kumar")];
    const got = adopt(rows, layout({ classes: [withSection("KG Lotus House", "KG", "Lotus House"), withSection("KG Rose", "KG", "Rose")] }), ON);
    expect(got.first?.reading.records.children).toHaveLength(0);
    expect(sectionsOf(got)).toEqual(["class-w-kg/lotus-house", "class-w-kg/rose"]);
    expect(got.answers.classes).toEqual([
      { key: "kg lotus house", words: "KG Lotus House", choice: { kind: "withSection", classWords: "KG", section: "Lotus House" } },
      { key: "kg rose", words: "KG Rose", choice: { kind: "withSection", classWords: "KG", section: "Rose" } },
      // "KG" may be LKG or UKG: the model gave no level, so none is given, and the page shows the answer as Rahat's.
      { key: "kg", words: "KG", choice: { kind: "named", level: null } },
    ]);
    expect(got.note).toEqual({
      read: true,
      proposed: [
        { what: "class", key: "kg lotus house", words: "KG Lotus House" },
        { what: "class", key: "kg rose", words: "KG Rose" },
        { what: "class", key: "kg", words: "KG" },
      ],
      unsure: [],
      dropped: [],
    });
  });

  it("reads every heading of a list whose Classes the code cannot read alone", () => {
    // Sheet 81 of the try: the test answered "kg" -1, "prep ii" 0 and "senior" 12; the model's answers place the same children, in Classes of the school's own.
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
    const got = adopt(rows, layout({ classes: [withSection("KG A", "KG", "A"), withSection("Class Prep-II B", "Class Prep-II", "B"), withSection("Std Senior C", "Std Senior", "C")] }));
    expect(sectionsOf(got)).toEqual(["class-m2/a", "class-w-kg/a", "class-w-prep-ii/b", "class-9/a", "class-w-senior/c"]);
    expect(got.read?.reading.problems).toEqual([]);
    expect(got.answers.classes.map((a) => [a.key, a.choice.kind])).toEqual([
      ["kg a", "withSection"],
      ["prep ii b", "withSection"],
      ["senior c", "withSection"],
      ["kg", "named"],
      ["prep ii", "named"],
      ["senior", "named"],
    ]);
  });

  it("reads the Class words without the Section the model left at their end", () => {
    // Sheet 166 of the try: one word that is not the Section beside "Class IX-A".
    const rao = [H, ["Class IX-A", "Rao"], child(1, "Asha Rani"), ["Class IX", "A", "Rao"], child(2, "Ravi Kumar")];
    const got = adopt(rao, layout({ classes: [withSection("Class IX-A Rao", "Class IX-A", "A")] }), ON);
    expect(sectionsOf(got)).toEqual(["class-9/a", "class-9/a"]);
    expect(got.answers.classes).toEqual([{ key: "ix a rao", words: "Class IX-A Rao", choice: { kind: "withSection", classWords: "Class IX", section: "A" } }]);
    // Sheet 200 of the try: a title's words in the list itself.
    const title = [H, ["Class VII-A"], child(1, "Asha Rani"), ["Class VIII-B Student List"], child(2, "Ravi Kumar")];
    const list = adopt(title, layout({ classes: [withSection("Class VIII-B Student List", "Class VIII-B", "B")] }), ON);
    expect(sectionsOf(list)).toEqual(["class-7/a", "class-8/b"]);
    expect(list.answers.classes.map((a) => a.choice)).toEqual([{ kind: "withSection", classWords: "Class VIII", section: "B" }]);
  });

  it("takes the model's own answer for the Class words over one of its own, and the level it gives one before Class I", () => {
    const rows = [H, ["KG"], ["Section A"], child(1, "Asha Rani"), ["KG Rose"], child(2, "Ravi Kumar")];
    const answered = adopt(rows, layout({ classes: [{ words: "KG", kind: "named", level: -1, short_name: null, class_words: null, section: null }, withSection("KG Rose", "KG", "Rose")] }), ON);
    expect(answered.answers.classes).toEqual([
      { key: "kg", words: "KG", choice: { kind: "named", level: -1 } },
      { key: "kg rose", words: "KG Rose", choice: { kind: "withSection", classWords: "KG", section: "Rose" } },
    ]);
    expect(sectionsOf(answered)).toEqual(["class-w-kg/a", "class-w-kg/rose"]);
    // Words the model left unanswered take the answer made for the Class words, with the level it gave; a level after Class I is no level.
    const leveled = adopt(rows, layout({ classes: [withSection("KG Rose", "KG", "Rose", 0)] }), ON);
    expect(leveled.answers.classes.find((a) => a.key === "kg")).toEqual({ key: "kg", words: "KG", choice: { kind: "named", level: 0 } });
    expect(sectionsOf(leveled)).toEqual(["class-w-kg/a", "class-w-kg/rose"]);
    const after = adopt(rows, layout({ classes: [withSection("KG Rose", "KG", "Rose", 3)] }), ON);
    expect(after.answers.classes.find((a) => a.key === "kg")?.choice).toEqual({ kind: "named", level: null });
  });

  it("never makes a Class of the school's own of words that show a Class I to XII", () => {
    const rows = [["Name", "Class", "Date of Admission"], ["Asha Rani", "Rose House Eighth Std", "06/04/2026"]];
    expect(readerFor(rows)(NONE)?.reading.unread.map((u) => u.key)).toEqual(["rose house eighth std"]);
    const got = adopt(rows, layout({ classes: [withSection("Rose House Eighth Std", "Eighth Std", "Rose House")] }));
    expect(got.answers).toBe(NONE);
    expect(got.note.read && got.note.dropped).toEqual([{ what: "class", words: "Rose House Eighth Std", why: "readNoBetter" }]);
  });

  it("never makes a Class of the school's own of a Class and Section written together", () => {
    const rows = [["Name", "Class", "Date of Admission"], ["Asha Rani", "8B Science", "06/04/2026"], ["Ravi Kumar", "VIIIB Arts", "06/04/2026"]];
    expect(readerFor(rows)(NONE)?.reading.unread.map((u) => u.key)).toEqual(["8b science", "viiib arts"]);
    const got = adopt(rows, layout({ classes: [withSection("8B Science", "8B", "Science"), withSection("VIIIB Arts", "VIIIB", "Arts")] }));
    expect(got.answers.classes.filter((a) => a.choice.kind === "named")).toEqual([]);
    expect(got.note.read && got.note.proposed.map((p) => p.what === "class" && p.key)).not.toContain("8b");
    expect(got.note.read && got.note.proposed.map((p) => p.what === "class" && p.key)).not.toContain("viiib");
  });

  it("leaves a numeral after a Class known by its name in the Class words, and drops an answer that also calls it the Section", () => {
    const rows = [H, ["Class Prep-II"], child(1, "Asha Rani"), ["Montessori 2"], child(2, "Ravi Kumar")];
    expect(readerFor(rows)(ON)?.reading.unread.map((u) => u.key)).toEqual(["prep ii", "montessori 2"]);
    const got = adopt(rows, layout({ classes: [withSection("Class Prep-II", "Class Prep-II", "II"), withSection("Montessori 2", "Montessori 2", "2")] }), ON);
    expect(got.answers).toBe(ON);
    expect(got.note.read && got.note.dropped).toEqual([
      { what: "class", words: "Class Prep-II", why: "bad" },
      { what: "class", words: "Montessori 2", why: "bad" },
    ]);
  });

  it("gives the Class of the school's own no short name, which the model gave for the Class and Section together", () => {
    const rows = [H, ["KG Lotus House"], child(1, "Asha Rani")];
    const got = adopt(rows, layout({ classes: [{ ...withSection("KG Lotus House", "KG", "Lotus House"), short_name: "KG-LH" }] }), ON);
    expect(got.answers.classes.find((a) => a.key === "kg")).toEqual({ key: "kg", words: "KG", choice: { kind: "named", level: null } });
  });

  it("takes the model's last answer for the same words, with a Section or not", () => {
    const rows = [H, ["KG Rose"], child(1, "Asha Rani")];
    const remark = adopt(rows, layout({ classes: [withSection("KG Rose", "KG", "Rose"), { words: "KG Rose", kind: "none", level: null, short_name: null, class_words: null, section: null }] }), ON);
    expect(remark.answers.classes.map((a) => a.choice.kind)).not.toContain("withSection");
    expect(remark.answers.classes.map((a) => a.key)).not.toContain("kg");
    const corrected = adopt(rows, layout({ classes: [{ words: "KG Rose", kind: "none", level: null, short_name: null, class_words: null, section: null }, withSection("KG Rose", "KG", "Rose")] }), ON);
    expect(sectionsOf(corrected)).toEqual(["class-w-kg/rose"]);
  });

  it("takes away the Class of the school's own with the answers it was made for, unless it reads better with it", () => {
    // A made-up reading where every answer places the same children: the answer for "Rose Wing" leaves fewer rows to fix,
    // the answer for "KG Lotus" one more, and the Class "KG" alone changes nothing. "KG Lotus" goes, and the Class made for it goes with it.
    const rows = [H, ["Rose Wing"], child(1, "Asha Rani"), ["KG Lotus"], child(2, "Ravi Kumar")];
    const base = readerFor(rows);
    expect(base(ON)?.reading.unread.map((u) => u.key)).toEqual(["rose wing", "kg lotus"]);
    const children = base(ON)!.reading.records.children;
    const problem = base(ON)!.reading.problems[0]!;
    const read = (answers: StudentListAnswers): ListRead => {
      const got = base(answers);
      if (got === null) return null;
      const keys = new Set(answers.classes.map((a) => a.key));
      const rowsToFix = 3 - (keys.has("rose wing") ? 2 : 0) + (keys.has("kg lotus") ? 1 : 0);
      const problems = Array.from({ length: rowsToFix }, (_, i) => ({ ...problem, row: 90 + i }));
      return { ...got, reading: { ...got.reading, records: { ...got.reading.records, children }, problems } };
    };
    const first = read(ON);
    const asks = layoutAsks(first, ON);
    if (!asks) throw new Error("nothing was left to ask");
    const rose = { words: "Rose Wing", kind: "named" as const, level: -1, short_name: null, class_words: null, section: null };
    const got = adoptLayout(layout({ classes: [rose, withSection("KG Lotus", "KG", "Lotus")] }), { rows, answers: ON, first, asks, fileName: "list.csv", read });
    expect(got.answers.classes.map((a) => a.key)).toEqual(["rose wing"]);
    expect(got.note.read && got.note.dropped.map((d) => d.words)).toEqual(["KG Lotus", "KG"]);
  });
});

describe("the small checks", () => {
  it("knows the number of a Class in its words", () => {
    expect(showsNumber("8th", 8)).toBe(true);
    expect(showsNumber("Class VIII Science", 8)).toBe(true);
    expect(showsNumber("Eighth", 8)).toBe(true);
    expect(showsNumber("Std. eight", 8)).toBe(true);
    expect(showsNumber("Prep-II", 8)).toBe(false);
    expect(showsNumber("18", 8)).toBe(false);
    expect(showsNumber("Prep-II", 2)).toBe(false);
    expect(showsNumber("KG 2", 2)).toBe(false);
  });

  it("calls a reading better only when it places more children, or as many with fewer rows to fix", () => {
    const read = readerFor(PREP);
    const none = read(NONE);
    const answered = read({ ...NONE, classes: [{ key: "prep ii", words: "Prep-II", choice: { kind: "named", level: -1 } }] });
    expect(readsBetter(answered, none)).toBe(true);
    expect(readsBetter(none, answered)).toBe(false);
    expect(readsBetter(none, none)).toBe(false);
    expect(readsBetter(none, null)).toBe(true);
    expect(readsBetter(null, none)).toBe(false);
  });
});
