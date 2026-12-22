/**
 * A subject's marks and grade for a term on a report card (the documents'
 * core, pull request 9, the owner's answers 3a and 4a of 3 November 2026).
 *
 * A card has one Marks place for each subject, and Rahat keeps a mark for
 * each test (the Marks page), so the term's tests are added up and printed
 * out of their total: 17 of 20, 15 of 20 and 66 of 80 print as "98 / 120".
 * A test the child was absent for counts as nothing out of its maximum, and
 * the card says so beside the figure ("absent in 1 test"); a test with no
 * mark for the child is left out. Weightings ("best of two periodic tests")
 * and a card with a column for each test (#504) are later pieces.
 *
 * The grade is read from the term's percentage, rounded to a whole number,
 * on the bands of the stage whose card the child's Class prints: the
 * school's own, set by its admin (#512, grade-bands.ts), else the eight bands
 * CBSE schools print for Classes 6 to 10 (the owner's answer 4a). The
 * filled card (fill.ts) and, with pull request 11, every card of a Section
 * read the same rules, so a card the admin looks at matches the ones issued.
 */

/** One test's mark for the child: out of the test's maximum, or absent. */
export type TestMark = { maxMarks: number; obtained: number | null; absent: boolean };

export type TermMarks = { obtained: number; max: number; percent: number; absences: number };

/** One grade and the lowest whole percentage that earns it. */
export type GradeBand = { grade: string; from: number };

/** CBSE's eight bands, highest first: each grade from its lowest whole percentage. */
export const CBSE_BANDS: readonly GradeBand[] = [
  { grade: "A1", from: 91 },
  { grade: "A2", from: 81 },
  { grade: "B1", from: 71 },
  { grade: "B2", from: 61 },
  { grade: "C1", from: 51 },
  { grade: "C2", from: 41 },
  { grade: "D", from: 33 },
  { grade: "E", from: 0 },
];

/** The term's tests added up; null when the child has no mark in any of them. */
export function termMarks(tests: readonly TestMark[]): TermMarks | null {
  let obtained = 0;
  let max = 0;
  let absences = 0;
  for (const t of tests) {
    if (!Number.isFinite(t.maxMarks) || t.maxMarks <= 0) continue;
    if (t.absent) {
      absences += 1;
      max += t.maxMarks;
      continue;
    }
    if (t.obtained === null || !Number.isFinite(t.obtained)) continue;
    obtained += t.obtained;
    max += t.maxMarks;
  }
  if (max === 0) return null;
  // Marks are kept to two places (marks.obtained_marks numeric(6,2)), so the sum is rounded back to them.
  obtained = Math.round(obtained * 100) / 100;
  return { obtained, max, percent: (obtained / max) * 100, absences };
}

/** A number as a card prints it: whole, or with the places it has (17.5, never 17.50). */
export function markNumber(n: number): string {
  return String(Math.round(n * 100) / 100);
}

/** The Marks place for a subject: "98 / 120", and how many tests the child missed. */
export function marksInWords(t: TermMarks): string {
  const figure = `${markNumber(t.obtained)} / ${markNumber(t.max)}`;
  return t.absences === 0 ? figure : `${figure} (absent in ${t.absences} ${t.absences === 1 ? "test" : "tests"})`;
}

/**
 * The grade for a percentage on these bands (highest first, the last from 0,
 * as grade-bands.ts checks them), the percentage rounded to a whole number first.
 */
export function gradeOn(percent: number, bands: readonly GradeBand[]): string {
  const whole = Math.round(Math.min(100, Math.max(0, percent)));
  return (bands.find((b) => whole >= b.from) ?? bands[bands.length - 1]).grade;
}

/** The grade for a percentage on CBSE's eight bands. */
export function cbseGrade(percent: number): string {
  return gradeOn(percent, CBSE_BANDS);
}
