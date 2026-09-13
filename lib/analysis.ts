/**
 * Pure statistics helpers for the analysis page. Kept here (not in components/)
 * so they're testable without React, and reusable across the analysis page,
 * the per-assessment breakdown, and any future PDF report generator.
 *
 * All functions accept arrays of numbers — caller filters to "submitted" marks
 * before passing in. Absent / pending marks are not counted.
 */

export type Stats = {
  count: number;
  mean: number;
  median: number;
  highest: number;
  lowest: number;
  /** Standard deviation. 0 when count < 2. */
  stdDev: number;
};

/** Returns null when the array is empty (avoids NaN propagation). */
export function computeStats(values: number[]): Stats | null {
  if (values.length === 0) return null;

  const sorted = [...values].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, n) => acc + n, 0);
  const mean = sum / sorted.length;
  const lowest = sorted[0]!;
  const highest = sorted[sorted.length - 1]!;

  const median =
    sorted.length % 2 === 1
      ? sorted[(sorted.length - 1) / 2]!
      : (sorted[sorted.length / 2 - 1]! + sorted[sorted.length / 2]!) / 2;

  let stdDev = 0;
  if (sorted.length >= 2) {
    const variance =
      sorted.reduce((acc, n) => acc + (n - mean) ** 2, 0) / sorted.length;
    stdDev = Math.sqrt(variance);
  }

  return {
    count: sorted.length,
    mean,
    median,
    highest,
    lowest,
    stdDev,
  };
}

/**
 * Bucket marks into a fixed number of equal-width buckets between 0 and
 * maxMarks. Useful for rendering a distribution histogram. Each bucket has
 * a `from` (inclusive) and `to` (exclusive, except the last bucket which
 * is inclusive on both ends) so every mark lands in exactly one bucket.
 */
export type Bucket = { from: number; to: number; count: number };

export function bucketize(
  values: number[],
  maxMarks: number,
  bucketCount: number = 5,
): Bucket[] {
  if (maxMarks <= 0 || bucketCount <= 0) return [];
  const width = maxMarks / bucketCount;
  const buckets: Bucket[] = Array.from({ length: bucketCount }, (_, i) => ({
    from: i * width,
    to: (i + 1) * width,
    count: 0,
  }));

  for (const v of values) {
    if (v < 0 || v > maxMarks) continue;
    // Last bucket is inclusive at the top so the perfect score lands inside.
    let idx = Math.floor(v / width);
    if (idx >= bucketCount) idx = bucketCount - 1;
    buckets[idx]!.count += 1;
  }

  return buckets;
}

/**
 * Identifies students performing below a threshold percentage of max marks.
 * Default threshold: 40% (Indian school passing convention). Returns the
 * student IDs sorted by ascending score (the most-at-risk first).
 */
export function studentsBelowThreshold(
  marks: Array<{ student_id: string; obtained_marks: number }>,
  maxMarks: number,
  thresholdPct: number = 40,
): string[] {
  if (maxMarks <= 0) return [];
  const cutoff = (maxMarks * thresholdPct) / 100;
  return marks
    .filter((m) => m.obtained_marks < cutoff)
    .sort((a, b) => a.obtained_marks - b.obtained_marks)
    .map((m) => m.student_id);
}

/**
 * Returns mark as percentage of max, rounded to one decimal.
 */
export function pct(obtained: number, maxMarks: number): number {
  if (maxMarks <= 0) return 0;
  return Math.round((obtained / maxMarks) * 1000) / 10;
}
