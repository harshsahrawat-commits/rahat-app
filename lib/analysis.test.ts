import { describe, it, expect } from "vitest";
import {
  computeStats,
  bucketize,
  studentsBelowThreshold,
  bucketIsBelowPassMark,
  countBelowPassMark,
  PASS_MARK_PCT,
  pct,
} from "./analysis";

describe("computeStats", () => {
  it("returns null for an empty array (no NaN propagation)", () => {
    expect(computeStats([])).toBeNull();
  });

  it("computes stats for a single value", () => {
    const s = computeStats([20]);
    expect(s).not.toBeNull();
    expect(s!.count).toBe(1);
    expect(s!.mean).toBe(20);
    expect(s!.median).toBe(20);
    expect(s!.highest).toBe(20);
    expect(s!.lowest).toBe(20);
    expect(s!.stdDev).toBe(0); // single value has zero spread
  });

  it("computes mean, median, highest, lowest correctly", () => {
    const s = computeStats([10, 20, 30, 40, 50])!;
    expect(s.count).toBe(5);
    expect(s.mean).toBe(30);
    expect(s.median).toBe(30);
    expect(s.highest).toBe(50);
    expect(s.lowest).toBe(10);
  });

  it("computes the average of the two middle values for an even-sized set", () => {
    const s = computeStats([10, 20, 30, 40])!;
    expect(s.median).toBe(25);
  });

  it("handles unsorted input", () => {
    const s = computeStats([50, 10, 30, 20, 40])!;
    expect(s.median).toBe(30);
    expect(s.lowest).toBe(10);
    expect(s.highest).toBe(50);
  });

  it("handles half-marks (decimals)", () => {
    const s = computeStats([8.5, 9, 9.5])!;
    expect(s.mean).toBe(9);
    expect(s.median).toBe(9);
    expect(s.lowest).toBe(8.5);
    expect(s.highest).toBe(9.5);
  });
});

describe("bucketize", () => {
  it("creates the requested number of equal-width buckets", () => {
    const b = bucketize([], 50, 5);
    expect(b).toHaveLength(5);
    expect(b[0]!.from).toBe(0);
    expect(b[0]!.to).toBe(10);
    expect(b[4]!.from).toBe(40);
    expect(b[4]!.to).toBe(50);
  });

  it("places marks into the correct bucket", () => {
    // maxMarks=50, 5 buckets → widths 0-10, 10-20, 20-30, 30-40, 40-50
    const b = bucketize([5, 15, 25, 35, 45], 50, 5);
    expect(b.map((x) => x.count)).toEqual([1, 1, 1, 1, 1]);
  });

  it("keeps the perfect score in the top bucket (inclusive)", () => {
    const b = bucketize([50], 50, 5);
    expect(b[4]!.count).toBe(1);
    expect(b[0]!.count).toBe(0);
  });

  it("ignores marks outside the 0..maxMarks range", () => {
    const b = bucketize([-5, 60, 25], 50, 5);
    expect(b.reduce((sum, x) => sum + x.count, 0)).toBe(1);
  });

  it("returns an empty array on degenerate inputs", () => {
    expect(bucketize([1, 2, 3], 0, 5)).toEqual([]);
    expect(bucketize([1, 2, 3], 50, 0)).toEqual([]);
  });
});

describe("studentsBelowThreshold", () => {
  it("returns IDs of students below the cutoff, sorted ascending by score", () => {
    const marks = [
      { student_id: "a", obtained_marks: 18 },
      { student_id: "b", obtained_marks: 30 },
      { student_id: "c", obtained_marks: 8 },
      { student_id: "d", obtained_marks: 45 },
    ];
    // 40% of 50 = 20. Below: a (18), c (8). Sorted ascending: c, a.
    expect(studentsBelowThreshold(marks, 50)).toEqual(["c", "a"]);
  });

  it("respects custom thresholds", () => {
    const marks = [
      { student_id: "a", obtained_marks: 30 },
      { student_id: "b", obtained_marks: 35 },
    ];
    // 80% of 50 = 40. Both below.
    expect(studentsBelowThreshold(marks, 50, 80)).toEqual(["a", "b"]);
  });

  it("returns empty when no students are below the threshold", () => {
    const marks = [{ student_id: "a", obtained_marks: 50 }];
    expect(studentsBelowThreshold(marks, 50)).toEqual([]);
  });
});

describe("pct", () => {
  it("computes percentages rounded to one decimal place", () => {
    expect(pct(20, 50)).toBe(40);
    expect(pct(33, 50)).toBe(66);
    expect(pct(20, 30)).toBe(66.7);
  });

  it("returns 0 for degenerate inputs", () => {
    expect(pct(20, 0)).toBe(0);
  });
});

