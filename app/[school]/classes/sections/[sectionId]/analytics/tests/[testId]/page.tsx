/**
 * How a Section did in one test (Harsh, 3 November 2026: "across one
 * particular exam or assignment"; the approved mock-up), opened from the
 * test's row on its subject's page. The class average, the middle mark, the
 * highest and the lowest; how the marks spread over five bands, each a fifth
 * of the full marks; with a pass mark set, the children under it by name and
 * mark, each opening the child's page; who was absent; and a link to every
 * child's mark on the Section's Results page.
 *
 * Every number comes from lib/marks/section-analytics.ts, counted over the
 * children in the Section today. Only the principal and the admin reach it
 * (seesClasses); a test that isn't one of the Section's published tests, a
 * Section that isn't the school's, or a mistyped address, is "not found".
 * Every read goes through the person's own sign-in, and one that fails
 * reaches the "couldn't load" screen (#75). Plain links (#252).
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { todayInIndia } from "@/lib/attendance/register";
import { marksInWords, testDetail, testInTerm } from "@/lib/marks/section-analytics";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { dayInWords } from "@/lib/school/dates";
import { staffForPage } from "@/lib/school/staff-actor";
import { isUuid } from "@/lib/school/sessions";
import { schoolWords } from "../../../../../../admin/school-words";
import { readSectionResults } from "../../../../../../marks/results";
import { classesWords } from "../../../../../copy";
import Crumbs from "../../../../../Crumbs";
import ChildList from "../../../../../ChildList";
import { readSectionView, seesClasses } from "../../../../../read";
import { readSessionTerms } from "../../../../../section-parts";

export async function generateMetadata({ params }: { params: Promise<{ school: string; sectionId: string; testId: string }> }): Promise<Metadata> {
  const { school, sectionId, testId } = await params;
  const actor = await staffForPage(school);
  if (!actor) return {};
  const COPY = classesWords((await schoolWords(actor.schoolId)).terms);
  if (!seesClasses(actor.role) || !isUuid(sectionId) || !isUuid(testId)) return { title: COPY.tabTitle };
  const results = await readSectionResults(actor, sectionId.toLowerCase(), { averages: false });
  const detail = results ? testDetail(results, testId.toLowerCase(), null) : null;
  return { title: results && detail ? COPY.testTab(detail.subject, detail.test.name, results.label) : COPY.tabTitle };
}

const H1 = "font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight";
const H2 = "mt-10 font-heading font-semibold text-text text-[22px] leading-[1.3]";
/** The tallest bar of the spread, in pixels. */
const BAR_MAX = 200;
/** An average of marks to one decimal (14.5); the other figures keep two (marksInWords). */
const oneDecimal = (n: number) => String(Math.round(n * 10) / 10);

