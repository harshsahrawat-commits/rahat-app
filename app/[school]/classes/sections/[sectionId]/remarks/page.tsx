/**
 * The remarks a Section's families were shared, read-only, opened from the
 * "Remarks" card on its page in Classes. Only what the Class teacher shared
 * after a parent-teacher meeting shows here, never a remark still being
 * written (Harsh, 3 November 2026, option C: "I don't want to enable the
 * principal to monitor a teacher's work"). One meeting at a time, the latest
 * first, with chips for the other meetings of the session; under it each
 * child of the Section today by roll number, folded, opening to what their
 * teachers wrote, the remark about the child as a whole first, and a link
 * to the child's page. With nothing shared yet, it says when the next
 * parent-teacher meeting is, from the school calendar.
 *
 * Only the principal and the admin reach it (seesClasses); a Section that
 * isn't the school's, or a mistyped address, is "not found". The table rule
 * on remarks lets the admin, and whoever sees the child's details, read a
 * shared remark (migration 20261030130000); a read that fails reaches the
 * "couldn't load" screen (#75). Plain links (#252).
 */

import { childPageFrom } from "@/lib/school/child-back";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { todayInIndia } from "@/lib/attendance/register";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { staffForPage } from "@/lib/school/staff-actor";
import { isUuid } from "@/lib/school/sessions";
import { datesInWords } from "../../../../admin/calendar/build";
import { schoolWords } from "../../../../admin/school-words";
import { schoolCalendars } from "../../../../calendar-reads";
import { REMARKS_COPY } from "../../../../remarks/copy";
import { classesWords } from "../../../copy";
import Crumbs from "../../../Crumbs";
import { readSectionView, seesClasses } from "../../../read";
import { readSessionStart } from "../../../section-parts";
import { meetingToShow, nextMeeting, readSectionRemarks } from "../../../section-remarks";
import TermChips from "../../../TermChips";

export async function generateMetadata({ params }: { params: Promise<{ school: string; sectionId: string }> }): Promise<Metadata> {
  const { school, sectionId } = await params;
  const actor = await staffForPage(school);
  if (!actor) return {};
  const COPY = classesWords((await schoolWords(actor.schoolId)).terms);
  if (!seesClasses(actor.role) || !isUuid(sectionId)) return { title: COPY.tabTitle };
  const view = await readSectionView(actor, sectionId.toLowerCase(), todayInIndia());
  return { title: view ? COPY.remarksTab(view.label) : COPY.tabTitle };
}

const H1 = "font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight";
const BY = REMARKS_COPY.child;

export default async function SectionRemarksPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; sectionId: string }>;
  searchParams: Promise<{ on?: string | string[] }>;
}) {
  const [{ school, sectionId: asked }, query] = await Promise.all([params, searchParams]);
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const COPY = classesWords((await schoolWords(actor.schoolId)).terms);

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
  const [view, calendars] = await Promise.all([readSectionView(actor, sectionId, today), schoolCalendars(actor.schoolId)]);
  if (!view) notFound();
  // The session's first day; this month's when the session can't be read, so the page still opens.
  const since = (await readSessionStart(actor, view.sessionId)) ?? `${today.slice(0, 7)}-01`;
  const meetings = await readSectionRemarks(actor, view, since);
  const shown = meetingToShow(meetings, query.on);
  const coming = nextMeeting(calendars, view.classId, today);
  const next = coming ? datesInWords(coming) : null;
  const base = `/${school}/classes/sections/${sectionId}/remarks`;

  return (
    <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
      <Crumbs
        trail={[
          { label: COPY.heading, href: `/${school}/classes` },
          { label: view.className, href: `/${school}/classes/${view.classId}` },
          { label: view.label, href: `/${school}/classes/sections/${sectionId}` },
          { label: COPY.remarksCard },
        ]}
      />
      <h1 className={`mt-3 ${H1}`}>{COPY.remarksTitle(view.label)}</h1>
      <p className={`mt-2 text-[16px] leading-[1.55] text-muted ${PROSE}`}>{COPY.remarksIntro(view.label)}</p>

      {shown === null ? (
        <div className={`mt-6 ${PROSE}`}>
          <p className="text-[18px] leading-[1.55] text-text">{COPY.remarksNone(view.label)}</p>
          <p className="mt-2 text-[16px] leading-[1.55] text-muted">{COPY.remarksNoneHint(next)}</p>
        </div>
      ) : (
        <div className="max-w-[64rem]">
          {meetings.length > 1 ? (
            <div className="mt-6">
              <TermChips
                label={COPY.meetingChoose}
                items={meetings.map((m) => ({ key: m.day, text: COPY.meetingChip(m.day), href: `${base}?on=${m.day}`, current: m.day === shown.day }))}
              />
            </div>
          ) : null}
          <h2 className="mt-8 font-heading font-semibold text-text text-[22px] leading-[1.3]">{COPY.meetingHeading(shown.day)}</h2>
          <p className="mt-1 text-[15px] leading-[1.5] text-muted tabular-nums">
            {COPY.meetingFacts({ children: shown.children.length, remarks: shown.remarks }, next)}
          </p>
          <ul className="mt-4 flex flex-col divide-y divide-border rounded-md border border-border bg-surface px-5 sm:px-6">
            {shown.children.map((c) => (
              <li key={c.studentId}>
                <details className="group py-2">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 py-2 [&::-webkit-details-marker]:hidden">
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                      className="shrink-0 text-primary transition-transform duration-150 group-open:rotate-90"
                    >
                      <path d="m9 18 6-6-6-6" />
                    </svg>
                    <span className="text-[18px] font-semibold text-text">{c.name}</span>
                    <span className="text-[15px] text-muted tabular-nums">{COPY.childRemarks(c.rollNo, c.remarks.length)}</span>
                  </summary>
                  <ul className="mt-2 flex flex-col gap-5 pb-3 pl-[30px]">
                    {c.remarks.map((r, i) => (
                      <li key={i} className="max-w-[75ch]">
                        <p className="text-[15px] text-muted">
                          {r.subject ? BY.by(r.writer, r.subject) : `${BY.by(r.writer, null)} · ${BY.whole}`}
                          {` · ${BY.writtenOn(r.writtenAt)}`}
                        </p>
                        <p className="mt-1 whitespace-pre-line text-[18px] leading-[1.55] text-text">{r.body}</p>
                      </li>
                    ))}
                  </ul>
                  <p className="pb-3 pl-[30px] text-[15px]">
                    <a href={childPageFrom(school, c.studentId, `/${school}/classes/sections/${sectionId}/remarks`)} className="text-primary underline-offset-4 hover:underline">
                      {COPY.openChild(c.name)}
                    </a>
                  </p>
                </details>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
