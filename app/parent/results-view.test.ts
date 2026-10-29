import { describe, expect, it } from "vitest";
import type { ResultRow } from "@/lib/parent/results";
import {
  EVERY_SESSION,
  chartGeometry,
  dayInIndia,
  pickSession,
  shortDay,
  subjectCharts,
  testsShown,
  trend,
} from "./results-view";

function test(over: Partial<ResultRow> = {}): ResultRow {
  return {
    testId: "t",
    name: "Unit test",
    subject: "Mathematics",
    component: null,
    conductedOn: "2026-11-12",
    maxMarks: 25,
    obtainedMarks: 20,
    absent: false,
    classAverage: null,
    firstSharedAt: "2026-11-13T05:00:00Z",
    correctedAt: null,
    session: "2026-27",
    term: null,
    ...over,
  };
}

describe("the session shown", () => {
  const sessions = ["2026-27", "2025-26"];

  it("is the newest unless another is chosen, and every session only when there is more than one", () => {
    expect(pickSession(sessions, null)).toBe("2026-27");
    expect(pickSession(sessions, "2025-26")).toBe("2025-26");
    expect(pickSession(sessions, "1999-00")).toBe("2026-27");
    expect(pickSession(sessions, EVERY_SESSION)).toBe(EVERY_SESSION);
    expect(pickSession(["2026-27"], EVERY_SESSION)).toBe("2026-27");
    expect(pickSession([], null)).toBeNull();
  });

  it("decides which tests show", () => {
    const results = { sessions, tests: [test({ testId: "a" }), test({ testId: "b", session: "2025-26" })] };
    expect(testsShown(results, "2026-27").map((t) => t.testId)).toEqual(["a"]);
    expect(testsShown(results, EVERY_SESSION).map((t) => t.testId)).toEqual(["a", "b"]);
    expect(testsShown(results, null)).toEqual([]);
  });
});

describe("a subject's chart", () => {
  it("puts each subject on its own chart, alphabetically, its tests in the order held", () => {
    const charts = subjectCharts([
      test({ testId: "m2", conductedOn: "2026-12-01" }),
      test({ testId: "e1", subject: "English" }),
      test({ testId: "m1", conductedOn: "2026-10-01" }),
      test({ testId: "m0", conductedOn: null }),
    ]);
    expect(charts.map((c) => c.subject)).toEqual(["English", "Mathematics"]);
    expect(charts[1]!.points.map((p) => p.testId)).toEqual(["m1", "m2", "m0"]);
  });

  it("plots percentages, so a test out of 25 and one out of 80 share a scale, and keeps the mark as written", () => {
    const [chart] = subjectCharts([
      test({ testId: "a", conductedOn: "2026-10-01", obtainedMarks: 21, maxMarks: 25, classAverage: 17.4 }),
      test({ testId: "b", conductedOn: "2026-11-01", obtainedMarks: 60, maxMarks: 80, classAverage: null }),
    ]);
    expect(chart!.points).toEqual([
      expect.objectContaining({ testId: "a", percent: 84, averagePercent: 70, mark: "21 out of 25", average: "17.4 out of 25" }),
      expect.objectContaining({ testId: "b", percent: 75, averagePercent: null, mark: "60 out of 80", average: null }),
    ]);
  });

  it("says Absent, plots nothing for the child that day, and leaves the test out of the child's average", () => {
    const [chart] = subjectCharts([
      test({ testId: "a", conductedOn: "2026-10-01", obtainedMarks: 20, classAverage: 15 }),
      test({ testId: "b", conductedOn: "2026-11-01", obtainedMarks: null, absent: true, classAverage: 10 }),
    ]);
    expect(chart!.points[1]).toMatchObject({ absent: true, percent: null, averagePercent: 40, mark: "Absent" });
    expect(chart!.latest?.testId).toBe("a");
    expect(chart!.previous).toBeNull();
    // Both averages over the same tests: the one the child sat.
    expect(chart!).toMatchObject({ childPercent: 80, classPercent: 60, marked: 1 });
  });

  it("tells whether the latest test went up or down from the one before", () => {
    const at = (a: number, b: number) =>
      trend(subjectCharts([test({ testId: "1", conductedOn: "2026-10-01", obtainedMarks: a }), test({ testId: "2", conductedOn: "2026-11-01", obtainedMarks: b })])[0]!);
    expect(at(18, 21)).toBe("up");
    expect(at(21, 18)).toBe("down");
    expect(at(20, 20)).toBe("same");
    expect(trend(subjectCharts([test()])[0]!)).toBeNull();
  });

  it("has no class figure until a test has a class average", () => {
    const [chart] = subjectCharts([test({ classAverage: null })]);
    expect(chart!.classPercent).toBeNull();
  });
});

describe("the chart's geometry", () => {
  const frame = { left: 40, right: 40, top: 20, bottom: 20 };

  it("spaces the tests evenly and runs 0% to 100% bottom to top", () => {
    const points = subjectCharts([
      test({ testId: "a", conductedOn: "2026-10-01", obtainedMarks: 0 }),
      test({ testId: "b", conductedOn: "2026-11-01", obtainedMarks: 25 }),
    ])[0]!.points;
    const g = chartGeometry(points, 280, 140, frame);
    expect(g.xs).toEqual([90, 190]);
    expect(g.column).toBe(100);
    expect(g.y(0)).toBe(120);
    expect(g.y(100)).toBe(20);
    expect(g.childPath).toBe("M90 120 L190 20");
  });

  it("draws the child's line through every test with a mark, and the class average's through every test with one", () => {
    const points = subjectCharts([
      test({ testId: "a", conductedOn: "2026-10-01", obtainedMarks: 25, classAverage: null }),
      test({ testId: "b", conductedOn: "2026-11-01", obtainedMarks: null, absent: true, classAverage: 25 }),
      test({ testId: "c", conductedOn: "2026-12-01", obtainedMarks: 0, classAverage: 0 }),
    ])[0]!.points;
    const g = chartGeometry(points, 380, 140, frame);
    expect(g.childPath).toBe("M90 20 L290 120");
    expect(g.averagePath).toBe("M190 20 L290 120");
  });

  it("marks where each session starts, for every-session view", () => {
    const points = subjectCharts([
      test({ testId: "a", conductedOn: "2026-02-01", session: "2025-26" }),
      test({ testId: "b", conductedOn: "2026-07-01", session: "2026-27" }),
    ])[0]!.points;
    expect(chartGeometry(points, 280, 140, frame).sessionStarts).toEqual([
      { x: 40, session: "2025-26" },
      { x: 140, session: "2026-27" },
    ]);
  });
});

describe("days", () => {
  it("are India's: a share at 8 pm UTC is the next morning there", () => {
    expect(dayInIndia("2026-11-12T20:00:00Z")).toBe("13 Nov 2026");
    expect(shortDay("2026-11-12")).toBe("12 Nov");
    expect(shortDay(null)).toBe("");
  });
});
