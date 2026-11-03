/**
 * How a Section is doing, across all its subjects (Harsh, 3 November 2026:
 * "the class's performance across all subjects, across one subject, or
 * across one particular exam or assignment"; the approved mock-up), opened
 * from the "How 4-A is doing" card on its page in Classes. The term the
 * card counts, or another term begun, or the whole session, chosen with
 * chips; the Section's average over every published mark of that stretch,
 * its lowest subject, how many children are below the school's pass mark in
 * at least one subject; then a card for each subject, opening that subject.
 *
 * Every number comes from lib/marks/section-analytics.ts, counted over the
 * children in the Section today. The pass line is the school's own pass mark
 * from School set-up; with none set, nothing is counted as below it.
 *
 * Only the principal and the admin reach it (seesClasses); a Section that
 * isn't the school's, or a mistyped address, is "not found". Every read goes
 * through the person's own sign-in, and one that fails reaches the "couldn't
 * load" screen (#75). Plain links (#252).
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { todayInIndia } from "@/lib/attendance/register";
import { sectionSummary } from "@/lib/marks/section-analytics";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { staffForPage } from "@/lib/school/staff-actor";
import { isUuid } from "@/lib/school/sessions";
import { schoolWords } from "../../../../admin/school-words";
import { readSectionResults } from "../../../../marks/results";
import { classesWords } from "../../../copy";
import Crumbs from "../../../Crumbs";
import { Bar, Glance } from "../../../DoingParts";
import { readSectionView, seesClasses } from "../../../read";
import { analysisScope, askedTerm, readSessionTerms } from "../../../section-parts";
import TermChips from "../../../TermChips";

export async function generateMetadata({ params }: { params: Promise<{ school: string; sectionId: string }> }): Promise<Metadata> {
  const { school, sectionId } = await params;
  const actor = await staffForPage(school);
  if (!actor) return {};
  const COPY = classesWords((await schoolWords(actor.schoolId)).terms);
  if (!seesClasses(actor.role) || !isUuid(sectionId)) return { title: COPY.tabTitle };
  const view = await readSectionView(actor, sectionId.toLowerCase(), todayInIndia());
  return { title: view ? COPY.doingTab(view.label) : COPY.tabTitle };
}

const H1 = "font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight";

export default async function SectionDoingPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; sectionId: string }>;
  searchParams: Promise<{ term?: string | string[] }>;
}) {
  const [{ school, sectionId: asked }, query] = await Promise.all([params, searchParams]);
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
  if (!isUuid(asked)) notFound();
  const sectionId = asked.toLowerCase();
  const today = todayInIndia();
  const [view, results] = await Promise.all([readSectionView(actor, sectionId, today), readSectionResults(actor, sectionId, { averages: false })]);
  if (!view || !results) notFound();
  const { term, begun } = analysisScope(await readSessionTerms(actor, view.sessionId), today, askedTerm(query.term));
  const pass = settings.passMarkPercent;
  const doing = sectionSummary(results, term, pass);
  const base = `/${school}/classes/sections/${sectionId}/analytics`;
  const termQuery = term ? `?term=${term.id}` : "?term=session";
  const chips = [
    ...begun.map((t) => ({ key: t.id, text: t.name, href: `${base}?term=${t.id}`, current: term?.id === t.id })),
    { key: "session", text: COPY.wholeSession, href: `${base}?term=session`, current: term === null },
  ];

  return (
    <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
      <Crumbs
        trail={[
          { label: COPY.heading, href: `/${school}/classes` },
          { label: view.className, href: `/${school}/classes/${view.classId}` },
          { label: view.label, href: `/${school}/classes/sections/${sectionId}` },
          { label: COPY.doingCard(view.label) },
        ]}
      />
      <h1 className={`mt-3 ${H1}`}>{COPY.doingCard(view.label)}</h1>
      <p className={`mt-2 text-[16px] leading-[1.55] text-muted ${PROSE}`}>
        {COPY.doingIntro} {pass === null ? COPY.noPassMark : COPY.passMarkIs(pass)}
      </p>
      {begun.length > 0 ? (
        <div className="mt-6">
          <TermChips label={COPY.termChoose} items={chips} />
        </div>
      ) : null}

      {doing.tests === 0 ? (
        <div className={`mt-8 ${PROSE}`}>
          <p className="text-[18px] leading-[1.55] text-text">{COPY.doingNone(term?.name ?? null)}</p>
          <p className="mt-2 text-[16px] leading-[1.55] text-muted">{COPY.doingNoneHint}</p>
        </div>
      ) : (
        <>
          <Glance
            label={COPY.doingCard(view.label)}
            lead={doing.average === null ? COPY.noMarks : COPY.average(doing.average)}
            scope={COPY.doingScope(term?.name ?? null, doing.tests, doing.subjects.length, doing.lowest)}
            below={doing.below === null ? null : COPY.doingBelow(doing.below)}
          />
          <h2 className="mt-10 font-heading font-semibold text-text text-[22px] leading-[1.3]">{COPY.subjectsHeading}</h2>
          <ul className="mt-4 grid max-w-[88rem] gap-5 grid-cols-[repeat(auto-fill,minmax(16rem,1fr))]">
            {doing.subjects.map((s) => (
              <li key={s.subjectId}>
                <a
                  href={`${base}/subjects/${s.subjectId}${termQuery}`}
                  className="group flex h-full min-h-[150px] flex-col gap-1.5 rounded-lg border border-border bg-surface px-5 pt-5 pb-[18px] transition-colors duration-150 hover:border-muted focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
                >
                  <span className="flex items-center justify-between gap-3">
                    <span className="text-[18px] font-semibold text-text">{s.subject}</span>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 text-primary transition-transform duration-150 motion-safe:group-hover:translate-x-0.5">
                      <path d="m9 18 6-6-6-6" />
                    </svg>
                  </span>
                  <span className="mt-4 text-[24px] font-semibold leading-[1.2] text-text tabular-nums">{s.average === null ? COPY.noMarks : COPY.average(s.average)}</span>
                  {s.average === null ? null : <Bar percent={s.average} />}
                  <span className="mt-1 text-[15px] text-muted tabular-nums">{COPY.subjectLine(s.tests, s.below)}</span>
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
