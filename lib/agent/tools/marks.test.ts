import { describe, expect, it, vi } from "vitest";
import type { MarkGroup, TestPage, TestRow } from "@/app/[school]/marks/read";
import { CARD_WAITING } from "../cards";
import { MARKS_ITEM_COPY } from "@/lib/waiting/marks-items";
import type { ServerSupabase, StaffToolContext } from "./context";
import { marksTools, pickGroups, TESTS_SHOWN, type MarksReads } from "./marks";
import type { AnyRahatTool, ToolTurn } from "./shape";

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const TEST = uid(100);

const ctx: StaffToolContext = { db: {} as ServerSupabase, userId: "user-sharma", schoolId: "school-dev", slug: "dev-school", today: "2026-11-04", sections: async () => [], who: { admin: false, codes: [] } };

const group = (id: string, label: string, subject = "Mathematics"): MarkGroup => ({ id, sessionId: "s", subjectId: "sub", subject, label, classLevelIds: [], sections: [], place: 0 });
const MATHS = group("g-maths", "Mathematics, 4-A");
const ENGLISH = group("g-eng", "English, 4-A", "English");
const SCIENCE = group("g-sci", "Science, 4-B", "Science");

const testRow = (over: Partial<TestRow> = {}): TestRow => ({
  id: TEST,
  name: "Unit Test 2",
  conductedOn: "2026-11-02",
  maxMarks: 25,
  marksDueOn: null,
  termId: null,
  component: null,
  publishedAt: null,
  sharedAt: null,
  counts: { marked: 1, absent: 0, missing: 2, total: 3 },
  ...over,
});

const page = (over: Partial<TestPage> = {}, test: Partial<TestRow> = {}): TestPage => ({
  group: MATHS,
  test: testRow(test),
  mine: true,
  rows: [
    { studentId: uid(1), name: "Aarav Mehta", rollNo: "1", mark: { kind: "marks", value: 15 }, note: null, blank: false },
    { studentId: uid(2), name: "Diya Shah", rollNo: "2", mark: { kind: "none" }, note: null, blank: false },
    { studentId: uid(3), name: "Kabir Rao", rollNo: "3", mark: { kind: "none" }, note: null, blank: false },
  ],
  leftOut: [],
  steps: [],
  average: { entered: 1, value: null },
  terms: [],
  parts: [],
  ...over,
});

function marksReads(over: Partial<MarksReads> = {}) {
  return {
    groups: vi.fn(async () => [MATHS, ENGLISH]),
    tests: vi.fn(async () => [testRow()]),
    page: vi.fn(async () => page()),
    ...over,
  } as MarksReads & { groups: ReturnType<typeof vi.fn>; tests: ReturnType<typeof vi.fn>; page: ReturnType<typeof vi.fn> };
}

const marksTool = (name: string, reads: MarksReads = marksReads()): AnyRahatTool => marksTools(ctx, reads).find((t) => t.name === name)!;

describe("the group a marks read names", () => {
  it("fits a subject, a Section or both, written loosely", () => {
    const all = [MATHS, ENGLISH, SCIENCE];
    expect(pickGroups(all, "maths 4-A")).toEqual([MATHS]);
    expect(pickGroups(all, "Mathematics, 4A")).toEqual([MATHS]);
    expect(pickGroups(all, "4-A")).toEqual([MATHS, ENGLISH]);
    expect(pickGroups(all, "sci")).toEqual([SCIENCE]);
    expect(pickGroups(all, "Hindi")).toEqual([]);
    expect(pickGroups(all, " , ")).toEqual([]);
  });
});

