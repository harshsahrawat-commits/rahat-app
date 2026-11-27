import { describe, expect, it } from "vitest";
import { classComparison, type ClassSectionInput } from "./class-analytics";
import type { AnalysisTest } from "./section-analytics";
import type { MarkValue } from "./sheet";

const term2 = { id: "t2", startsOn: "2026-10-01", endsOn: "2027-03-31" };
const test = (id: string, name: string, subjectId: string, maxMarks: number, conductedOn: string | null, termId: string | null = "t2"): AnalysisTest => ({
  id,
  name,
  conductedOn,
  maxMarks,
  termId,
  subjectId,
});
const m = (value: number): MarkValue => ({ kind: "marks", value });
const absent: MarkValue = { kind: "absent" };

// 9-A: Maths half-yearly and a unit test, English half-yearly. 9-B: Maths
// "half-yearly " (another spelling) and an older Term I test. 9-C: no tests.
const nineA = (): ClassSectionInput => ({
  id: "A",
  label: "9-A",
  attendance: { percent: 92, days: 40 },
  results: {
    children: [
      { studentId: "a1", name: "Aarav Shah", rollNo: "1" },
      { studentId: "a2", name: "Diya Rao", rollNo: "2" },
    ],
    subjects: [
      { subject: "English", tests: [test("ae", "Half-yearly", "eng", 50, "2026-11-12")] },
      { subject: "Mathematics", tests: [test("am", "Half-yearly", "math", 80, "2026-11-10"), test("au", "Unit test 3", "math", 20, "2026-10-05")] },
    ],
    marks: new Map([
      ["ae", new Map([["a1", m(40)], ["a2", m(30)]])],
      ["am", new Map([["a1", m(64)], ["a2", m(16)]])],
      ["au", new Map([["a1", m(18)], ["a2", m(4)]])],
    ]),
  },
});
const nineB = (): ClassSectionInput => ({
  id: "B",
  label: "9-B",
  attendance: { percent: 85, days: 40 },
  results: {
    children: [
      { studentId: "b1", name: "Kabir Malhotra", rollNo: "4" },
      { studentId: "b2", name: "Meera Joshi", rollNo: "7" },
    ],
    subjects: [{ subject: "Mathematics", tests: [test("bm", "half-yearly ", "math", 80, "2026-11-09"), test("b0", "Unit test 1", "math", 20, "2026-08-01", "t1")] }],
    marks: new Map([
      ["bm", new Map([["b1", m(40)], ["b2", absent]])],
      ["b0", new Map([["b1", m(4)], ["b2", m(4)]])],
    ]),
  },
});
const nineC = (): ClassSectionInput => ({
  id: "C",
  label: "9-C",
  attendance: { percent: null, days: 0 },
  results: { children: [], subjects: [], marks: new Map() },
});

describe("classComparison", () => {
  it("sets each Section's subject averages side by side, with nothing where a Section has no test", () => {
    const c = classComparison([nineA(), nineB(), nineC()], term2, 33);
    expect(c.sections.map((s) => s.label)).toEqual(["9-A", "9-B", "9-C"]);
    expect(c.attendance).toEqual([
      { percent: 92, days: 40 },
      { percent: 85, days: 40 },
      { percent: null, days: 0 },
    ]);
    expect(c.subjects.map((s) => s.subject)).toEqual(["English", "Mathematics"]);
    const [english, maths] = c.subjects;
    // English 80, 60 (70). 9-A Maths: 80, 20, 90, 20 (52.5 -> 53); 9-B Maths: 50 (the Term I test isn't in Term II).
    expect(english!.cells).toEqual([{ average: 70, tests: 1, below: 0 }, null, null]);
    expect(maths!.cells).toEqual([{ average: 53, tests: 2, below: 1 }, { average: 50, tests: 1, below: 0 }, null]);
    expect(c.overall).toEqual([{ average: 58, tests: 3, below: 1 }, { average: 50, tests: 1, below: 0 }, null]);
    expect(c.tests).toBe(4);
  });

  it("puts tests of one name in one row, held order first, whatever their spelling", () => {
    const maths = classComparison([nineA(), nineB(), nineC()], term2, 33).subjects[1]!;
    expect(maths.tests.map((t) => [t.name, t.conductedOn])).toEqual([
      ["Unit test 3", "2026-10-05"],
      ["Half-yearly", "2026-11-09"],
    ]);
    expect(maths.tests[1]!.cells).toEqual([
      { testId: "am", average: 50, marked: 2, absent: 0, below: 1 },
      { testId: "bm", average: 50, marked: 1, absent: 1, below: 0 },
      null,
    ]);
    expect(maths.tests[0]!.cells[1]).toBeNull();
  });

  it("never pairs by guess a name one Section uses twice: each such test has a row of its own", () => {
    const base = nineA();
    const a: ClassSectionInput = {
      ...base,
      results: {
        ...base.results,
        subjects: [base.results.subjects[0]!, { subject: "Mathematics", tests: [...base.results.subjects[1]!.tests, test("am2", "Half-yearly", "math", 80, "2026-11-11")] }],
        marks: new Map([...base.results.marks, ["am2", new Map([["a1", m(40)]])]]),
      },
    };
    const rows = classComparison([a, nineB()], term2, 33).subjects[1]!.tests;
    expect(rows.map((r) => [r.name, r.conductedOn, r.cells.map((c) => c?.testId ?? null)])).toEqual([
      ["Unit test 3", "2026-10-05", ["au", null]],
      ["half-yearly", "2026-11-09", [null, "bm"]],
      ["Half-yearly", "2026-11-10", ["am", null]],
      ["Half-yearly", "2026-11-11", ["am2", null]],
    ]);
  });

  it("lists the children below the pass mark across the Class, Section by Section, with each subject", () => {
    const c = classComparison([nineA(), nineB(), nineC()], term2, 60);
    expect(c.below).toEqual([
      { studentId: "a2", name: "Diya Rao", rollNo: "2", sectionId: "A", sectionLabel: "9-A", subjects: [{ subjectId: "math", subject: "Mathematics", average: 20 }] },
      { studentId: "b1", name: "Kabir Malhotra", rollNo: "4", sectionId: "B", sectionLabel: "9-B", subjects: [{ subjectId: "math", subject: "Mathematics", average: 50 }] },
    ]);
  });

  it("lists a child read twice in one Section once", () => {
    const base = nineA();
    const a: ClassSectionInput = { ...base, results: { ...base.results, children: [...base.results.children, base.results.children[1]!] } };
    expect(classComparison([a], term2, 60).below?.map((c) => c.studentId)).toEqual(["a2"]);
  });

  it("keeps a Section whose register the person doesn't read as unread, not as never taken", () => {
    expect(classComparison([{ ...nineB(), attendance: null }], term2, 33).attendance).toEqual([null]);
  });

  it("counts nobody below a pass mark the school hasn't set", () => {
    const c = classComparison([nineA(), nineB()], term2, null);
    expect(c.below).toBeNull();
    expect(c.subjects[1]!.cells[0]!.below).toBeNull();
  });

  it("counts every term's tests over the whole session", () => {
    const c = classComparison([nineB()], null, 33);
    // 50 and 20, 20 -> 30.
    expect(c.overall).toEqual([{ average: 30, tests: 2, below: 1 }]);
  });
});
