import { describe, it, expect } from "vitest";
import {
  computeStats,
  bucketize,
  studentsBelowThreshold,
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
