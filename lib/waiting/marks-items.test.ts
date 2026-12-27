import { describe, expect, it } from "vitest";
import type { ResultRow } from "@/lib/parent/results";
import { inBell, whenWords } from "./items";
import { enterMarksItem, publishedItem, resultItems, type TestToMark } from "./marks-items";

const TODAY = "2026-11-20";

function toMark(over: Partial<TestToMark> = {}): TestToMark {
  return {
    testId: "t1",
    name: "Unit test 2",
    groupLabel: "Mathematics, 8-B",
    conductedOn: "2026-11-12",
    marksDueOn: null,
    classLevelIds: ["c8"],
    counts: { marked: 0, absent: 0, missing: 30, total: 30 },
    correcting: false,
    ...over,
  };
}

describe("a teacher's Enter marks", () => {
  it("is due on the date the principal gave, entering the bell two days before", () => {
    const item = enterMarksItem("dev", toMark({ marksDueOn: "2026-11-22" }), TODAY)!;
    expect(item).toMatchObject({
      key: "marks:t1",
      what: "Enter marks: Unit test 2 (Mathematics, 8-B)",
      detail: "No marks entered yet",
      dueOn: "2026-11-22",
      href: "/dev/marks/tests/t1",
      action: "Enter marks",
      urgent: false,
    });
    expect(inBell(item, TODAY)).toBe(true);
    expect(inBell(item, "2026-11-19")).toBe(false);
  });

  it("is due a week after the test when no date was given, and reads Overdue after", () => {
    const item = enterMarksItem("dev", toMark(), TODAY)!;
    expect(item.dueOn).toBe("2026-11-19");
    expect(whenWords(item, TODAY)).toBe("Overdue: due 19 Nov 2026");
  });

  it("counts what is done, and asks to publish once every child has a mark or Absent", () => {
    expect(enterMarksItem("dev", toMark({ counts: { marked: 10, absent: 2, missing: 18, total: 30 } }), TODAY)!.detail).toBe("12 of 30 marked");
    const ready = enterMarksItem("dev", toMark({ counts: { marked: 28, absent: 2, missing: 0, total: 30 } }), TODAY)!;
    expect(ready).toMatchObject({ detail: "Every child has a mark: ready to publish", action: "Publish" });
  });

  it("counts only the children whose marks she enters, and says so once they are done; with none of them hers, nothing waits for her (#1672)", () => {
    // Mrs Sharma's group of 3-A and 3-B, with "Add tests and enter marks" taken away for 3-B.
    expect(enterMarksItem("dev", toMark({ counts: { marked: 1, absent: 0, missing: 1, total: 2, elsewhere: 1 } }), TODAY)!.detail).toBe("1 of 2 marked");
    const done = enterMarksItem("dev", toMark({ counts: { marked: 2, absent: 0, missing: 0, total: 2, elsewhere: 1 } }), TODAY)!;
    expect(done).toMatchObject({ detail: "Every child you enter marks for has one", action: "Publish" });
    expect(enterMarksItem("dev", toMark({ counts: { marked: 0, absent: 0, missing: 0, total: 0, elsewhere: 2 } }), TODAY)).toBeNull();
    // A test with no children at all still shows, as before.
    expect(enterMarksItem("dev", toMark({ counts: { marked: 0, absent: 0, missing: 0, total: 0 } }), TODAY)).not.toBeNull();
  });

  it("says when a test parents saw is being corrected", () => {
    expect(enterMarksItem("dev", toMark({ correcting: true }), TODAY)!.detail).toBe("Being corrected: publish and share it again when it's done");
  });

  it("does not exist for a test not held yet", () => {
    expect(enterMarksItem("dev", toMark({ conductedOn: "2026-11-21" }), TODAY)).toBeNull();
    expect(enterMarksItem("dev", toMark({ conductedOn: null }), TODAY)).toBeNull();
  });
});

describe("a Class teacher's note that a test was published", () => {
  it("names the subject, the test and the Section, who published it, when, and the class average", () => {
    expect(
      publishedItem("dev", {
        testId: "t1",
        name: "Unit test 2",
        subject: "Mathematics",
        sectionLabel: "8-B",
        publishedAt: "2026-11-19T20:00:00Z",
        publishedBy: "Meera Iyer",
        average: 17.4,
        maxMarks: 25,
      }),
    ).toEqual({
      key: "marks-published:t1:2026-11-19T20:00:00Z",
      what: "Mathematics: Unit test 2 published for 8-B",
      detail: "By Meera Iyer · Published 20 Nov 2026 · Class average 17.4 out of 25",
      arrivedAt: "2026-11-19T20:00:00Z",
      href: "/dev/marks/tests/t1",
      action: "See results",
    });
  });

  it("leaves out who and the average when they are not known", () => {
    const item = publishedItem("dev", {
      testId: "t1",
      name: "Unit test 2",
      subject: "Mathematics",
      sectionLabel: "8-B",
      publishedAt: "2026-11-19T05:00:00Z",
      publishedBy: null,
      average: null,
      maxMarks: 25,
    });
    expect(item.detail).toBe("Published 19 Nov 2026");
  });
});

describe("a parent's notes about results", () => {
  const child = { id: "s/1", fullName: "Aarav Test" };
  function result(over: Partial<ResultRow> = {}): ResultRow {
    return {
      testId: "t1",
      name: "Unit test 2",
      subject: "Mathematics",
      component: null,
      conductedOn: "2026-11-12",
      maxMarks: 25,
      obtainedMarks: 21,
      absent: false,
      classAverage: 17.4,
      firstSharedAt: "2026-11-14T06:00:00Z",
      correctedAt: null,
      session: "2026-27",
      term: null,
      ...over,
    };
  }

  it("tells them a result was shared, with the mark and the class average, opening the results", () => {
    expect(resultItems(child, [result()], TODAY)).toEqual([
      {
        key: "result:t1:shared",
        what: "Aarav Test's Mathematics result: Unit test 2",
        detail: "21 out of 25 (84%) · Class average 17.4 out of 25",
        arrivedAt: "2026-11-14T06:00:00Z",
        href: "/parent/children/s%2F1#results",
        action: "See results",
      },
    ]);
  });

  it("puts a correction in the shared note's place, as new news", () => {
    const [item] = resultItems(child, [result({ obtainedMarks: 22, correctedAt: "2026-11-18T05:00:00Z" })], TODAY);
    expect(item).toMatchObject({
      key: "result:t1:corrected:2026-11-18T05:00:00Z",
      what: "Aarav Test's Mathematics mark was corrected: Unit test 2",
      detail: "22 out of 25 (88%) · Class average 17.4 out of 25 · Corrected on 18 Nov 2026",
      arrivedAt: "2026-11-18T05:00:00Z",
    });
  });

  it("says Absent, and leaves the average out below five marks", () => {
    expect(resultItems(child, [result({ absent: true, obtainedMarks: null, classAverage: null })], TODAY)[0]!.detail).toBe("Absent");
  });

  it("keeps 30 days of them", () => {
    expect(resultItems(child, [result({ firstSharedAt: "2026-10-22T06:00:00Z" })], TODAY)).toHaveLength(1);
    expect(resultItems(child, [result({ firstSharedAt: "2026-10-21T06:00:00Z" })], TODAY)).toEqual([]);
  });
});
