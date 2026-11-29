/**
 * How a Section is doing in one subject (Harsh, 3 November 2026; the
 * approved mock-up), opened from that subject's card on the Section's "How
 * 4-A is doing" page, for the stretch chosen there (a term, or the whole
 * session, carried in ?term=). The subject's average over its published
 * tests, how it moved from the first test to the latest, who teaches it
 * today; each test in the order it was held with its average, highest and
 * lowest marks, how many were below the pass mark and how many were absent,
 * each opening the test; and, with a pass mark set, the children whose
 * marks in the subject average under it, each opening the child's page.
 *
 * Every number comes from lib/marks/section-analytics.ts, counted over the
 * children in the Section today. Only the principal and the admin reach it
 * (seesClasses); a subject the Section has no published test of, a Section
 * that isn't the school's, or a mistyped address, is "not found". Every read
 * goes through the person's own sign-in, and one that fails reaches the
 * "couldn't load" screen (#75). Plain links (#252).
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { todayInIndia } from "@/lib/attendance/register";
import { marksInWords, subjectDetail, subjectName } from "@/lib/marks/section-analytics";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { dayInWords } from "@/lib/school/dates";
import { staffForPage } from "@/lib/school/staff-actor";
import { isUuid } from "@/lib/school/sessions";
import { schoolWords } from "../../../../../../admin/school-words";
import { readSectionResults } from "../../../../../../marks/results";
import { classesWords } from "../../../../../copy";
import Crumbs from "../../../../../Crumbs";
import ChildList from "../../../../../ChildList";
import { Bar, Glance } from "../../../../../DoingParts";
import { readSectionView, seesClasses } from "../../../../../read";
import { analysisScope, askedTerm, readSectionTeachers, readSessionTerms } from "../../../../../section-parts";

export async function generateMetadata({ params }: { params: Promise<{ school: string; sectionId: string; subjectId: string }> }): Promise<Metadata> {
  const { school, sectionId, subjectId } = await params;
  const actor = await staffForPage(school);
  if (!actor) return {};
  const COPY = classesWords((await schoolWords(actor.schoolId)).terms);
  if (!seesClasses(actor.role) || !isUuid(sectionId) || !isUuid(subjectId)) return { title: COPY.tabTitle };
  const results = await readSectionResults(actor, sectionId.toLowerCase(), { averages: false });
  const subject = results ? subjectName(results, subjectId.toLowerCase()) : null;
  return { title: results && subject ? COPY.subjectTab(subject, results.label) : COPY.tabTitle };
}

const H1 = "font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight";
const H2 = "mt-10 font-heading font-semibold text-text text-[22px] leading-[1.3]";

export default async function SectionSubjectDoingPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; sectionId: string; subjectId: string }>;
  searchParams: Promise<{ term?: string | string[] }>;
}) {
  const [{ school, sectionId: asked, subjectId: askedSubject }, query] = await Promise.all([params, searchParams]);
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
  if (!isUuid(asked) || !isUuid(askedSubject)) notFound();
  const sectionId = asked.toLowerCase();
  const subjectId = askedSubject.toLowerCase();
  const today = todayInIndia();
  const [view, results, teaching] = await Promise.all([
    readSectionView(actor, sectionId, today),
    readSectionResults(actor, sectionId, { averages: false }),
    readSectionTeachers(actor, sectionId, today),
  ]);
  if (!view || !results) notFound();
  const subject = subjectName(results, subjectId);
  if (subject === null) notFound();
  const { term } = analysisScope(await readSessionTerms(actor, view.sessionId), today, askedTerm(query.term));
  const pass = settings.passMarkPercent;
  const detail = subjectDetail(results, subjectId, term, pass);
  const teachers = [...new Set(teaching.subjects.filter((s) => s.subject === subject).flatMap((s) => s.teachers))];
  const base = `/${school}/classes/sections/${sectionId}/analytics`;
  const withAverage = (detail?.tests ?? []).filter((t) => t.average !== null);
  const first = withAverage.length >= 2 ? withAverage[0]!.average : null;
  const latest = withAverage.length >= 2 ? withAverage.at(-1)!.average : null;

  return (
    <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
      <Crumbs
        trail={[
          { label: COPY.heading, href: `/${school}/classes` },
          { label: view.className, href: `/${school}/classes/${view.classId}` },
          { label: view.label, href: `/${school}/classes/sections/${sectionId}` },
          { label: COPY.doingCard(view.label), href: `${base}${term ? `?term=${term.id}` : "?term=session"}` },
          { label: subject },
        ]}
      />
      <h1 className={`mt-3 ${H1}`}>{COPY.subjectTitle(subject, view.label)}</h1>
      <p className={`mt-2 text-[16px] leading-[1.55] text-muted ${PROSE}`}>{COPY.subjectFacts(term?.name ?? null, teachers, pass)}</p>

      {detail === null ? (
        <div className={`mt-8 ${PROSE}`}>
          <p className="text-[18px] leading-[1.55] text-text">{COPY.subjectNone(subject, term?.name ?? null)}</p>
          <p className="mt-2 text-[16px] leading-[1.55] text-muted">{COPY.doingNoneHint}</p>
        </div>
      ) : (
        <>
          <Glance
            label={COPY.subjectTitle(subject, view.label)}
            lead={detail.average === null ? COPY.noMarks : COPY.average(detail.average)}
            scope={COPY.subjectScope(detail.tests.length, first, latest)}
            below={detail.below === null ? null : COPY.subjectBelow(detail.below.length)}
          />
          <div className="max-w-[64rem]">
            <h2 className={H2}>{COPY.testsHeading}</h2>
            <ul className="mt-4 flex flex-col divide-y divide-border rounded-md border border-border bg-surface px-5 sm:px-6">
              {detail.tests.map((t) => (
                <li key={t.id} className="grid grid-cols-[repeat(auto-fit,minmax(16rem,1fr))] items-center gap-x-8 gap-y-3 py-4">
                  <div>
                    <a
                      href={`${base}/tests/${t.id}`}
                      className="text-[18px] font-semibold text-text underline decoration-muted/40 underline-offset-4 hover:decoration-text"
                    >
                      {t.name}
                    </a>
                    <p className="mt-1 text-[15px] leading-[1.5] text-muted tabular-nums">
                      {COPY.heldOn(t.conductedOn ? (dayInWords(t.conductedOn) ?? t.conductedOn) : null, marksInWords(t.maxMarks))}
                    </p>
                    <p className="mt-1 text-[15px] leading-[1.5] text-text tabular-nums">
                      {COPY.testLine(
                        t.highest === null ? null : marksInWords(t.highest),
                        t.lowest === null ? null : marksInWords(t.lowest),
                        t.below,
                        t.absent,
                      )}
                    </p>
                  </div>
                  <div className="flex flex-col gap-2">
                    <span className="text-[18px] font-semibold text-text tabular-nums">{t.average === null ? COPY.noMarks : COPY.average(t.average)}</span>
                    {t.average === null ? null : <Bar percent={t.average} />}
                  </div>
                </li>
              ))}
            </ul>

            {detail.below === null || pass === null ? null : (
              <>
                <h2 className={H2}>{COPY.belowHeading}</h2>
                <p className={`mt-2 text-[15px] leading-[1.5] text-muted ${PROSE}`}>
                  {detail.below.length === 0 ? COPY.belowSubjectNone(subject, pass) : COPY.belowSubjectHint(subject, pass)}
                </p>
                {detail.below.length === 0 ? null : (
                  <ChildList
                    school={school}
                    from={`${base}/subjects/${subjectId}`}
                    rows={detail.below.map((c) => ({ studentId: c.studentId, name: c.name, roll: COPY.rollNo(c.rollNo), value: COPY.average(c.average ?? 0) }))}
                  />
                )}
              </>
            )}
          </div>
        </>
      )}
    </section>
  );
}
