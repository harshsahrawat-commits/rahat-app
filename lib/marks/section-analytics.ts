/**
 * How a Section is doing, worked out from its published marks (Harsh, 3
 * November 2026: "an analytics card ... where she can view the class's
 * performance across all subjects, across one subject, or across one
 * particular exam or assignment"). The card on a Section's page in Classes,
 * and its three pages (all subjects, one subject, one test), read the
 * Section's results (readSectionResults) and these plain functions decide
 * every number they show, so a test pins them.
 *
 * - A mark counts as a share of its test's full marks, so a test out of 10
 *   and one out of 25 weigh the same per child. An average is the mean of
 *   every such share; a child marked absent, or with no mark, isn't counted.
 * - Only the children in the Section today are counted, as on its Results
 *   page.
 * - A term holds the tests put in it, and a test with no term counts in the
 *   term its date falls in (testInTerm, the same rule as testsOfTerm).
 * - The pass line is the school's own pass mark (School set-up). It has no
 *   default (the owner's decision, lib/settings/registry.ts): with none set,
 *   nothing is counted as below it. A child is below it in a subject when
 *   the average of their marks in that subject is under it, and in a test
 *   when their mark is under it (a mark exactly on it has passed, as in
 *   studentsBelowThreshold).
 */

import { bucketize, computeStats } from "@/lib/analysis";
import type { MarkValue } from "@/lib/marks/sheet";

/** A published test as the Section's results hold it. */
export type AnalysisTest = {
  id: string;
  name: string;
  conductedOn: string | null;
  maxMarks: number;
  termId: string | null;
  subjectId: string | null;
};

export type AnalysisChild = { studentId: string; name: string; rollNo: string | null };

/** What the Section's results hand over: its children in roll order, its subjects' tests, each test's marks. */
export type AnalysisInput = {
  children: readonly AnalysisChild[];
  subjects: readonly { subject: string; tests: readonly AnalysisTest[] }[];
  marks: ReadonlyMap<string, ReadonlyMap<string, MarkValue>>;
};

/** A stretch of the session: a term, or the whole session (null). */
export type TermScope = { id: string; startsOn: string; endsOn: string } | null;

/** Whether a test belongs to a term: put in it, or with no term and held inside it. The whole session holds every test. */
export function testInTerm(test: Pick<AnalysisTest, "termId" | "conductedOn">, term: TermScope): boolean {
  if (term === null) return true;
  if (test.termId !== null) return test.termId === term.id;
  return test.conductedOn !== null && test.conductedOn >= term.startsOn && test.conductedOn <= term.endsOn;
}

/** A mark as a percentage of its test's full marks. */
const share = (value: number, maxMarks: number) => (maxMarks > 0 ? (value / maxMarks) * 100 : 0);
const mean = (xs: readonly number[]) => (xs.length === 0 ? null : xs.reduce((a, b) => a + b, 0) / xs.length);
/** A percentage as the pages show it: a whole number. */
const whole = (x: number | null) => (x === null ? null : Math.round(x));

/** Each counted mark of these tests, as a share, for the children given. */
function shares(input: AnalysisInput, tests: readonly AnalysisTest[]): { studentId: string; share: number }[] {
  const out: { studentId: string; share: number }[] = [];
  for (const t of tests) {
    const byChild = input.marks.get(t.id);
    if (!byChild) continue;
    for (const c of input.children) {
      const m = byChild.get(c.studentId);
      if (m?.kind === "marks") out.push({ studentId: c.studentId, share: share(m.value, t.maxMarks) });
    }
  }
  return out;
}

/** Each child's average share over these tests, for those with a counted mark. */
function childAverages(input: AnalysisInput, tests: readonly AnalysisTest[]): Map<string, number> {
  const byChild = new Map<string, number[]>();
  for (const s of shares(input, tests)) byChild.set(s.studentId, [...(byChild.get(s.studentId) ?? []), s.share]);
  return new Map([...byChild].map(([id, xs]) => [id, mean(xs)!] as const));
}

/** Tests held first; a test with no date last; then by name. */
function heldOrder(a: AnalysisTest, b: AnalysisTest): number {
  if (a.conductedOn !== b.conductedOn) {
    if (a.conductedOn === null) return 1;
    if (b.conductedOn === null) return -1;
    return a.conductedOn.localeCompare(b.conductedOn);
  }
  return a.name.localeCompare(b.name, "en");
}