// The analysis page shows the same fact twice: the distribution chart shades
// the bars that are below the pass mark, and the list underneath names the
// students below it. They once contradicted each other on screen (a caption
// about "darker bars" pointing at two passing bars), so the rule lives here and
// these tests pin the two views to one answer.
describe("pass mark: the chart and the below-40% list never disagree", () => {
  const MAX = 50; // 40% of 50 is exactly 20

  // Which bar a single student lands in, and whether that bar is shaded "below".
  function barIsShadedBelow(score: number, maxMarks: number = MAX): boolean {
    const bucket = bucketize([score], maxMarks).find((b) => b.count === 1);
    if (!bucket) throw new Error(`score ${score} landed in no bucket`);
    return bucketIsBelowPassMark(bucket, maxMarks);
  }

  function isOnBelowList(score: number, maxMarks: number = MAX): boolean {
    return (
      studentsBelowThreshold(
        [{ student_id: "s", obtained_marks: score }],
        maxMarks,
      ).length === 1
    );
  }

  it("the pass mark is 40%", () => {
    expect(PASS_MARK_PCT).toBe(40);
  });

  it("a student EXACTLY at 40% has passed: passing bar, not on the list", () => {
    expect(barIsShadedBelow(20)).toBe(false);
    expect(isOnBelowList(20)).toBe(false);
  });

  it("a student just below 40% is below: shaded bar, on the list", () => {
    for (const score of [19, 19.5, 19.99]) {
      expect(barIsShadedBelow(score)).toBe(true);
      expect(isOnBelowList(score)).toBe(true);
    }
  });

  it("a student just above 40% has passed: passing bar, not on the list", () => {
    for (const score of [20.01, 20.5, 21]) {
      expect(barIsShadedBelow(score)).toBe(false);
      expect(isOnBelowList(score)).toBe(false);
    }
  });

  it("shades exactly the two bars under the 40% edge", () => {
    const flags = bucketize([], MAX).map((b) => bucketIsBelowPassMark(b, MAX));
    expect(flags).toEqual([true, true, false, false, false]);
  });

  it("the reported case — 35, 37 and 48 out of 50 — shades nobody as below", () => {
    const scores = [35, 37, 48];
    const buckets = bucketize(scores, MAX);
    const shadedAndPopulated = buckets.filter(
      (b) => b.count > 0 && bucketIsBelowPassMark(b, MAX),
    );
    expect(shadedAndPopulated).toEqual([]);
    expect(countBelowPassMark(buckets, MAX)).toBe(0);
    expect(
      studentsBelowThreshold(
        scores.map((s, i) => ({ student_id: `s${i}`, obtained_marks: s })),
        MAX,
      ),
    ).toEqual([]);
  });

  it("counts the students in shaded bars, and matches the list's length", () => {
    const scores = [5, 19.5, 20, 35, 50]; // two below, one exactly at, two above
    const buckets = bucketize(scores, MAX);
    expect(countBelowPassMark(buckets, MAX)).toBe(2);
    expect(
      studentsBelowThreshold(
        scores.map((s, i) => ({ student_id: `s${i}`, obtained_marks: s })),
        MAX,
      ),
    ).toHaveLength(2);
  });

  it("INVARIANT: for every half-mark, the bar is shaded iff the student is listed", () => {
    for (const maxMarks of [10, 20, 25, 30, 40, 50, 75, 80, 100]) {
      for (let score = 0; score <= maxMarks; score += 0.5) {
        expect(
          barIsShadedBelow(score, maxMarks),
          `${score}/${maxMarks}: chart and list disagree`,
        ).toBe(isOnBelowList(score, maxMarks));
      }
    }
  });

  it("never shades a bar that straddles the pass mark (it holds students who passed)", () => {
    // 4 buckets over 100 puts 40% INSIDE the 25–50 bucket.
    const buckets = bucketize([], 100, 4);
    expect(buckets.map((b) => bucketIsBelowPassMark(b, 100))).toEqual([
      true,
      false,
      false,
      false,
    ]);
  });

  it("with the default 5 buckets, no bar straddles the pass mark", () => {
    for (const maxMarks of [10, 25, 50, 80, 100]) {
      const cutoff = (maxMarks * PASS_MARK_PCT) / 100;
      for (const b of bucketize([], maxMarks)) {
        expect(b.from < cutoff && b.to > cutoff).toBe(false);
      }
    }
  });

  it("is safe on degenerate input", () => {
    expect(bucketIsBelowPassMark({ from: 0, to: 0, count: 0 }, 0)).toBe(false);
    expect(countBelowPassMark([], 0)).toBe(0);
  });
});
