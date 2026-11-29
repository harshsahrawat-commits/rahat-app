import { describe, expect, it, vi } from "vitest";
import type { SectionResults } from "@/app/[school]/marks/results";
import type { MarkValue } from "@/lib/marks/sheet";
import type { ServerSupabase, StaffToolContext } from "./context";
import { nameFits, namesFitting, resultsTools, sectionsNamed, RESULTS_SECTIONS_MAX, type ResultsReads, type ResultsSection } from "./results";

const ctx: StaffToolContext = { db: {} as ServerSupabase, userId: "user-kapoor", schoolId: "school-dev", slug: "dev-school", today: "2026-11-27", sections: async () => [], who: { admin: false, codes: [] } };

const section = (id: string, label: string, classId: string, className: string, short: string, standard: number | null): ResultsSection => ({
  id,
  label,
  classId,
  className,
  classShortName: short,
  standard,
});
const A9 = section("s-9a", "9-A", "c-9", "Class IX", "9", 9);
const B9 = section("s-9b", "9-B", "c-9", "Class IX", "9", 9);
const C9 = section("s-9c", "9-C", "c-9", "Class IX", "9", 9);
const A10 = section("s-10a", "10-A", "c-10", "Class X", "10", 10);
const NURSERY = section("s-n", "Nursery", "c-n", "Nursery", "Nursery", -2);
const ALL = [NURSERY, A9, B9, C9, A10];

const mark = (value: number): MarkValue => ({ kind: "marks", value });
const ABSENT: MarkValue = { kind: "absent" };

/** A Section with three children, a Maths half-yearly out of 80 and an English unit test out of 20. */
function results(id: string, maths: MarkValue[], english: MarkValue[]): SectionResults {
  const children = [1, 2, 3].map((n) => ({ studentId: `${id}-k${n}`, name: `Child ${n} of ${id}`, rollNo: String(n) }));
  const marks = new Map<string, Map<string, MarkValue>>([
    [`${id}-maths`, new Map(children.map((c, i) => [c.studentId, maths[i]!] as const))],
    [`${id}-eng`, new Map(children.map((c, i) => [c.studentId, english[i]!] as const))],
  ]);
  return {
    sectionId: id,
    label: id,
    children,
    subjects: [
      { subject: "English", tests: [{ id: `${id}-eng`, name: "Unit Test 1", conductedOn: "2026-08-10", maxMarks: 20, average: null, termId: "t1", subjectId: "sub-eng" }] },
      { subject: "Mathematics", tests: [{ id: `${id}-maths`, name: "Half-Yearly Exam", conductedOn: "2026-09-20", maxMarks: 80, average: null, termId: "t1", subjectId: "sub-maths" }] },
    ],
    marks,
  };
}

const BY_SECTION: Record<string, SectionResults> = {
  "s-9a": results("s-9a", [mark(72), mark(64), mark(56)], [mark(18), mark(16), mark(14)]),
  "s-9b": results("s-9b", [mark(40), mark(48), ABSENT], [mark(15), mark(15), mark(15)]),
  "s-9c": results("s-9c", [mark(20), mark(30), mark(40)], [mark(10), mark(12), mark(14)]),
  "s-10a": results("s-10a", [mark(80), mark(80), mark(80)], [mark(20), mark(20), mark(20)]),
};

const TERMS = [
  { id: "t1", name: "Term 1", startsOn: "2026-04-01", endsOn: "2026-09-30" },
  { id: "t2", name: "Term 2", startsOn: "2026-10-01", endsOn: "2027-03-31" },
];

function reads(over: Partial<ResultsReads> = {}) {
  return {
    seen: vi.fn(async () => new Set(["s-9a", "s-9b", "s-9c", "s-10a"])),
    session: vi.fn(async () => ({ sections: ALL, terms: TERMS })),
    school: vi.fn(async () => ({ passMark: 40, classWord: "Class" })),
    subjects: vi.fn(async () => ["English", "Mathematics", "Science", "Social Science"]),
    results: vi.fn(async (_ctx: StaffToolContext, id: string) => BY_SECTION[id] ?? null),
    ...over,
  } as unknown as ResultsReads & { results: ReturnType<typeof vi.fn> };
}

