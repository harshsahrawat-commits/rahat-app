import type { ChildResults, ResultRow } from "@/lib/parent/results";
import { formatDate } from "@/lib/dates";
import { formatMarks, percentOf } from "@/lib/marks/sheet";
import { PARENT_COPY } from "./copy";

export type { ChildResults, ResultRow };

/**
 * What a family sees of their child's results (step 1's marks flow): easy to
 * read first, complete underneath (the owner, 29 October 2026: "easy to
 * understand for the parent while also making sure that we cover everything
 * and are as detailed as possible").
 *
 * On top, one small chart per subject: the child's percentage in each shared
 * test across the session as a line, the class average as a grey line beside
 * it, and a sentence that says it in words (the latest mark, up or down from
 * the test before, and the average across the tests shown). Under the charts,
 * every test in full. A switch shows one session or every session.
 *
 * A percentage, not the mark, is what the line plots, so a test out of 25 and
 * one out of 80 sit on the same scale. The mark itself is never hidden: the
 * sentence, the hover and the list all give it as the teacher wrote it.
 *
 * Pure: no fetching and no drawing, so a test pins every rule.
 */

/** The switch's value for every session at once. */
export const EVERY_SESSION = "every";

/**
 * Which session to show: the one chosen when the child has it, every session
 * when that was chosen and there is more than one, otherwise the newest. An
 * unknown session is not an error, as with the attendance year.
 */
export function pickSession(sessions: readonly string[], chosen: string | null): string | null {
  if (chosen === EVERY_SESSION && sessions.length > 1) return EVERY_SESSION;
  if (chosen && sessions.includes(chosen)) return chosen;
  return sessions[0] ?? null;
}

/** The tests of the session shown, newest first, as the endpoint sends them. */
export function testsShown(results: ChildResults, session: string | null): ResultRow[] {
  if (session === null) return [];
  return session === EVERY_SESSION ? results.tests : results.tests.filter((t) => t.session === session);
}

/** One test on a subject's chart. */
export type ChartPoint = {
  testId: string;
  name: string;
  heldOn: string | null;
  session: string;
  /** The child's percentage; empty when they were absent. */
  percent: number | null;
  /** The class average as a percentage; empty below five marks. */
  averagePercent: number | null;
  absent: boolean;
  /** "21 out of 25", or "Absent". */
  mark: string;
  /** "17.4 out of 25"; empty below five marks. */
  average: string | null;
};

export type SubjectChart = {
  subject: string;
  /** In the order the tests were held. */
  points: ChartPoint[];
  /** The newest test with a mark, and the one with a mark before it. */
  latest: ChartPoint | null;
  previous: ChartPoint | null;
  /** The child's average percentage across the tests with a mark. */
  childPercent: number | null;
  /** The class average's, across the same tests (those that have one). */
  classPercent: number | null;
  /** Tests with a mark. */
  marked: number;
};

export function outOf(value: number, max: number): string {
  return `${formatMarks(value)} out of ${formatMarks(max)}`;
}

/** The order tests were held in: by day, then name; a test with no day last. */
function heldOrder(a: ResultRow, b: ResultRow): number {
  if (a.conductedOn !== b.conductedOn) {
    if (a.conductedOn === null) return 1;
    if (b.conductedOn === null) return -1;
    return a.conductedOn.localeCompare(b.conductedOn);
  }
  return a.session.localeCompare(b.session) || a.name.localeCompare(b.name, "en");
}

function mean(values: readonly number[]): number | null {
  return values.length === 0 ? null : Math.round(values.reduce((sum, v) => sum + v, 0) / values.length);
}

export function toPoint(t: ResultRow): ChartPoint {
  const marked = !t.absent && t.obtainedMarks !== null;
  return {
    testId: t.testId,
    name: t.name,
    heldOn: t.conductedOn,
    session: t.session,
    percent: marked ? percentOf(t.obtainedMarks!, t.maxMarks) : null,
    averagePercent: t.classAverage === null ? null : percentOf(t.classAverage, t.maxMarks),
    absent: t.absent,
    mark: t.absent ? PARENT_COPY.results.absent : t.obtainedMarks === null ? PARENT_COPY.results.dash : outOf(t.obtainedMarks, t.maxMarks),
    average: t.classAverage === null ? null : outOf(t.classAverage, t.maxMarks),
  };
}

