/**
 * A child's results as the parent endpoints hand them on (step 1's marks
 * flow): the contract of GET /api/parent/children/[studentId]/results, which
 * the web app's child page and, later, the phone apps read.
 *
 * Built field by field from `parent_child_results()`, so a function that
 * grows a column never widens what a family is sent.
 */

import type { Database } from "@/lib/supabase/database.types";

type ResultsRpcRow = Database["public"]["Functions"]["parent_child_results"]["Returns"][number];

/** One shared test, as a family sees it. */
export type ResultRow = {
  testId: string;
  name: string;
  subject: string;
  /** The part of assessment ("Periodic test"), when the teacher gave one. */
  component: string | null;
  conductedOn: string | null;
  maxMarks: number;
  /** Empty when the child was absent. */
  obtainedMarks: number | null;
  absent: boolean;
  /** The whole group's, empty below five marks. */
  classAverage: number | null;
  /** When the family first saw the test. */
  firstSharedAt: string;
  /** When a correction to this child's mark reached the family, if one did. */
  correctedAt: string | null;
  /** The session the test belongs to ("2026-27"). */
  session: string;
  term: string | null;
};

export type ChildResults = {
  /** Every session with a shared test, newest first. */
  sessions: string[];
  /** Newest first. */
  tests: ResultRow[];
};

export function toChildResults(rows: readonly ResultsRpcRow[]): ChildResults {
  const tests: ResultRow[] = rows.map((r) => ({
    testId: r.test_id,
    name: r.test_name,
    subject: r.subject,
    component: r.component,
    conductedOn: r.conducted_on,
    maxMarks: Number(r.max_marks),
    obtainedMarks: r.status === "absent" || r.obtained_marks === null ? null : Number(r.obtained_marks),
    absent: r.status === "absent",
    classAverage: r.class_average === null ? null : Number(r.class_average),
    firstSharedAt: r.first_shared_at,
    correctedAt: r.corrected_at,
    session: r.session_name,
    term: r.term_name,
  }));
  return {
    // Newest first, as the attendance years are ("2026-27" before "2025-26").
    sessions: [...new Set(tests.map((t) => t.session))].sort().reverse(),
    tests,
  };
}
