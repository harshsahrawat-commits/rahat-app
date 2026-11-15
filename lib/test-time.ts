/**
 * Time limits for tests, scaled for slower machines. Vitest's own defaults
 * (5 seconds a test, 10 a hook, set in vitest.config.mts) and every limit a
 * test sets for itself are multiplied by TEST_TIME_SCALE. It is 1 everywhere
 * but on the owner's Mac runner, where CI sets it (.github/workflows/ci.yml;
 * docs/operations.md, "Checks on the Mac"): there, under Rosetta and
 * alongside the suite's other heavy tests, a test that prints or resizes
 * pictures ran 17 to 45 times slower than on GitHub's machines (15 November
 * 2026), and a test's own limit would otherwise override the Mac's longer
 * default.
 *
 * So a test that needs a limit of its own writes `testLimit(60_000)`, never a
 * bare number; lib/test-time.test.ts fails on a bare one.
 */

/** The scale named by `raw`, or 1 when it is missing, not a number or below 1. */
export function timeScaleFrom(raw: string | undefined): number {
  const scale = Number(raw);
  return Number.isFinite(scale) && scale >= 1 ? scale : 1;
}

/** How much longer than on GitHub's machines every test may take here. */
export const TEST_TIME_SCALE = timeScaleFrom(process.env.TEST_TIME_SCALE);

/** A test's or hook's own time limit: `ms` as on GitHub's machines, scaled for this one. */
export function testLimit(ms: number): number {
  return Math.round(ms * TEST_TIME_SCALE);
}