describe("my_tests", () => {
  it("lists the person's tests, group by group, with where each stands in Marks' words", async () => {
    const reads = marksReads({ tests: vi.fn(async (_c: StaffToolContext, id: string) => (id === MATHS.id ? [testRow({ marksDueOn: "2026-11-09" })] : [testRow({ id: uid(101), name: "Spelling", publishedAt: "x", sharedAt: "y" })])) });
    const read = await marksTool("my_tests", reads).run({ group: null }, undefined);
    expect(read.output).toEqual({
      groups: [
        {
          group: "Mathematics, 4-A",
          tests: [{ id: TEST, name: "Unit Test 2", heldOn: "2026-11-02", outOf: "25", marksDueBy: "2026-11-09", stands: "Marks being entered: 1 of 3", marked: 1, absent: 0, noMarkYet: 2, children: 3 }],
        },
        { group: "English, 4-A", tests: [{ id: uid(101), name: "Spelling", heldOn: "2026-11-02", outOf: "25", stands: "Shared with parents", marked: 1, absent: 0, noMarkYet: 2, children: 3 }] },
      ],
    });
    expect(read.line).toBe("2 tests in 2 classes");
  });

  it("says a test every child has a mark for is ready to publish, as its home item does (#616)", async () => {
    // "Still being entered, and all 3 are in" called one test two things.
    const full = testRow({ counts: { marked: 2, absent: 1, missing: 0, total: 3 } });
    const read = await marksTool("my_tests", marksReads({ groups: vi.fn(async () => [MATHS]), tests: vi.fn(async () => [full]) })).run({ group: null }, undefined);
    const stands = (read.output as { groups: { tests: { stands: string }[] }[] }).groups[0]!.tests[0]!.stands;
    expect(stands).toBe(MARKS_ITEM_COPY.ready);
    // A test with no children yet keeps Marks' own words.
    const empty = testRow({ counts: { marked: 0, absent: 0, missing: 0, total: 0 } });
    const none = await marksTool("my_tests", marksReads({ groups: vi.fn(async () => [MATHS]), tests: vi.fn(async () => [empty]) })).run({ group: null }, undefined);
    expect((none.output as { groups: { tests: { stands: string }[] }[] }).groups[0]!.tests[0]!.stands).toBe("No children yet");
  });

  it("reads one group when named, says which groups there are when none fits, and says so when the person keeps no marks", async () => {
    const reads = marksReads();
    await marksTool("my_tests", reads).run({ group: "maths" }, undefined);
    expect(reads.tests).toHaveBeenCalledTimes(1);
    expect(reads.tests).toHaveBeenCalledWith(ctx, MATHS.id);
    expect((await marksTool("my_tests").run({ group: "Hindi" }, undefined)).output).toEqual({ notFound: expect.any(String), groups: ["Mathematics, 4-A", "English, 4-A"] });
    expect((await marksTool("my_tests", marksReads({ groups: vi.fn(async () => []) })).run({ group: null }, undefined)).output).toEqual({ none: expect.stringContaining("keeps no class's marks") });
  });

  it("lists only the newest tests of a long year, and says how many it left out", async () => {
    const many = Array.from({ length: TESTS_SHOWN + 3 }, (_, i) => testRow({ id: uid(200 + i), name: `Test ${i}` }));
    const read = await marksTool("my_tests", marksReads({ groups: vi.fn(async () => [MATHS]), tests: vi.fn(async () => many) })).run({ group: null }, undefined);
    const out = read.output as { groups: { tests: unknown[]; olderTestsNotListed?: number }[] };
    expect(out.groups[0]!.tests).toHaveLength(TESTS_SHOWN);
    expect(out.groups[0]!.olderTestsNotListed).toBe(3);
  });
});

describe("test_marks", () => {
  it("reads a test's sheet in roll order, with the counts and the average once five marks are in", async () => {
    const read = await marksTool("test_marks").run({ testId: TEST }, undefined);
    expect(read.output).toEqual({
      test: "Unit Test 2",
      group: "Mathematics, 4-A",
      heldOn: "2026-11-02",
      outOf: "25",
      stands: "Marks being entered: 1 of 3",
      keptByThisPerson: true,
      counts: { marked: 1, absent: 0, noMarkYet: 2, children: 3 },
      classAverage: "Shown once 5 marks are in",
      children: [
        { name: "Aarav Mehta", rollNo: "1", mark: "15" },
        { name: "Diya Shah", rollNo: "2", mark: "No mark yet" },
        { name: "Kabir Rao", rollNo: "3", mark: "No mark yet" },
      ],
    });
    const averaged = await marksTool("test_marks", marksReads({ page: vi.fn(async () => page({ average: { entered: 6, value: 17.3333 } })) })).run({ testId: TEST }, undefined);
    expect((averaged.output as { classAverage: string }).classAverage).toBe("17.33");
  });

  it("says a test the person may not read is not found", async () => {
    expect((await marksTool("test_marks", marksReads({ page: vi.fn(async () => null) })).run({ testId: TEST }, undefined)).output).toEqual({ notFound: expect.stringContaining("my_tests") });
  });
});

