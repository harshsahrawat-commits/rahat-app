/**
 * Marks as items of "Waiting for you" and "For your information" (step 1's
 * marks flow; docs/school-architecture.md, part 9):
 *
 *   - a teacher's "Enter marks" for each test of their groups that has been
 *     held and is not yet published, due on its "Marks due by" day, so it
 *     enters the bell two days before and reads "Overdue" after (the owner,
 *     29 October 2026: "the principal or any authoritative position above the
 *     teacher usually tells them till what date they want the assignment or
 *     exam to be graded and the marks to be posted");
 *   - a Class teacher's note that a test of their Section was published;
 *   - a parent's note that a result was shared, or that a mark they had seen
 *     was corrected ("Corrected on", the owner's answer of the same day).
 *     A parent's results are never urgent and never wait for them.
 *
 * Pure: no Supabase, no React.
 */

import { istDayOf } from "@/lib/admissions/status-view";
import { addDays } from "@/lib/attendance/register";
import { formatDate } from "@/lib/dates";
import { dueOn, formatMarks, percentOf, type MarksCalendar, type SheetCounts } from "@/lib/marks/sheet";
import type { ResultRow } from "@/lib/parent/results";
import { INFO_DAYS, type InfoItem } from "./information";
import type { WaitingItem } from "./items";

export const MARKS_ITEM_COPY = {
  enter: (test: string, group: string) => `Enter marks: ${test} (${group})`,
  notStarted: "No marks entered yet",
  progress: (done: number, total: number) => `${done} of ${total} marked`,
  ready: "Every child has a mark: ready to publish",
  /** The class has children whose marks someone else enters (#1672): whether they have theirs isn't known here. */
  yoursDone: "Every child you enter marks for has one",
  correcting: "Being corrected: publish and share it again when it's done",
  enterAction: "Enter marks",
  publishAction: "Publish",
  published: (subject: string, test: string, section: string) => `${subject}: ${test} published for ${section}`,
  publishedBy: (name: string) => `By ${name}`,
  publishedOn: (day: string) => `Published ${day}`,
  average: (average: string, outOf: string) => `Class average ${average} out of ${outOf}`,
  seeResults: "See results",
  shared: (child: string, subject: string, test: string) => `${child}'s ${subject} result: ${test}`,
  corrected: (child: string, subject: string, test: string) => `${child}'s ${subject} mark was corrected: ${test}`,
  mark: (mark: string, outOf: string, percent: number) => `${mark} out of ${outOf} (${percent}%)`,
  absent: "Absent",
  correctedOn: (day: string) => `Corrected on ${day}`,
  seeResult: "See results",
} as const;

const COPY = MARKS_ITEM_COPY;

/** A test of the person's groups, not yet published. */
export type TestToMark = {
  testId: string;
  name: string;
  /** "Mathematics, 8-B", as the Marks pages name the group. */
  groupLabel: string;
  conductedOn: string | null;
  marksDueOn: string | null;
  /** The Classes of the group's Sections, for the calendar's exam weeks and school days. */
  classLevelIds: string[];
  counts: SheetCounts;
  /** Parents saw it before, and it is being corrected. */
  correcting: boolean;
};

/**
 * A teacher's "Enter marks" for one test, or null for a test not held yet,
 * which has nothing to mark, and for one whose children's marks are all
 * entered by someone else (#1672). It stays until the test is published.
 */
export function enterMarksItem(slug: string, t: TestToMark, today: string, calendar?: MarksCalendar): WaitingItem | null {
  if (!t.conductedOn || t.conductedOn > today) return null;
  if (t.counts.total === 0 && t.counts.elsewhere) return null;
  const done = t.counts.marked + t.counts.absent;
  const ready = t.counts.total > 0 && t.counts.missing === 0;
  return {
    key: `marks:${t.testId}`,
    what: COPY.enter(t.name, t.groupLabel),
    detail: t.correcting ? COPY.correcting : ready ? (t.counts.elsewhere ? COPY.yoursDone : COPY.ready) : done === 0 ? COPY.notStarted : COPY.progress(done, t.counts.total),
    dueOn: dueOn(t, calendar),
    arrivedOn: t.conductedOn,
    arrived: null,
    urgent: false,
    href: `/${slug}/marks/tests/${t.testId}`,
    action: ready ? COPY.publishAction : COPY.enterAction,
  };
}

/** A test of a Class teacher's Section, as it was published. */
export type PublishedTest = {
  testId: string;
  name: string;
  subject: string;
  sectionLabel: string;
  /** The ISO time it was published. */
  publishedAt: string;
  /** Who published it; empty when Rahat did, or the person has left. */
  publishedBy: string | null;
  average: number | null;
  maxMarks: number;
};

/** A Class teacher's note that a test of their Section was published. */
export function publishedItem(slug: string, p: PublishedTest): InfoItem {
  return {
    // The time as well as the test: publishing again after a correction is new news.
    key: `marks-published:${p.testId}:${p.publishedAt}`,
    what: COPY.published(p.subject, p.name, p.sectionLabel),
    detail: [
      p.publishedBy ? COPY.publishedBy(p.publishedBy) : null,
      COPY.publishedOn(formatDate(istDayOf(p.publishedAt))),
      p.average === null ? null : COPY.average(formatMarks(p.average), formatMarks(p.maxMarks)),
    ]
      .filter(Boolean)
      .join(" · "),
    arrivedAt: p.publishedAt,
    href: `/${slug}/marks/tests/${p.testId}`,
    action: COPY.seeResults,
  };
}

/**
 * A parent's notes about one child's results, for the last 30 days: a result
 * shared with them, or, once a mark they had seen was corrected and shared
 * again, the correction in its place.
 */
export function resultItems(
  child: { id: string; fullName: string },
  tests: readonly ResultRow[],
  today: string,
): InfoItem[] {
  const first = addDays(today, -(INFO_DAYS - 1));
  return tests.flatMap((t) => {
    const at = t.correctedAt ?? t.firstSharedAt;
    if (istDayOf(at) < first) return [];
    const outOf = formatMarks(t.maxMarks);
    const mark = t.absent
      ? COPY.absent
      : t.obtainedMarks === null
        ? null
        : COPY.mark(formatMarks(t.obtainedMarks), outOf, percentOf(t.obtainedMarks, t.maxMarks));
    const average = t.classAverage === null ? null : COPY.average(formatMarks(t.classAverage), outOf);
    return [
      {
        key: t.correctedAt ? `result:${t.testId}:corrected:${t.correctedAt}` : `result:${t.testId}:shared`,
        what: (t.correctedAt ? COPY.corrected : COPY.shared)(child.fullName, t.subject, t.name),
        detail: [mark, average, t.correctedAt ? COPY.correctedOn(formatDate(istDayOf(t.correctedAt))) : null].filter(Boolean).join(" · "),
        arrivedAt: at,
        href: `/parent/children/${encodeURIComponent(child.id)}#results`,
        action: COPY.seeResult,
      },
    ];
  });
}