const run = (input: Record<string, unknown>, r: ResultsReads = reads()) =>
  resultsTools(ctx, r)[0]!.run({ sections: null, subject: null, test: null, term: null, ...input }, undefined);

type Out = {
  sections: { section: string; averagePercent: number | null; publishedTests: number; subjects: { subject: string; averagePercent: number | null; testsOneByOne?: { test: string }[]; childrenBelowPassMarkNamed?: { name: string }[] }[] }[];
  highestAverage?: string[];
  lowestAverage?: string[];
  notTheirs?: string;
  passMark: string;
};

describe("the Sections a results question names", () => {
  it("finds a Section by its label, and a Class by its name, its standard or its numeral", () => {
    expect(sectionsNamed(ALL, "9c", "Class")).toEqual([C9]);
    for (const asked of ["Class 9-B", "Grade 9 B", "Std 9B", "class 9b"]) expect(sectionsNamed(ALL, asked, "Class"), asked).toEqual([B9]);
    for (const asked of ["Class 9", "class IX", "Class IX", "9", "IX", "Grade 9", "Std 9"]) expect(sectionsNamed(ALL, asked, "Class"), asked).toEqual([A9, B9, C9]);
    expect(sectionsNamed(ALL, "Standard 10", "Standard")).toEqual([A10]);
    expect(sectionsNamed(ALL, "Nursery", "Class")).toEqual([NURSERY]);
    expect(sectionsNamed(ALL, "Class 11", "Class")).toBeNull();
    expect(sectionsNamed(ALL, "", "Class")).toBeNull();
  });

  it("fits subjects and tests by their words, and a number only to the same number", () => {
    expect(nameFits("Mathematics", "maths")).toBe(true);
    expect(nameFits("Half-Yearly Exam", "half yearly")).toBe(true);
    expect(nameFits("Half-Yearly Exam", "half-yearly")).toBe(true);
    expect(nameFits("Unit Test 10", "Unit Test 1")).toBe(false);
    expect(nameFits("Unit Test 1", "unit test 1")).toBe(true);
    expect(nameFits("English", "maths")).toBe(false);
    expect(nameFits("Term II", "Term I")).toBe(false);
    expect(nameFits("Periodic Test III", "Periodic Test I")).toBe(false);
    expect(nameFits("UT10", "UT1")).toBe(false);
    expect(nameFits("Term I", "term i")).toBe(true);
  });

  it("takes the name called exactly that before the ones that only fit loosely", () => {
    expect(namesFitting(["Science", "Social Science", "Computer Science"], "science")).toEqual(["Science"]);
    expect(namesFitting(["Social Science", "Computer Science"], "science")).toEqual(["Social Science", "Computer Science"]);
    expect(namesFitting(["Mathematics", "English"], "maths")).toEqual(["Mathematics"]);
  });
});