export default async function SectionTestDoingPage({ params }: { params: Promise<{ school: string; sectionId: string; testId: string }> }) {
  const { school, sectionId: asked, testId: askedTest } = await params;
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const { settings, terms: words } = await schoolWords(actor.schoolId);
  const COPY = classesWords(words);

  if (!seesClasses(actor.role)) {
    return (
      <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
        <h1 className={H1}>{COPY.heading}</h1>
        <div className={`mt-4 ${PROSE}`}>
          <p className="text-text text-[18px] leading-[1.55]">{COPY.notForYou}</p>
          <p className="mt-2 text-muted text-[18px] leading-[1.55]">{COPY.notForYouHint}</p>
        </div>
      </section>
    );
  }
  if (!isUuid(asked) || !isUuid(askedTest)) notFound();
  const sectionId = asked.toLowerCase();
  const today = todayInIndia();
  const [view, results] = await Promise.all([readSectionView(actor, sectionId, today), readSectionResults(actor, sectionId, { averages: false })]);
  if (!view || !results) notFound();
  const pass = settings.passMarkPercent;
  const d = testDetail(results, askedTest.toLowerCase(), pass);
  if (!d) notFound();
  // The subject's page for the term the test counts in, so the test is on it.
  const term = (await readSessionTerms(actor, view.sessionId)).find((t) => testInTerm(d.test, t)) ?? null;
  const base = `/${school}/classes/sections/${sectionId}/analytics`;
  const outOf = marksInWords(d.test.maxMarks);
  const tallest = Math.max(...d.bands.map((b) => b.count), 1);
  const bands = d.bands.map((b, i) => ({
    ...b,
    name: COPY.band(b.fromPct, b.toPct),
    marks: COPY.bandMarks(marksInWords(b.from), marksInWords(b.to), i === 0),
    height: Math.round((b.count / tallest) * BAR_MAX),
  }));
  const stats = [
    { term: COPY.statAverage, value: d.average === null ? null : COPY.marksOf(oneDecimal(d.average), outOf), note: d.averagePct === null ? null : COPY.percent(d.averagePct) },
    { term: COPY.statMiddle, value: d.median === null ? null : COPY.marksOf(marksInWords(d.median), outOf), note: d.median === null ? null : COPY.middleHint(marksInWords(d.median)) },
    { term: COPY.statHighest, value: d.highest === null ? null : COPY.marksOf(marksInWords(d.highest), outOf), note: d.highestPct === null ? null : COPY.percent(d.highestPct) },
    { term: COPY.statLowest, value: d.lowest === null ? null : COPY.marksOf(marksInWords(d.lowest), outOf), note: d.lowestPct === null ? null : COPY.percent(d.lowestPct) },
  ];

  return (
    <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
      <Crumbs
        trail={[
          { label: COPY.heading, href: `/${school}/classes` },
          { label: view.className, href: `/${school}/classes/${view.classId}` },
          { label: view.label, href: `/${school}/classes/sections/${sectionId}` },
          { label: COPY.doingCard(view.label), href: base },
          ...(d.test.subjectId && d.subject
            ? [{ label: d.subject, href: `${base}/subjects/${d.test.subjectId}${term ? `?term=${term.id}` : "?term=session"}` }]
            : []),
          { label: d.test.name },
        ]}
      />
      <h1 className={`mt-3 ${H1}`}>{COPY.testTitle(d.subject, d.test.name)}</h1>
      <p className={`mt-2 text-[16px] leading-[1.55] text-muted tabular-nums ${PROSE}`}>
        {COPY.testFacts(d.test.conductedOn ? (dayInWords(d.test.conductedOn) ?? d.test.conductedOn) : null, outOf, d.marked, d.absent.length, pass)}
      </p>

      <div className="max-w-[64rem]">
        {d.marked === 0 ? (
          <p className={`mt-8 text-[18px] leading-[1.55] text-text ${PROSE}`}>{COPY.noTestMarks}</p>
        ) : (
          <>
            <dl className="mt-8 grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-x-8 gap-y-5 rounded-md border border-border bg-surface px-5 py-5 sm:px-6">
              {stats.map((s) => (
                <div key={s.term} className="flex flex-col gap-1">
                  <dt className="text-[15px] text-muted">{s.term}</dt>
                  <dd className="text-[24px] font-semibold leading-[1.2] text-text tabular-nums">{s.value}</dd>
                  {s.note ? <dd className="text-[15px] text-muted tabular-nums">{s.note}</dd> : null}
                </div>
              ))}
            </dl>

            <h2 className={H2}>{COPY.spreadHeading}</h2>
            <p className={`mt-2 text-[15px] leading-[1.5] text-muted ${PROSE}`}>{COPY.spreadHint(d.marked)}</p>
            <figure role="img" aria-label={COPY.spreadLabel(bands)} className="mt-5 flex">
              {bands.map((b) => (
                <div key={b.fromPct} className="flex flex-1 flex-col items-center gap-1">
                  <div className="flex h-[236px] w-full flex-col items-center justify-end gap-1.5 border-b border-edge">
                    <span className="text-[15px] font-medium text-text tabular-nums">{b.count}</span>
                    {b.height > 0 ? <span className="block w-12 rounded-t-[4px] bg-primary sm:w-16" style={{ height: `${b.height}px` }} /> : null}
                  </div>
                  <span className="mt-1.5 text-center text-[15px] font-medium text-text">{b.name}</span>
                  <span className="text-center text-[15px] text-muted tabular-nums">{b.marks}</span>
                </div>
              ))}
            </figure>
          </>
        )}

        {d.below === null || d.passMarks === null || pass === null || d.marked === 0 ? null : (
          <>
            <h2 className={H2}>{COPY.belowHeading}</h2>
            <p className={`mt-2 text-[15px] leading-[1.5] text-muted tabular-nums ${PROSE}`}>
              {COPY.belowTestHint(d.below.length, pass, marksInWords(d.passMarks), outOf)}
            </p>
            {d.below.length === 0 ? null : (
              <ChildList
                school={school}
                from={`${base}/tests/${askedTest.toLowerCase()}`}
                rows={d.below.map((c) => ({
                  studentId: c.studentId,
                  name: c.name,
                  roll: COPY.rollNo(c.rollNo),
                  value: COPY.marksOf(marksInWords(c.mark ?? 0), outOf),
                }))}
              />
            )}
          </>
        )}

        {d.absent.length > 0 ? (
          <p className="mt-4 text-[15px] leading-[1.5] text-muted">{COPY.absentList(d.absent.map((c) => COPY.absentName(c.name, c.rollNo)))}</p>
        ) : null}
        <p className="mt-6 text-[18px]">
          <a href={`/${school}/marks/sections/${sectionId}`} className="text-primary underline-offset-4 hover:underline">
            {COPY.everyMark}
          </a>
        </p>
      </div>
    </section>
  );
}
