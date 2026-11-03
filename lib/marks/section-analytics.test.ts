import { describe, expect, it } from "vitest";
import type { MarkValue } from "./sheet";
import { marksInWords, sectionSummary, subjectDetail, subjectName, testDetail, testInTerm, type AnalysisInput, type AnalysisTest } from "./section-analytics";

const term2 = { id: "t2", startsOn: "2026-10-01", endsOn: "2027-03-31" };
const children = [
  { studentId: "a", name: "Aditya Nair", rollNo: "3" },
  { studentId: "b", name: "Ishaan Verma", rollNo: "9" },
  { studentId: "c", name: "Kabir Malhotra", rollNo: "14" },
  { studentId: "d", name: "Meera Joshi", rollNo: "18" },
];
const test = (id: string, subjectId: string, maxMarks: number, conductedOn: string | null, termId: string | null = "t2"): AnalysisTest => ({
  id,
  name: id,
  conductedOn,
  maxMarks,
  termId,
  subjectId,
});
const m = (value: number): MarkValue => ({ kind: "marks", value });
const absent: MarkValue = { kind: "absent" };

// Mathematics: two tests in Term II, one in Term I. English: one in Term II.
const input = (): AnalysisInput => ({
  children,
  subjects: [
    { subject: "English", tests: [test("e1", "eng", 20, "2026-10-10")] },
    {
      subject: "Mathematics",
      tests: [test("m0", "math", 10, "2026-08-01", "t1"), test("m2", "math", 25, "2026-10-30"), test("m1", "math", 10, "2026-10-07")],
    },
  ],
  marks: new Map([
    ["e1", new Map([["a", m(18)], ["b", m(16)], ["c", m(14)], ["d", m(12)]])],
    ["m0", new Map([["a", m(10)], ["b", m(10)], ["c", m(10)], ["d", m(10)]])],
    ["m1", new Map([["a", m(8)], ["b", m(2)], ["c", m(3)], ["d", absent]])],
    ["m2", new Map([["a", m(20)], ["b", m(5)], ["c", m(10)], ["d", absent], ["gone", m(25)]])],
  ]),
});

describe("testInTerm", () => {
  it("holds a test put in the term, and one with no term held inside it", () => {
    expect(testInTerm({ termId: "t2", conductedOn: "2026-08-01" }, term2)).toBe(true);
    expect(testInTerm({ termId: "t1", conductedOn: "2026-10-10" }, term2)).toBe(false);
    expect(testInTerm({ termId: null, conductedOn: "2026-10-01" }, term2)).toBe(true);
    expect(testInTerm({ termId: null, conductedOn: "2026-09-30" }, term2)).toBe(false);
    expect(testInTerm({ termId: null, conductedOn: null }, term2)).toBe(false);
  });

  it("holds every test in the whole session", () => {
    expect(testInTerm({ termId: "t1", conductedOn: null }, null)).toBe(true);
  });
});

describe("sectionSummary", () => {
  it("averages every mark as a share of its test's full marks, and names the lowest subject", () => {
    const s = sectionSummary(input(), term2, 33);
    // English 90, 80, 70, 60 (75); Mathematics m1 80, 20, 30 and m2 80, 20, 40 (45); absent and a child gone are not counted.
    expect(s.subjects).toEqual([
      { subjectId: "eng", subject: "English", tests: 1, average: 75, below: 0 },
      { subjectId: "math", subject: "Mathematics", tests: 2, average: 45, below: 1 },
    ]);
    expect(s.average).toBe(57); // (300 + 270) / 10
    expect(s.tests).toBe(3);
    expect(s.lowest?.subject).toBe("Mathematics");
    // In Mathematics Aditya averages 80, Ishaan 20 and Kabir 35: only Ishaan is under 33.
    expect(s.below).toBe(1);
  });

  it("counts nothing as below with no pass mark set", () => {
    const s = sectionSummary(input(), term2, null);
    expect(s.below).toBeNull();
    expect(s.subjects.every((x) => x.below === null)).toBe(true);
  });

  it("takes the whole session, and leaves out a test whose group has no subject", () => {
    const i = input();
    i.subjects = [...i.subjects, { subject: "", tests: [test("x", null as unknown as string, 10, "2026-10-12")] }];
    const s = sectionSummary(i, null, 33);
    expect(s.tests).toBe(4);
    expect(s.subjects.map((x) => x.tests)).toEqual([1, 3]);
  });

  it("names no lowest with fewer than two subjects that have marks, and no average with no marks", () => {
    const i = input();
    i.marks = new Map([["e1", new Map([["a", absent]])]]);
    const s = sectionSummary(i, term2, 33);
    expect(s.average).toBeNull();
    expect(s.lowest).toBeNull();
    expect(s.subjects[0]).toMatchObject({ average: null, below: 0 });
  });

  it("names the lowest only when two subjects have an average", () => {
    const i = input();
    i.marks = new Map([["e1", new Map([["a", m(10)]])]]);
    expect(sectionSummary(i, term2, null).lowest).toBeNull();
  });
});