describe("published_results", () => {
  it("sets a Class's Sections side by side in one subject, and says which did worst", async () => {
    const r = reads();
    const out = (await run({ sections: ["Class 9"], subject: "maths" }, r)).output as Out;
    expect(out.sections.map((s) => [s.section, s.averagePercent])).toEqual([
      ["9-A", 80],
      ["9-B", 55],
      ["9-C", 38],
    ]);
    expect(out.lowestAverage).toEqual(["9-C"]);
    expect(out.highestAverage).toEqual(["9-A"]);
    // Only Mathematics is counted, and each of its tests is listed.
    expect(out.sections[2]!.subjects.map((s) => s.subject)).toEqual(["Mathematics"]);
    expect(out.sections[2]!.subjects[0]!.testsOneByOne?.map((t) => t.test)).toEqual(["Half-Yearly Exam"]);
    // 9-C's first child has 20 of 80 (25%), under the pass mark of 40%; 30 of 80 is 37.5%, under it too.
    expect(out.sections[2]!.subjects[0]!.childrenBelowPassMarkNamed?.map((c) => c.name)).toEqual(["Child 1 of s-9c", "Child 2 of s-9c"]);
    expect(r.results).toHaveBeenCalledTimes(3);
    expect(out.passMark).toBe("40%");
  });

  it("reads one Section's test by name, across its subjects", async () => {
    const out = (await run({ sections: ["9-C"], test: "half yearly" })).output as Out;
    expect(out.sections).toHaveLength(1);
    expect(out.sections[0]!.publishedTests).toBe(1);
    expect(out.sections[0]!.subjects.map((s) => s.subject)).toEqual(["Mathematics"]);
    expect(out.highestAverage).toBeUndefined();
  });

  it("reads the session that holds the Sections the person sees, and its terms", async () => {
    const r = reads();
    await run({ term: "Term 1" }, r);
    expect(r.session).toHaveBeenCalledWith(ctx, new Set(["s-9a", "s-9b", "s-9c", "s-10a"]));
  });

  it("finds a term called Term I when the school also has Term II", async () => {
    const roman = [
      { id: "t1", name: "Term I", startsOn: "2026-04-01", endsOn: "2026-09-30" },
      { id: "t2", name: "Term II", startsOn: "2026-10-01", endsOn: "2027-03-31" },
    ];
    const out = (await run({ sections: ["9-A"], term: "Term I" }, reads({ session: vi.fn(async () => ({ sections: ALL, terms: roman })) }))).output as Out;
    expect(out.sections[0]!.publishedTests).toBe(2);
  });

  it("ranks Sections on their averages before rounding", async () => {
    const one = (id: string, maths: number[]): SectionResults => {
      const base = results(id, maths.map(mark), [ABSENT, ABSENT, ABSENT]);
      return base;
    };
    // 9-A: 45.4% and 9-B: 44.6% of 500 marks; both show as 45%.
    const big = (id: string, value: number): SectionResults => {
      const r = one(id, [0, 0, 0]);
      r.subjects[1]!.tests[0]!.maxMarks = 500;
      r.marks.set(`${id}-maths`, new Map([[`${id}-k1`, mark(value)]]));
      return r;
    };
    const r = reads({
      seen: vi.fn(async () => new Set(["s-9a", "s-9b"])),
      results: vi.fn(async (_c: StaffToolContext, id: string) => (id === "s-9a" ? big(id, 227) : big(id, 223))),
    });
    const out = (await run({ sections: ["9-A", "9-B"] }, r)).output as Out;
    expect(out.sections.map((s) => s.averagePercent)).toEqual([45, 45]);
    expect(out.lowestAverage).toEqual(["9-B"]);
    expect(out.highestAverage).toEqual(["9-A"]);
  });

  it("counts every Section on the same subject, even one with nothing published in it yet", async () => {
    // 9-B has published only Social Science; asked about Science, it has no Science to count, not its Social Science.
    const social = (id: string): SectionResults => {
      const r = results(id, [mark(40), mark(40), mark(40)], [mark(10), mark(10), mark(10)]);
      r.subjects = [{ subject: "Social Science", tests: [{ ...r.subjects[1]!.tests[0]!, subjectId: "sub-sst" }] }];
      return r;
    };
    const science = (id: string): SectionResults => {
      const r = results(id, [mark(80), mark(80), mark(80)], [mark(10), mark(10), mark(10)]);
      r.subjects = [{ subject: "Science", tests: [{ ...r.subjects[1]!.tests[0]!, subjectId: "sub-sci" }] }];
      return r;
    };
    const r = reads({
      seen: vi.fn(async () => new Set(["s-9a", "s-9b"])),
      results: vi.fn(async (_c: StaffToolContext, id: string) => (id === "s-9a" ? science(id) : social(id))),
    });
    const out = (await run({ sections: ["9-A", "9-B"], subject: "science" }, r)).output as Out;
    expect(out.sections.map((s) => [s.section, s.publishedTests])).toEqual([
      ["9-A", 1],
      ["9-B", 0],
    ]);
    expect(out.lowestAverage).toBeUndefined();
  });

  it("counts every test whose name fits, not only the one named exactly", async () => {
    const r = reads({
      results: vi.fn(async (_c: StaffToolContext, id: string) => {
        const base = results(id, [mark(40), mark(40), mark(40)], [mark(10), mark(10), mark(10)]);
        base.subjects[0]!.tests[0]!.name = "Half-Yearly Exam";
        base.subjects[1]!.tests[0]!.name = "Half-Yearly";
        return base;
      }),
    });
    const out = (await run({ sections: ["9-C"], test: "Half-Yearly" }, r)).output as Out;
    expect(out.sections[0]!.publishedTests).toBe(2);
  });

  it("says when the school has no such subject", async () => {
    expect((await run({ subject: "Sanskrit" })).output).toEqual({ notFound: expect.stringContaining("Sanskrit"), subjects: ["English", "Mathematics", "Science", "Social Science"] });
  });

  it("counts a term's tests only", async () => {
    const out = (await run({ sections: ["9-A"], term: "Term 2" })).output as Out & { noneYet?: string };
    expect(out.sections[0]!.publishedTests).toBe(0);
    expect(out.noneYet).toEqual(expect.any(String));
    const unknown = await run({ term: "Term 5" });
    expect(unknown.output).toEqual({ notFound: expect.stringContaining("Term 5"), terms: ["Term 1", "Term 2"] });
  });

  it("reads every Section the person sees when none is named, and never one they do not see", async () => {
    const r = reads();
    const out = (await run({}, r)).output as Out;
    expect(out.sections.map((s) => s.section)).toEqual(["9-A", "9-B", "9-C", "10-A"]);
    expect(r.results).not.toHaveBeenCalledWith(ctx, "s-n");
  });

  it("says a Section is not theirs rather than answering it as empty", async () => {
    const r = reads({ seen: vi.fn(async () => new Set(["s-9a"])) });
    const out = (await run({ sections: ["Class 9"] }, r)).output as Out;
    expect(out.sections.map((s) => s.section)).toEqual(["9-A"]);
    expect(out.notTheirs).toContain("9-B, 9-C");
    expect(r.results).toHaveBeenCalledTimes(1);

    const none = await run({ sections: ["9-B"] }, r);
    expect(none.output).toEqual({ notAllowed: expect.stringContaining("9-B") });
    expect(r.results).toHaveBeenCalledTimes(1);
  });

  it("names the Sections and Classes they see when one named is not the school's", async () => {
    const out = await run({ sections: ["Class 11"] });
    expect(out.output).toEqual({ notFound: expect.stringContaining('"Class 11"'), sectionsTheySee: ["9-A", "9-B", "9-C", "10-A"], classesTheySee: ["Class IX", "Class X"] });
  });

  it("answers plainly for someone who sees no Section's results", async () => {
    const r = reads({ seen: vi.fn(async () => new Set<string>()) });
    expect((await run({}, r)).output).toEqual({ none: expect.any(String) });
    expect(r.results).not.toHaveBeenCalled();
  });

  it("counts nobody under the pass mark when the school has set none", async () => {
    const r = reads({ school: vi.fn(async () => ({ passMark: null, classWord: "Class" })) });
    const out = (await run({ sections: ["9-C"], subject: "Mathematics" }, r)).output as Out;
    expect(out.passMark).toMatch(/no pass mark/);
    expect(out.sections[0]!.subjects[0]).not.toHaveProperty("childrenBelowPassMarkNamed");
    expect(out.sections[0]!.subjects[0]).not.toHaveProperty("childrenBelowPassMark");
  });

  it("refuses more Sections than one read sets side by side", async () => {
    const many = Array.from({ length: RESULTS_SECTIONS_MAX + 1 }, (_, i) => section(`m-${i}`, `M-${i}`, `c-${i}`, `Class M${i}`, `M${i}`, null));
    const r = reads({ session: vi.fn(async () => ({ sections: many, terms: TERMS })), seen: vi.fn(async () => new Set(many.map((s) => s.id))) });
    expect((await run({}, r)).output).toEqual({ notRead: expect.stringContaining(String(RESULTS_SECTIONS_MAX)), classesTheySee: expect.any(Array) });
    expect(r.results).not.toHaveBeenCalled();
  });
});