// "Add tests and enter marks" taken away from Mrs Sharma for one Section her
// group draws on: those children are left out of her sheets (#1672).
describe("the marks tools, with children whose marks the person doesn't enter (#1672)", () => {
  const LEFT_OUT = "1 child of this class isn't listed, because you don't enter their marks. If that's wrong, ask the admin to update it in School set-up. If they have no mark when you publish the test, they stay blank.";
  const hers = page({}, { counts: { marked: 3, absent: 0, missing: 0, total: 3, elsewhere: 1 } });

  it("my_tests and test_marks count the children listed, say how many aren't and why, and never call the test ready to publish", async () => {
    const tests = await marksTool("my_tests", marksReads({ groups: vi.fn(async () => [MATHS]), tests: vi.fn(async () => [hers.test]) })).run({ group: null }, undefined);
    expect((tests.output as { groups: { tests: unknown[] }[] }).groups[0]!.tests[0]).toMatchObject({
      stands: "Every child you enter marks for has one",
      marked: 3,
      noMarkYet: 0,
      children: 3,
      childrenNotListed: LEFT_OUT,
    });
    const sheet = await marksTool("test_marks", marksReads({ page: vi.fn(async () => hers) })).run({ testId: TEST }, undefined);
    expect(sheet.output).toMatchObject({ counts: { children: 3 }, childrenNotListed: LEFT_OUT });
  });

  it("my_tests says of a test with every child left out that she enters none of its marks, and nothing about publishing it", async () => {
    const none = page({}, { counts: { marked: 0, absent: 0, missing: 0, total: 0, elsewhere: 2 } });
    const tests = await marksTool("my_tests", marksReads({ groups: vi.fn(async () => [MATHS]), tests: vi.fn(async () => [none.test]) })).run({ group: null }, undefined);
    expect((tests.output as { groups: { tests: unknown[] }[] }).groups[0]!.tests[0]).toMatchObject({
      stands: "You enter none of its marks",
      childrenNotListed: "2 children of this class aren't listed, because you don't enter their marks. If that's wrong, ask the admin to update it in School set-up.",
    });
  });

  it("test_marks tells a coordinator reading a published test that they don't see those marks", async () => {
    const read = page({ mine: false }, { publishedAt: "2026-11-03T10:00:00Z", counts: { marked: 3, absent: 0, missing: 0, total: 3, elsewhere: 2 } });
    const sheet = await marksTool("test_marks", marksReads({ page: vi.fn(async () => read) })).run({ testId: TEST }, undefined);
    expect((sheet.output as { childrenNotListed: string }).childrenNotListed).toBe(
      "2 children of this class aren't listed, because you don't see their marks. If that's wrong, ask the admin to update it in School set-up.",
    );
  });

  it("save_marks says so when a name isn't on the sheet, proposing nothing, and beside a card for the children who are", async () => {
    const done = await marksTool("save_marks", marksReads({ page: vi.fn(async () => hers) })).run({ testId: TEST, marks: [{ child: "Zoya", mark: "10" }] }, undefined);
    expect(done.card).toBeUndefined();
    expect(done.output).toMatchObject({ namesNotClear: [{ asked: "Zoya" }], childrenNotListed: LEFT_OUT });
    // On a card for the children who are on it, the answer says so too.
    const card = await marksTool("save_marks", marksReads({ page: vi.fn(async () => hers) })).run({ testId: TEST, marks: [{ child: "Diya", mark: "10" }] }, undefined);
    expect(card.output).toMatchObject({ waiting: CARD_WAITING, marks: 1, childrenNotListed: LEFT_OUT });
  });

  // Another Aarav and a Meera are in the class; the school has someone else enter their marks.
  const AARAV_NAIR = { studentId: uid(8), name: "Aarav Nair", rollNo: "8" };
  const MEERA_NAIR = { studentId: uid(9), name: "Meera Nair", rollNo: "9" };
  const known = { ...hers, leftOut: [AARAV_NAIR, MEERA_NAIR] };
  const save = (child: string, turn?: ToolTurn, over: Partial<MarksReads> = {}) =>
    marksTool("save_marks", marksReads({ page: vi.fn(async () => known), ...over })).run({ testId: TEST, marks: [{ child, mark: "18" }] }, undefined, turn);
  const spoken = (heard: string): ToolTurn => ({ heard, typed: null });
  const NOT_HERS = ", whose marks this person doesn't enter";

  it("save_marks asks which Aarav she means when Aarav Nair isn't on her sheet, and takes Aarav Mehta by his whole name", async () => {
    for (const turn of [undefined, spoken("Unit Test 2 marks: Aarav 18"), { heard: "Unit Test 2 marks: Aarav 18", typed: "Unit Test 2 marks: Aarav 18" }]) {
      const done = await save("Aarav", turn, { groups: vi.fn(async () => [MATHS]) });
      expect(done.card).toBeUndefined();
      expect(done.output).toMatchObject({ namesNotClear: [{ asked: "Aarav", children: ["Aarav Mehta (roll 1)", `Aarav Nair (roll 8)${NOT_HERS}`] }] });
    }
    expect((await save("Aarav Mehta", spoken("Unit Test 2 marks: Aarav Mehta 18"), { groups: vi.fn(async () => [MATHS]) })).card?.proposal).toMatchObject({ marks: [{ name: "Aarav Mehta", mark: "18" }] });
  });

  it("save_marks takes the answer to that question: roll 1 is Aarav Mehta's mark, and roll 8 makes no card for Aarav Nair", async () => {
    const rahatAsked = "Did you mean Aarav Mehta (roll 1) or Aarav Nair (roll 8)?";
    const answer = (words: string): ToolTurn => ({ heard: `Unit Test 2 marks: Aarav 18\n${words}`, typed: null, rahatAsked });
    const groups = vi.fn(async () => [MATHS]);
    expect((await save("Aarav", answer("roll 1"), { groups })).card?.proposal).toMatchObject({ marks: [{ name: "Aarav Mehta", mark: "18" }] });
    for (const child of ["Aarav", "Aarav Nair"]) {
      const done = await save(child, answer("roll 8"), { groups });
      expect(done.card).toBeUndefined();
      expect(JSON.stringify(done.output)).toContain(`Aarav Nair (roll 8)${NOT_HERS}`);
    }
  });

  it("save_marks makes no card on a yes when Rahat's question offered both Aaravs", async () => {
    for (const rahatAsked of ["Did you mean Aarav Mehta, Aarav Nair?", "Which Aarav do you mean?\n- Aarav Mehta\n- Aarav Nair"]) {
      const done = await save("Aarav", { heard: "Unit Test 2 marks: Aarav 18\nyes", typed: null, rahatAsked }, { groups: vi.fn(async () => [MATHS]) });
      expect(done.card).toBeUndefined();
      expect(done.output).toMatchObject({ namesNotClear: [{ asked: "Aarav", children: ["Aarav Mehta (roll 1)", `Aarav Nair (roll 8)${NOT_HERS}`] }] });
    }
  });

  it("save_marks makes no card for Aarav Mehta when Rahat's model passes his whole name and she only said \"Aarav\"", async () => {
    const done = await save("Aarav Mehta", spoken("Unit Test 2 marks: Aarav 18"), { groups: vi.fn(async () => [MATHS]) });
    expect(done.card).toBeUndefined();
    expect(done.output).toMatchObject({ notNamedByThem: ["Aarav Mehta"] });
  });

  it("save_marks names Meera Nair as a child whose marks she doesn't enter, also after a yes to Rahat's question about her", async () => {
    for (const turn of [undefined, spoken("Unit Test 2 marks: Meera 18"), { ...spoken("yes"), rahatAsked: "Did you mean Meera Nair (roll 9)?" }]) {
      const done = await save("Meera", turn, { groups: vi.fn(async () => [MATHS]) });
      expect(done.card).toBeUndefined();
      expect(done.output).toMatchObject({ namesNotClear: [{ asked: "Meera", children: [`Meera Nair (roll 9)${NOT_HERS}`] }] });
    }
  });

  it("save_marks says so too when she keeps other classes, where Meera Nair may be on the list again", async () => {
    const children = vi.fn(async () => [{ groupId: SCIENCE.id, studentId: MEERA_NAIR.studentId, name: MEERA_NAIR.name, rollNo: "9" }, { groupId: SCIENCE.id, studentId: uid(20), name: "Zubin Rao", rollNo: "2" }]);
    const done = await save("Meera", spoken("Unit Test 2 marks: Meera 18"), { groups: vi.fn(async () => [MATHS, SCIENCE]), children });
    expect(done.card).toBeUndefined();
    expect(done.output).toMatchObject({ namesNotClear: [{ asked: "Meera", children: [`Meera Nair (roll 9) in Mathematics, 4-A${NOT_HERS}`] }] });
  });
});