/** One subject over a stretch of the session. */
export type SubjectSummary = {
  subjectId: string;
  subject: string;
  tests: number;
  /** A whole percentage; null when none of its tests has a counted mark. */
  average: number | null;
  /** Children whose average in the subject is under the pass mark; null with no pass mark set. */
  below: number | null;
};

export type SectionSummary = {
  /** Every counted mark of every subject, a whole percentage; null with none. */
  average: number | null;
  tests: number;
  /** Subjects with a test in the stretch, in the order the results give them (by name). */
  subjects: SubjectSummary[];
  /** The subject with the lowest average, when at least two have one. */
  lowest: SubjectSummary | null;
  /** Children under the pass mark in at least one subject; null with no pass mark set. */
  below: number | null;
};

/** The tests of each subject in the stretch, by the subject's id; a test whose group has no subject is left out. */
function subjectsIn(input: AnalysisInput, term: TermScope): { subjectId: string; subject: string; tests: AnalysisTest[] }[] {
  const order: string[] = [];
  const bySubject = new Map<string, { subjectId: string; subject: string; tests: AnalysisTest[] }>();
  for (const s of input.subjects) {
    for (const t of s.tests) {
      if (t.subjectId === null || !testInTerm(t, term)) continue;
      const found = bySubject.get(t.subjectId);
      if (found) found.tests.push(t);
      else {
        order.push(t.subjectId);
        bySubject.set(t.subjectId, { subjectId: t.subjectId, subject: s.subject, tests: [t] });
      }
    }
  }
  return order.map((id) => bySubject.get(id)!);
}

/** How the Section is doing over a stretch of the session: overall, and subject by subject (the card and the first page). */
export function sectionSummary(input: AnalysisInput, term: TermScope, passMark: number | null): SectionSummary {
  const belowAny = new Set<string>();
  const exact = new Map<string, number | null>();
  const subjects = subjectsIn(input, term).map((s): SubjectSummary => {
    const avg = mean(shares(input, s.tests).map((x) => x.share));
    exact.set(s.subjectId, avg);
    let below: number | null = null;
    if (passMark !== null) {
      const under = [...childAverages(input, s.tests)].filter(([, a]) => a < passMark).map(([id]) => id);
      for (const id of under) belowAny.add(id);
      below = under.length;
    }
    return { subjectId: s.subjectId, subject: s.subject, tests: s.tests.length, average: whole(avg), below };
  });
  const all = subjectsIn(input, term).flatMap((s) => s.tests);
  const withAverage = subjects.filter((s) => exact.get(s.subjectId) !== null);
  const lowest =
    withAverage.length < 2
      ? null
      : withAverage.reduce((low, s) => (exact.get(s.subjectId)! < exact.get(low.subjectId)! ? s : low));
  return {
    average: whole(mean(shares(input, all).map((x) => x.share))),
    tests: all.length,
    subjects,
    lowest,
    below: passMark === null ? null : belowAny.size,
  };
}

/** One test, as a row of its subject's page. */
export type TestSummary = {
  id: string;
  name: string;
  conductedOn: string | null;
  maxMarks: number;
  /** A whole percentage; null with no counted mark. */
  average: number | null;
  /** In marks; null with no counted mark. */
  highest: number | null;
  lowest: number | null;
  marked: number;
  absent: number;
  /** Children under the pass mark in this test; null with no pass mark set. */
  below: number | null;
};

/** A child under the pass mark, with their average share (a subject) or their mark (a test). */
export type ChildBelow = AnalysisChild & { average: number | null; mark: number | null };

export type SubjectDetail = {
  subjectId: string;
  subject: string;
  /** A whole percentage over the subject's tests in the stretch; null with no counted mark. */
  average: number | null;
  /** In the order they were held. */
  tests: TestSummary[];
  /** In roll order; null with no pass mark set. */
  below: ChildBelow[] | null;
};

/** The marks of one test for the Section's children: the numbers, and who was absent, in roll order. */
function marksOf(input: AnalysisInput, test: AnalysisTest): { values: { child: AnalysisChild; value: number }[]; absent: AnalysisChild[] } {
  const byChild = input.marks.get(test.id);
  const values: { child: AnalysisChild; value: number }[] = [];
  const absent: AnalysisChild[] = [];
  for (const c of input.children) {
    const m = byChild?.get(c.studentId);
    if (m?.kind === "marks") values.push({ child: c, value: m.value });
    else if (m?.kind === "absent") absent.push(c);
  }
  return { values, absent };
}

