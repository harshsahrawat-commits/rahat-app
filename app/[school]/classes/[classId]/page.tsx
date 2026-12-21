/**
 * One Class in Classes (Harsh, 3 November 2026; option B): its Sections this
 * session, each with a live line: its Class teacher, the children placed in
 * it today and how today's register stands ("28 present, 2 absent",
 * "Attendance: 20 of 32 marked", or no school today by the school calendar).
 * One opens the Section's own page (../sections/[sectionId]), where its
 * report cards are. For an in-charge of some Classes, a Section outside
 * them says whose register it is in place of its line, since she doesn't
 * read that register (#987).
 *
 * Below them, how the Sections compare (Harsh, 27 November 2026, proposal
 * 3): over a term begun or the whole session, chosen with chips, a table
 * with a column per Section and a row for attendance, all subjects and each
 * subject; then every test, subject by subject, side by side; then the
 * children below the school's pass mark across the Class, for the remedial
 * teaching the principal arranges. Published marks only; every number is the
 * Section's own (lib/marks/class-analytics.ts) and opens its page.
 *
 * Only the principal and the admin reach it (seesClasses). A Class that
 * isn't the school's, or a mistyped address, is "not found". Plain links
 * (#252).
 */

import { childPageFrom } from "@/lib/school/child-back";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { todayInIndia } from "@/lib/attendance/register";
import type { SubjectCell, TestCell } from "@/lib/marks/class-analytics";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { staffForPage } from "@/lib/school/staff-actor";
import { isUuid } from "@/lib/school/sessions";
import { readData } from "@/lib/supabase/read-guard";
import { schoolWords } from "../../admin/school-words";
import { classesWords } from "../copy";
import Crumbs from "../Crumbs";
import { readsRegister, todaysRegistersRead } from "../attendance-rules-read";
import { readClassAnalysis } from "../class-analysis-read";
import { readClass, seesClasses } from "../read";
import { askedTerm } from "../section-parts";
import TermChips from "../TermChips";

export async function generateMetadata({ params }: { params: Promise<{ school: string; classId: string }> }): Promise<Metadata> {
  const { school, classId } = await params;
  const actor = await staffForPage(school);
  if (!actor) return {};
  const COPY = classesWords((await schoolWords(actor.schoolId)).terms);
  if (!seesClasses(actor.role) || !isUuid(classId)) return { title: COPY.tabTitle };
  const found = readData(await actor.supabase.from("class_levels").select("name").eq("school_id", actor.schoolId).eq("id", classId).maybeSingle());
  return { title: found ? `${found.name} — Rahat` : COPY.tabTitle };
}

const H1 = "font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight";
const H2 = "font-heading font-semibold text-text text-[22px] leading-[1.3]";
const CELL = "px-4 py-3 align-top";
const NUMBER = "text-[18px] font-semibold text-text tabular-nums";
const LINK_NUMBER = `${NUMBER} text-primary underline decoration-primary/30 underline-offset-4 hover:decoration-primary`;
const SMALL = "mt-0.5 block text-[14px] text-muted tabular-nums";

/** One table cell: the number, linked to the Section's page when there is one, and its small line. */
function Figure({ text, href, line }: { text: string; href: string | null; line: string }) {
  return (
    <>
      {href ? (
        <a href={href} className={LINK_NUMBER}>
          {text}
        </a>
      ) : (
        <span className={NUMBER}>{text}</span>
      )}
      {line ? <span className={SMALL}>{line}</span> : null}
    </>
  );
}