describe("save_marks", () => {
  it("proposes the named marks as a card, in roll order, with each child's mark before, and writes nothing", async () => {
    const reads = marksReads();
    const done = await marksTool("save_marks", reads).run(
      { testId: TEST, marks: [{ child: "Kabir", mark: "AB" }, { child: "Aarav Mehta", mark: "18.50" }, { child: "roll 2", mark: "21" }] },
      undefined,
    );
    expect(done.card).toEqual({
      tool: "save_marks",
      title: "Save Unit Test 2 marks, Mathematics, 4-A",
      cannotUndo: false,
      proposal: {
        testId: TEST,
        test: "Unit Test 2",
        group: "Mathematics, 4-A",
        outOf: 25,
        marks: [
          { studentId: uid(1), name: "Aarav Mehta", rollNo: "1", mark: "18.5", was: "15" },
          { studentId: uid(2), name: "Diya Shah", rollNo: "2", mark: "21", was: null },
          { studentId: uid(3), name: "Kabir Rao", rollNo: "3", mark: "absent", was: null },
        ],
      },
    });
    expect(done.output).toEqual({ waiting: CARD_WAITING, marks: 3, stillWithoutMark: 0 });
  });

  it("leaves a child already so off the card and says who already was, and proposes nothing when every child is", async () => {
    const done = await marksTool("save_marks").run({ testId: TEST, marks: [{ child: "Aarav", mark: "15" }, { child: "Diya", mark: "20" }] }, undefined);
    expect((done.card?.proposal as { marks: unknown[] }).marks).toHaveLength(1);
    expect(done.output).toEqual({ waiting: CARD_WAITING, marks: 1, alreadyMarkedSo: ["Aarav Mehta: 15"], stillWithoutMark: 1 });
    const none = await marksTool("save_marks").run({ testId: TEST, marks: [{ child: "Aarav", mark: "15.0" }] }, undefined);
    expect(none.card).toBeUndefined();
    expect(none.output).toEqual({ notProposed: expect.stringContaining("already"), already: ["Aarav Mehta: 15"] });
  });

  it("asks which child when a name fits several or none, and says which marks are not right, proposing nothing", async () => {
    const twins = page({ rows: [...page().rows, { studentId: uid(4), name: "Aarav Singh", rollNo: "4", mark: { kind: "none" }, note: null, blank: false }] });
    const unclear = await marksTool("save_marks", marksReads({ page: vi.fn(async () => twins) })).run({ testId: TEST, marks: [{ child: "Aarav", mark: "10" }, { child: "Zoya", mark: "10" }] }, undefined);
    expect(unclear.card).toBeUndefined();
    expect(unclear.output).toEqual({
      notProposed: expect.stringContaining("Ask the person"),
      namesNotClear: [{ asked: "Aarav", children: ["Aarav Mehta (roll 1)", "Aarav Singh (roll 4)"] }, { asked: "Zoya" }],
      outOf: "25",
    });
    const wrong = await marksTool("save_marks").run({ testId: TEST, marks: [{ child: "Diya", mark: "26" }, { child: "Kabir", mark: "twelve" }, { child: "Aarav", mark: "12.125" }] }, undefined);
    expect(wrong.output).toEqual({
      notProposed: expect.any(String),
      marksNotRight: [
        { child: "Diya Shah", mark: "26", why: "The mark can't be above 25." },
        { child: "Kabir Rao", mark: "twelve", why: "Write the mark as a number, or press Absent." },
        { child: "Aarav Mehta", mark: "12.125", why: "Use at most two decimals, like 21.5." },
      ],
      outOf: "25",
    });
  });

  it("proposes nothing for a test the person does not keep, a published one, one they may not read, or no marks", async () => {
    const run = (reads: MarksReads, marks = [{ child: "Diya", mark: "20" }]) => marksTool("save_marks", reads).run({ testId: TEST, marks }, undefined);
    expect((await run(marksReads({ page: vi.fn(async () => page({ mine: false })) }))).output).toEqual({ notProposed: expect.stringContaining("only its teachers who enter marks") });
    const published = await run(marksReads({ page: vi.fn(async () => page({}, { publishedAt: "2026-11-03T10:00:00Z" })) }));
    expect(published.output).toEqual({ notProposed: expect.stringContaining("unpublishes it on its mark sheet") });
    expect(published.card).toBeUndefined();
    expect((await run(marksReads({ page: vi.fn(async () => null) }))).output).toEqual({ notFound: expect.any(String) });
    const reads = marksReads();
    expect((await run(reads, [])).output).toEqual({ notProposed: expect.any(String) });
    expect(reads.page).not.toHaveBeenCalled();
  });
});