/** Under the pass mark: a mark below the pass mark's share of the full marks. */
const underPass = (value: number, maxMarks: number, passMark: number) => value < (maxMarks * passMark) / 100;

function testSummary(input: AnalysisInput, test: AnalysisTest, passMark: number | null): TestSummary {
  const { values, absent } = marksOf(input, test);
  const stats = computeStats(values.map((v) => v.value));
  return {
    id: test.id,
    name: test.name,
    conductedOn: test.conductedOn,
    maxMarks: test.maxMarks,
    average: stats ? whole(share(stats.mean, test.maxMarks)) : null,
    highest: stats?.highest ?? null,
    lowest: stats?.lowest ?? null,
    marked: values.length,
    absent: absent.length,
    below: passMark === null ? null : values.filter((v) => underPass(v.value, test.maxMarks, passMark)).length,
  };
}

/** One subject over a stretch of the session (the second page); null when the Section has no test of it there. */
export function subjectDetail(input: AnalysisInput, subjectId: string, term: TermScope, passMark: number | null): SubjectDetail | null {
  const found = subjectsIn(input, term).find((s) => s.subjectId === subjectId);
  if (!found) return null;
  const tests = [...found.tests].sort(heldOrder);
  const averages = childAverages(input, tests);
  return {
    subjectId,
    subject: found.subject,
    average: whole(mean(shares(input, tests).map((x) => x.share))),
    tests: tests.map((t) => testSummary(input, t, passMark)),
    below:
      passMark === null
        ? null
        : input.children
            .filter((c) => (averages.get(c.studentId) ?? Infinity) < passMark)
            .map((c) => ({ ...c, average: whole(averages.get(c.studentId)!), mark: null })),
  };
}

/** The subject's name for an id, whatever the stretch, or null when the Section has no test of it at all. */
export function subjectName(input: AnalysisInput, subjectId: string): string | null {
  return subjectsIn(input, null).find((s) => s.subjectId === subjectId)?.subject ?? null;
}

/** A band of the spread of marks: a fifth of the full marks, the last one holding full marks too. */
export type Band = { fromPct: number; toPct: number; from: number; to: number; count: number };

export type TestDetail = {
  test: AnalysisTest;
  subject: string;
  marked: number;
  /** In roll order. */
  absent: AnalysisChild[];
  /** In marks; null with no counted mark. */
  average: number | null;
  median: number | null;
  highest: number | null;
  lowest: number | null;
  /** The average as a whole percentage. */
  averagePct: number | null;
  highestPct: number | null;
  lowestPct: number | null;
  bands: Band[];
  /** The pass mark in marks (33% of 25 is 8.25); null with no pass mark set. */
  passMarks: number | null;
  /** In roll order; null with no pass mark set. */
  below: ChildBelow[] | null;
};

/** One test of the Section (the third page); null when it isn't one of the Section's published tests. */
export function testDetail(input: AnalysisInput, testId: string, passMark: number | null): TestDetail | null {
  for (const s of input.subjects) {
    const test = s.tests.find((t) => t.id === testId);
    if (!test) continue;
    const { values, absent } = marksOf(input, test);
    const numbers = values.map((v) => v.value);
    const stats = computeStats(numbers);
    const pctOf = (x: number | null) => (x === null ? null : whole(share(x, test.maxMarks)));
    return {
      test,
      subject: s.subject,
      marked: values.length,
      absent,
      average: stats?.mean ?? null,
      median: stats?.median ?? null,
      highest: stats?.highest ?? null,
      lowest: stats?.lowest ?? null,
      averagePct: pctOf(stats?.mean ?? null),
      highestPct: pctOf(stats?.highest ?? null),
      lowestPct: pctOf(stats?.lowest ?? null),
      bands: bucketize(numbers, test.maxMarks, 5).map((b, i) => ({ fromPct: i * 20, toPct: (i + 1) * 20, from: b.from, to: b.to, count: b.count })),
      passMarks: passMark === null ? null : (test.maxMarks * passMark) / 100,
      below:
        passMark === null
          ? null
          : values.filter((v) => underPass(v.value, test.maxMarks, passMark)).map((v) => ({ ...v.child, average: null, mark: v.value })),
    };
  }
  return null;
}

/** A number of marks as the pages write it: at most two decimals, none when whole (14.5, 8.25, 15). */
export function marksInWords(n: number): string {
  return String(Math.round(n * 100) / 100);
}
