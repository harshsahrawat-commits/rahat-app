import { describe, expect, it } from "vitest";
import type { AskResult, Reply } from "@/lib/jev/system-one";
import { actByFrom, datesIn } from "./dates";
import { classesInWords, decide, decideWithoutJudge, QUESTIONS, STAGES } from "./judgments";

const n = (noul: number): Reply => ({ type: "noul", noul });
function result(o: { asks?: number; action?: string; stages?: Partial<Record<string, number>>; every?: number; assessment?: number }): AskResult {
  return {
    model: "jev-1.14.0",
    requestId: null,
    answers: {
      asks: n(o.asks ?? 0),
      action: { type: "choice", choice: o.action ?? "info", probabilities: {}, confidence: 0.9 },
      ...Object.fromEntries(STAGES.map((s) => [`stage_${s}`, n(o.stages?.[s] ?? 0)])),
      every_class: n(o.every ?? 0),
      assessment: n(o.assessment ?? 0),
    },
  };
}

describe("what a circular asks, decided in code", () => {
  it("asks every question in one request: the action as a Choice with its Noul, a Noul per stage, every Class and assessment", () => {
    expect(Object.keys(QUESTIONS)).toEqual([
      "asks",
      "action",
      "stage_foundational",
      "stage_preparatory",
      "stage_middle",
      "stage_secondary",
      "stage_senior_secondary",
      "every_class",
      "assessment",
    ]);
  });

  it("reads the Choice only when the circular asks something, and takes the date only from the circular's words", () => {
    expect(decide(result({ asks: 0.95, action: "by_date" }), "2026-11-30")).toMatchObject({ action: "by_date", actBy: "2026-11-30" });
    // A deadline with no date code could read is "act, no date given".
    expect(decide(result({ asks: 0.95, action: "by_date" }), null)).toMatchObject({ action: "no_date", actBy: null });
    // The Noul says it asks nothing: information, whatever the Choice picked, and no date.
    expect(decide(result({ asks: 0.4, action: "by_date" }), "2026-11-30")).toMatchObject({ action: "info", actBy: null });
    // It asks something but the Choice said information: act, no date.
    expect(decide(result({ asks: 0.9, action: "info" }), null).action).toBe("no_date");
    // A date in the words is not a deadline when JEV reads no deadline.
    expect(decide(result({ asks: 0.9, action: "no_date" }), "2026-12-01")).toMatchObject({ action: "no_date", actBy: null });
  });

  it("turns the stages into Classes, every Class standing alone", () => {
    const d = decide(result({ stages: { secondary: 0.9, senior_secondary: 0.8, middle: 0.3 }, assessment: 0.9 }), null);
    expect(d).toMatchObject({ stages: ["secondary", "senior_secondary"], everyClass: false, aboutAssessment: true });
    expect(decide(result({ every: 0.8, stages: { middle: 0.9 } }), null)).toMatchObject({ everyClass: true, stages: [] });
    expect(classesInWords(["secondary", "senior_secondary"], false)).toBe("Classes 9 to 12");
    expect(classesInWords(["foundational", "middle"], false)).toBe("Balvatika to Class 2 and Classes 6 to 8");
    expect(classesInWords(["secondary"], false)).toBe("Classes 9 to 10");
    expect(classesInWords([], true)).toBe("Every Class");
    expect(classesInWords([], false)).toBeNull();
  });

  it("without JEV, keeps only what code can tell", () => {
    expect(decideWithoutJudge("2026-11-30")).toMatchObject({ action: "by_date", actBy: "2026-11-30", stages: [], everyClass: false });
    expect(decideWithoutJudge(null).action).toBe("info");
  });
});

describe("the date to act by, from the circular's own words", () => {
  it("reads CBSE's ways of writing a date", () => {
    expect(datesIn("by 30.11.2026")).toEqual(["2026-11-30"]);
    expect(datesIn("latest by 30/11/2026 and 5-12-2026")).toEqual(["2026-11-30", "2026-12-05"]);
    expect(datesIn("on or before 30th November 2026")).toEqual(["2026-11-30"]);
    expect(datesIn("till 1 December, 2026")).toEqual(["2026-12-01"]);
    expect(datesIn("by November 30, 2026")).toEqual(["2026-11-30"]);
    expect(datesIn("31.02.2026")).toEqual([]);
  });

  it("takes the last date the quote gives, after the circular's own day and within a year of it", () => {
    expect(actByFrom("from 01.12.2026 to 15.12.2026", "2026-11-20")).toBe("2026-12-15");
    expect(actByFrom("by 30.11.2026", null)).toBe("2026-11-30");
    expect(actByFrom("circular dated 01.11.2026", "2026-11-20")).toBeNull();
    expect(actByFrom("by 30.11.2028", "2026-11-20")).toBeNull();
    expect(actByFrom("as soon as possible", "2026-11-20")).toBeNull();
    expect(actByFrom(null, "2026-11-20")).toBeNull();
  });
});