export default async function ClassPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; classId: string }>;
  searchParams: Promise<{ term?: string | string[] }>;
}) {
  const [{ school, classId }, query] = await Promise.all([params, searchParams]);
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
  // A mistyped address is "not found", not a failed read.
  if (!isUuid(classId)) notFound();
  // Registers read school-wide by the admin and the principal, and by an in-charge only in her own Classes and one she covers today (#987).
  const today = todayInIndia();
  const [view, reads] = await Promise.all([readClass(actor, classId.toLowerCase(), today), todaysRegistersRead(actor, today)]);
  if (!view) notFound();
  const pass = settings.passMarkPercent;
  const analysis = await readClassAnalysis(actor, view, today, askedTerm(query.term), pass);
  const base = `/${school}/classes/${view.id}`;
  const termQuery = analysis?.term ? `?term=${analysis.term.id}` : "?term=session";
  const sectionPage = (id: string) => `/${school}/classes/sections/${id}`;
  const subjectFigure = (cell: SubjectCell | null, href: (id: string) => string, id: string) =>
    cell === null ? (
      <span className="text-[16px] text-muted">{COPY.noTest}</span>
    ) : (
      <Figure text={COPY.cellAverage(cell.average)} href={href(id)} line={COPY.cellLine(cell.tests, cell.below)} />
    );
  const testFigure = (cell: TestCell | null, id: string) =>
    cell === null ? (
      <span className="text-[16px] text-muted">{COPY.noTest}</span>
    ) : (
      <Figure text={COPY.cellAverage(cell.average)} href={`${sectionPage(id)}/analytics/tests/${cell.testId}`} line={COPY.testCellLine(cell.marked, cell.absent, cell.below)} />
    );

  return (
    <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
      <Crumbs trail={[{ label: COPY.heading, href: `/${school}/classes` }, { label: view.name }]} />
      <h1 className={`mt-3 ${H1}`}>{view.name}</h1>
      {view.sections.length === 0 ? (
        <p className={`mt-4 text-text text-[18px] leading-[1.55] ${PROSE}`}>{COPY.noSections(view.name)}</p>
      ) : (
        <>
          <p className={`mt-3 text-muted text-[16px] leading-[1.55] ${PROSE}`}>{COPY.classIntro(view.name)}</p>
          <ul className="mt-8 grid gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {view.sections.map((s) => (
              <li key={s.id}>
                <a
                  href={`/${school}/classes/sections/${s.id}`}
                  className="flex h-full flex-col gap-1 rounded-md border border-border bg-bg px-5 py-4 transition-colors duration-150 hover:border-muted focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
                >
                  <span className="font-heading text-[24px] font-semibold leading-[1.2] text-text">{s.label}</span>
                  <span className="text-[16px] text-muted">{s.classTeachers.length > 0 ? COPY.classTeacher(s.classTeachers) : COPY.noClassTeacher}</span>
                  {s.counts.total > 0 ? <span className="mt-3 text-[18px] text-text tabular-nums">{COPY.children(s.counts.total)}</span> : null}
                  <span className={`${s.counts.total > 0 ? "" : "mt-3 "}text-[16px] text-text tabular-nums`}>{readsRegister(reads, s.id) ? COPY.today(s.counts, view.openToday) : COPY.notYourRegisterLine}</span>
                </a>
              </li>
            ))}
          </ul>
        </>
      )}

      {analysis && analysis.comparison.sections.length > 0 ? (
        <section aria-labelledby="compare" className="mt-14">
          <h2 id="compare" className={H2}>
            {COPY.compareHeading(view.name)}
          </h2>
          <p className={`mt-2 text-[16px] leading-[1.55] text-muted ${PROSE}`}>
            {COPY.compareIntro} {pass === null ? COPY.noPassMark : COPY.passMarkIs(pass)}
          </p>
          {analysis.begun.length > 0 ? (
            <div className="mt-6">
              <TermChips
                label={COPY.termChoose}
                items={[
                  ...analysis.begun.map((t) => ({ key: t.id, text: t.name, href: `${base}?term=${t.id}#compare`, current: analysis.term?.id === t.id })),
                  { key: "session", text: COPY.wholeSession, href: `${base}?term=session#compare`, current: analysis.term === null },
                ]}
              />
            </div>
          ) : null}

          <div className="mt-6 overflow-x-auto rounded-md border border-border bg-surface">
            <table className="w-full border-collapse text-left text-[17px]">
              <caption className="sr-only">{COPY.compareTable(view.name)}</caption>
              <thead>
                <tr className="border-b border-border text-[15px] text-muted">
                  <td className={`${CELL} w-[26%]`} />
                  {analysis.comparison.sections.map((s) => (
                    <th key={s.id} scope="col" className={`${CELL} font-medium`}>
                      <a href={sectionPage(s.id)} className="text-[18px] font-semibold text-text underline decoration-muted/40 underline-offset-4 hover:decoration-text">
                        {s.label}
                      </a>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                <tr>
                  <th scope="row" className={`${CELL} font-medium text-text`}>
                    {COPY.attendanceRow(analysis.term?.name ?? null)}
                  </th>
                  {analysis.comparison.sections.map((s, i) => {
                    const a = analysis.comparison.attendance[i]!;
                    return (
                      <td key={s.id} className={CELL}>
                        {a === null ? (
                          <>
                            <span className="text-[16px] text-muted">{COPY.attendanceNotYours}</span>
                            <span className={SMALL}>{COPY.attendanceNotYoursLine(s.label)}</span>
                          </>
                        ) : (
                        <Figure
                          text={COPY.attendanceCell(a.percent)}
                          // A Section's attendance page counts a term, never the whole session.
                          href={analysis.term ? `${sectionPage(s.id)}/term-attendance?term=${analysis.term.id}` : null}
                          line={COPY.attendanceDays(a.days)}
                        />
                        )}
                      </td>
                    );
                  })}
                </tr>
                {analysis.comparison.tests > 0 ? (
                  <tr>
                    <th scope="row" className={`${CELL} font-medium text-text`}>
                      {COPY.allSubjectsRow}
                    </th>
                    {analysis.comparison.sections.map((s, i) => (
                      <td key={s.id} className={CELL}>
                        {subjectFigure(analysis.comparison.overall[i]!, (id) => `${sectionPage(id)}/analytics${termQuery}`, s.id)}
                      </td>
                    ))}
                  </tr>
                ) : null}
                {analysis.comparison.subjects.map((sub) => (
                  <tr key={sub.subjectId}>
                    <th scope="row" className={`${CELL} font-medium text-text`}>
                      {sub.subject}
                    </th>
                    {analysis.comparison.sections.map((s, i) => (
                      <td key={s.id} className={CELL}>
                        {subjectFigure(sub.cells[i]!, (id) => `${sectionPage(id)}/analytics/subjects/${sub.subjectId}${termQuery}`, s.id)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {analysis.comparison.tests === 0 ? (
            <p className={`mt-4 text-[16px] leading-[1.55] text-muted ${PROSE}`}>{COPY.compareNoTests(analysis.term?.name ?? null)}</p>
          ) : (
            <>
              <h2 className={`mt-12 ${H2}`}>{COPY.everyTestHeading}</h2>
              <p className={`mt-2 text-[16px] leading-[1.55] text-muted ${PROSE}`}>{COPY.everyTestHint}</p>
              {analysis.comparison.subjects.map((sub) => (
                <div key={sub.subjectId} className="mt-8">
                  <h3 className="text-[18px] font-semibold text-text">{sub.subject}</h3>
                  <div className="mt-3 overflow-x-auto rounded-md border border-border bg-surface">
                    <table className="w-full border-collapse text-left text-[17px]">
                      <caption className="sr-only">{sub.subject}</caption>
                      <thead>
                        <tr className="border-b border-border text-[15px] text-muted">
                          <td className={`${CELL} w-[26%]`} />
                          {analysis.comparison.sections.map((s) => (
                            <th key={s.id} scope="col" className={`${CELL} font-medium`}>
                              {s.label}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {sub.tests.map((t) => (
                          <tr key={t.key}>
                            <th scope="row" className={`${CELL} font-medium text-text`}>
                              {t.name}
                              <span className={SMALL}>{COPY.testRowDay(t.conductedOn)}</span>
                            </th>
                            {analysis.comparison.sections.map((s, i) => (
                              <td key={s.id} className={CELL}>
                                {testFigure(t.cells[i]!, s.id)}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </>
          )}

          {analysis.comparison.below !== null && pass !== null && analysis.comparison.tests > 0 ? (
            <>
              <h2 className={`mt-12 ${H2}`}>{COPY.classBelowHeading}</h2>
              {analysis.comparison.below.length === 0 ? (
                <p className={`mt-2 text-[16px] leading-[1.55] text-text ${PROSE}`}>{COPY.classBelowNone(pass)}</p>
              ) : (
                <>
                  <p className={`mt-2 text-[16px] leading-[1.55] text-muted ${PROSE}`}>{COPY.classBelowHint(pass)}</p>
                  <ul className="mt-4 flex flex-col divide-y divide-border rounded-md border border-border bg-surface px-5 sm:px-6">
                    {analysis.comparison.below.map((c) => (
                      <li key={`${c.sectionId}|${c.studentId}`} className="flex min-h-[52px] flex-wrap items-center justify-between gap-x-6 gap-y-1 py-2">
                        <span className="flex items-baseline gap-4">
                          <span className="w-[4.5rem] shrink-0 text-[15px] text-muted tabular-nums">{c.sectionLabel}</span>
                          <span className="w-[5.5rem] shrink-0 text-[15px] text-muted tabular-nums">{COPY.rollNo(c.rollNo)}</span>
                          <a
                            href={childPageFrom(school, c.studentId, `/${school}/classes/${classId}`, view.name)}
                            className="text-[18px] font-medium text-text underline decoration-muted/40 underline-offset-4 hover:decoration-text"
                          >
                            {c.name}
                          </a>
                        </span>
                        <span className="text-[15px] font-medium text-text tabular-nums">{COPY.classBelowSubjects(c.subjects)}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </>
          ) : null}
        </section>
      ) : null}
    </section>
  );
}