/** One chart per subject, in alphabetical order, each test in the order held. */
export function subjectCharts(tests: readonly ResultRow[]): SubjectChart[] {
  const bySubject = new Map<string, ResultRow[]>();
  for (const t of tests) bySubject.set(t.subject, [...(bySubject.get(t.subject) ?? []), t]);
  return [...bySubject.entries()]
    .sort(([a], [b]) => a.localeCompare(b, "en"))
    .map(([subject, rows]) => {
      const points = [...rows].sort(heldOrder).map(toPoint);
      const withMark = points.filter((p) => p.percent !== null);
      return {
        subject,
        points,
        latest: withMark.at(-1) ?? null,
        previous: withMark.at(-2) ?? null,
        childPercent: mean(withMark.map((p) => p.percent!)),
        classPercent: mean(withMark.flatMap((p) => (p.averagePercent === null ? [] : [p.averagePercent]))),
        marked: withMark.length,
      };
    });
}

/** Whether the latest test went up or down from the one before. */
export function trend(chart: Pick<SubjectChart, "latest" | "previous">): "up" | "down" | "same" | null {
  const { latest, previous } = chart;
  if (latest?.percent == null || previous?.percent == null) return null;
  if (latest.percent > previous.percent) return "up";
  return latest.percent < previous.percent ? "down" : "same";
}

/** The day a moment fell on in India: "13 Nov 2026". */
export function dayInIndia(at: string): string {
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(at));
  return formatDate(day);
}

/** "12 Nov", for the chart's axis. */
export function shortDay(iso: string | null): string {
  if (!iso) return "";
  const full = formatDate(iso);
  return full.split(" ").slice(0, 2).join(" ");
}

/** The room around a chart's plot, in pixels. */
export type ChartFrame = { left: number; right: number; top: number; bottom: number };

export type ChartGeometry = {
  /** The middle of each test's column. */
  xs: number[];
  /** Each column's width: the hover and focus target. */
  column: number;
  y: (percent: number) => number;
  /** The child's line, through every test with a mark. */
  childPath: string;
  /** The class average's line, through every test that has one. */
  averagePath: string;
  /** Where a new session starts, in every-session view. */
  sessionStarts: { x: number; session: string }[];
};

/**
 * Where everything sits on a chart width × height. Tests are spaced evenly in
 * the order held, not by date, so two tests a day apart do not pile up; the
 * axis names the first and last day.
 */
export function chartGeometry(points: readonly ChartPoint[], width: number, height: number, frame: ChartFrame): ChartGeometry {
  const plotWidth = Math.max(0, width - frame.left - frame.right);
  const plotHeight = Math.max(0, height - frame.top - frame.bottom);
  const column = points.length === 0 ? plotWidth : plotWidth / points.length;
  const xs = points.map((_, i) => round(frame.left + column * (i + 0.5)));
  const y = (percent: number) => round(frame.top + plotHeight * (1 - Math.min(100, Math.max(0, percent)) / 100));
  const path = (pick: (p: ChartPoint) => number | null) =>
    points
      .flatMap((p, i) => {
        const v = pick(p);
        return v === null ? [] : [`${xs[i]} ${y(v)}`];
      })
      .map((xy, i) => `${i === 0 ? "M" : "L"}${xy}`)
      .join(" ");
  const sessionStarts = points.flatMap((p, i) =>
    i === 0 || p.session !== points[i - 1]!.session ? [{ x: round(frame.left + column * i), session: p.session }] : [],
  );
  return {
    xs,
    column,
    y,
    childPath: path((p) => p.percent),
    averagePath: path((p) => p.averagePercent),
    sessionStarts,
  };
}

function round(n: number): number {
  return Math.round(n * 10) / 10;
}
