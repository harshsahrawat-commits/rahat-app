/**
 * How a Class's Sections compare, from their published marks and their
 * registers (Harsh, 27 November 2026: "an in-depth analysis of every class.
 * For each class: for every assignment, every exam, and attendance"; his
 * "all yes" to proposal 3: Class 9's page sets 9-A, 9-B and 9-C side by side
 * for every test, every subject and attendance, counting published marks
 * only, each number opening the Section's own page). The Class's page in
 * Classes reads each Section's results and attendance and these plain
 * functions decide every number it shows, so a test pins them.
 *
 * Every Section's numbers are its own "How it is doing" numbers
 * (section-analytics.ts), so a figure on the Class page always matches the
 * Section page it opens: a mark counts as a share of its test's full marks,
 * only the children in the Section today count, and the pass line is the
 * school's own pass mark (none set: nothing is below it).
 *
 * A test is set group by group, so the "Half-yearly" of 9-A and of 9-B are
 * usually two tests. They share a row when they are of the same subject and
 * carry the same name, ignoring case and spaces. Where one Section has two
 * tests of one name in a subject (a Standard and a Basic Maths group, say),
 * nothing says which of another Section's they match, so each of them takes
 * a row of its own, with its date, rather than be paired by guess. A test
 * only some Sections have shows nothing for the others.
 *
 * The children below the pass mark across the Class (CBSE Affiliation
 * Bye-Laws 9.2.17: the principal arranges remedial teaching) are the ones
 * each Section's subject pages already list, gathered in one place.
 */

import { sectionSummary, subjectDetail, type AnalysisInput, type TermScope } from "@/lib/marks/section-analytics";

/** One Section of the Class, as the page hands it over. */
export type ClassSectionInput = {
  id: string;
  label: string;
  results: AnalysisInput;
  /** Present days out of marked days over the stretch, and the days the register was taken; null when the person doesn't read the Section's register. */
  attendance: { percent: number | null; days: number } | null;
};

/** A Section's figure for a subject, or for every subject together. */
export type SubjectCell = {
  /** A whole percentage; null when its tests have no counted mark. */
  average: number | null;
  tests: number;
  /** Children under the pass mark; null with no pass mark set. */
  below: number | null;
};

/** A Section's figure for one test. */
export type TestCell = {
  testId: string;
  /** A whole percentage; null with no counted mark. */
  average: number | null;
  marked: number;
  absent: number;
  below: number | null;
};

export type TestRow = {
  key: string;
  name: string;
  /** The earliest day any Section held it; null when none says. */
  conductedOn: string | null;
  /** One per Section, in the Sections' order; null where the Section has no such test. */
  cells: (TestCell | null)[];
};

export type SubjectRow = {
  subjectId: string;
  subject: string;
  /** One per Section; null where the Section has no test of it in the stretch. */
  cells: (SubjectCell | null)[];
  /** Its tests, in the order they were held. */
  tests: TestRow[];
};

/** A child under the pass mark in at least one subject, with each such subject and their average in it. */
export type ClassChildBelow = {
  studentId: string;
  name: string;
  rollNo: string | null;
  sectionId: string;
  sectionLabel: string;
  subjects: { subjectId: string; subject: string; average: number }[];
};

export type ClassComparison = {
  sections: { id: string; label: string }[];
  /** Null where the person doesn't read the Section's register (an in-charge of other Classes). */
  attendance: ({ percent: number | null; days: number } | null)[];
  /** Every subject together, one per Section; null where the Section has no test in the stretch. */
  overall: (SubjectCell | null)[];
  /** By name. */
  subjects: SubjectRow[];
  /** Tests across every Section in the stretch. */
  tests: number;
  /** Section by Section in their order, then roll order; null with no pass mark set. */
  below: ClassChildBelow[] | null;
};

/** A test's name for matching across Sections: case and spaces don't count. */
const nameKey = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();

/** Held first; no date last; then by name. */
function rowOrder(a: TestRow, b: TestRow): number {
  if (a.conductedOn !== b.conductedOn) {
    if (a.conductedOn === null) return 1;
    if (b.conductedOn === null) return -1;
    return a.conductedOn.localeCompare(b.conductedOn);
  }
  return a.name.localeCompare(b.name, "en");
}

/** How the Class's Sections compare over a stretch of the session. */
export function classComparison(sections: readonly ClassSectionInput[], term: TermScope, passMark: number | null): ClassComparison {
  const summaries = sections.map((s) => sectionSummary(s.results, term, passMark));
  const names = new Map<string, string>();
  for (const sum of summaries) for (const sub of sum.subjects) if (!names.has(sub.subjectId)) names.set(sub.subjectId, sub.subject);

  const subjects = [...names]
    .sort(([, a], [, b]) => a.localeCompare(b, "en"))
    .map(([subjectId, subject]): SubjectRow => {
      const details = sections.map((s) => subjectDetail(s.results, subjectId, term, passMark));
      const rows = new Map<string, TestRow>();
      details.forEach((d, i) => {
        if (!d) return;
        const count = new Map<string, number>();
        for (const t of d.tests) count.set(nameKey(t.name), (count.get(nameKey(t.name)) ?? 0) + 1);
        for (const t of d.tests) {
          // A name this Section uses twice can't be matched to another Section's: a row of its own.
          const key = count.get(nameKey(t.name))! > 1 ? `${nameKey(t.name)}@${i}:${t.id}` : nameKey(t.name);
          const row = rows.get(key) ?? { key, name: t.name.trim(), conductedOn: null, cells: sections.map(() => null) };
          row.cells[i] = { testId: t.id, average: t.average, marked: t.marked, absent: t.absent, below: t.below };
          if (t.conductedOn !== null && (row.conductedOn === null || t.conductedOn < row.conductedOn)) row.conductedOn = t.conductedOn;
          rows.set(key, row);
        }
      });
      return {
        subjectId,
        subject,
        cells: summaries.map((sum) => {
          const found = sum.subjects.find((x) => x.subjectId === subjectId);
          return found ? { average: found.average, tests: found.tests, below: found.below } : null;
        }),
        tests: [...rows.values()].sort(rowOrder),
      };
    });

  let below: ClassChildBelow[] | null = null;
  if (passMark !== null) {
    below = [];
    sections.forEach((s) => {
      const bySubject = new Map<string, { subjectId: string; subject: string; average: number }[]>();
      for (const sub of subjects) {
        const d = subjectDetail(s.results, sub.subjectId, term, passMark);
        for (const c of d?.below ?? []) {
          if (c.average === null) continue;
          bySubject.set(c.studentId, [...(bySubject.get(c.studentId) ?? []), { subjectId: sub.subjectId, subject: sub.subject, average: c.average }]);
        }
      }
      // The Section's children are in roll order already; a child read twice (two places open today) is listed once.
      const listed = new Set<string>();
      for (const c of s.results.children) {
        if (listed.has(c.studentId)) continue;
        listed.add(c.studentId);
        const list = bySubject.get(c.studentId);
        if (list) below!.push({ studentId: c.studentId, name: c.name, rollNo: c.rollNo, sectionId: s.id, sectionLabel: s.label, subjects: list });
      }
    });
  }

  return {
    sections: sections.map((s) => ({ id: s.id, label: s.label })),
    attendance: sections.map((s) => s.attendance),
    overall: summaries.map((sum) => (sum.tests === 0 ? null : { average: sum.average, tests: sum.tests, below: sum.below })),
    subjects,
    tests: summaries.reduce((n, sum) => n + sum.tests, 0),
    below,
  };
}