describe("subjectDetail", () => {
  it("lists the subject's tests in the order they were held, and who is under the pass mark", () => {
    const d = subjectDetail(input(), "math", term2, 33)!;
    expect(d.subject).toBe("Mathematics");
    expect(d.average).toBe(45);
    expect(d.tests.map((t) => t.id)).toEqual(["m1", "m2"]);
    expect(d.tests[1]).toEqual({
      id: "m2",
      name: "m2",
      conductedOn: "2026-10-30",
      maxMarks: 25,
      average: 47, // 35 of 75
      highest: 20,
      lowest: 5,
      marked: 3,
      absent: 1,
      below: 1, // 5 is under 8.25; 10 is not
    });
    expect(d.below).toEqual([{ studentId: "b", name: "Ishaan Verma", rollNo: "9", average: 20, mark: null }]);
  });

  it("is null for a subject with no test in the stretch, and keeps its name for the whole session", () => {
    expect(subjectDetail(input(), "eng", { id: "t1", startsOn: "2026-04-01", endsOn: "2026-09-30" }, 33)).toBeNull();
    expect(subjectName(input(), "eng")).toBe("English");
    expect(subjectName(input(), "nope")).toBeNull();
  });

  it("has no below list with no pass mark set", () => {
    expect(subjectDetail(input(), "math", term2, null)!.below).toBeNull();
  });

  it("puts a test with no date last", () => {
    const i = input();
    i.subjects = [{ subject: "Mathematics", tests: [test("z", "math", 10, null), test("y", "math", 10, "2026-11-01")] }];
    expect(subjectDetail(i, "math", null, null)!.tests.map((t) => t.id)).toEqual(["y", "z"]);
  });
});

describe("testDetail", () => {
  it("gives the test's average, middle mark, extremes, bands and who is under the pass mark, in roll order", () => {
    const d = testDetail(input(), "m2", 33)!;
    expect(d.subject).toBe("Mathematics");
    expect(d.marked).toBe(3);
    expect(d.absent.map((c) => c.name)).toEqual(["Meera Joshi"]);
    expect(d.average).toBeCloseTo(35 / 3);
    expect(d.median).toBe(10);
    expect([d.highest, d.lowest]).toEqual([20, 5]);
    expect([d.averagePct, d.highestPct, d.lowestPct]).toEqual([47, 80, 20]);
    expect(d.bands.map((b) => [b.fromPct, b.toPct, b.from, b.to, b.count])).toEqual([
      [0, 20, 0, 5, 0],
      [20, 40, 5, 10, 1],
      [40, 60, 10, 15, 1],
      [60, 80, 15, 20, 0],
      [80, 100, 20, 25, 1],
    ]);
    expect(d.passMarks).toBe(8.25);
    expect(d.below).toEqual([{ studentId: "b", name: "Ishaan Verma", rollNo: "9", average: null, mark: 5 }]);
  });

  it("counts a mark exactly on the pass mark as passed", () => {
    const i = input();
    i.marks = new Map([["m1", new Map([["a", m(3.3)], ["b", m(3.29)]])]]);
    expect(testDetail(i, "m1", 33)!.below!.map((c) => c.studentId)).toEqual(["b"]);
  });

  it("is null for a test that isn't the Section's, and has nothing to count with no marks", () => {
    expect(testDetail(input(), "nope", 33)).toBeNull();
    const i = input();
    i.marks = new Map();
    const d = testDetail(i, "m1", null)!;
    expect([d.average, d.median, d.averagePct, d.passMarks, d.below]).toEqual([null, null, null, null, null]);
    expect(d.bands.every((b) => b.count === 0)).toBe(true);
  });
});

describe("marksInWords", () => {
  it("writes at most two decimals, none when whole", () => {
    expect([marksInWords(15), marksInWords(14.5), marksInWords(8.25), marksInWords(11.666666)]).toEqual(["15", "14.5", "8.25", "11.67"]);
  });
});
