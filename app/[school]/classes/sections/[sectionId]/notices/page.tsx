/**
 * The notices a Section's families were sent, read-only, opened from the
 * "Notices to families" card on its page in Classes (Harsh, 3 November 2026:
 * the principal and the admin read every notice sent to a Section's
 * families, "Yes, read-only, every notice"). Every notice of this session
 * that reached the families of the children in the Section today, whoever
 * sent it and to whom (a teacher's to the Section, an in-charge's to its
 * Class, the principal's to the whole school, one child's parents), month by
 * month, newest first. Each shows who sent it to whom and when, whether it is
 * urgent, how many of the Section's families it reached and, with a
 * deadline, how many have done it; each opens the notice's own page, which
 * leads back here. Withdrawn notices are left out. Rahat never shows who has
 * read a notice.
 *
 * Only the principal and the admin reach it (seesClasses); a Section that
 * isn't the school's, or a mistyped address, is "not found". The notices'
 * own rules let the principal and the admin read every notice of the school
 * (migration 20261103230000); a read that fails reaches the "couldn't load"
 * screen (#75). Plain links (#252).
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { todayInIndia } from "@/lib/attendance/register";
import { sentInWords } from "@/lib/notices/compose";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { dayInWords } from "@/lib/school/dates";
import { staffForPage } from "@/lib/school/staff-actor";
import { isUuid } from "@/lib/school/sessions";
import { schoolWords } from "../../../../admin/school-words";
import { classesWords } from "../../../copy";
import Crumbs from "../../../Crumbs";
import { readSectionView, seesClasses } from "../../../read";
import { byMonth, readSectionNotices, readSessionStart } from "../../../section-parts";

export async function generateMetadata({ params }: { params: Promise<{ school: string; sectionId: string }> }): Promise<Metadata> {
  const { school, sectionId } = await params;
  const actor = await staffForPage(school);
  if (!actor) return {};
  const COPY = classesWords((await schoolWords(actor.schoolId)).terms);
  if (!seesClasses(actor.role) || !isUuid(sectionId)) return { title: COPY.tabTitle };
  const view = await readSectionView(actor, sectionId.toLowerCase(), todayInIndia());
  return { title: view ? COPY.noticesTab(view.label) : COPY.tabTitle };
}

const H1 = "font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight";

export default async function SectionNoticesPage({ params }: { params: Promise<{ school: string; sectionId: string }> }) {
  const { school, sectionId: asked } = await params;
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
  const view = await readSectionView(actor, sectionId, today);
  if (!view) notFound();
  // The session's first day; this month's when the session can't be read, so the page still opens.
  const since = (await readSessionStart(actor, view.sessionId)) ?? `${today.slice(0, 7)}-01`;
  const months = byMonth(await readSectionNotices(actor, view, since));

  return (
    <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
      <Crumbs
        trail={[
          { label: COPY.heading, href: `/${school}/classes` },
          { label: view.className, href: `/${school}/classes/${view.classId}` },
          { label: view.label, href: `/${school}/classes/sections/${sectionId}` },
          { label: COPY.noticesCard },
        ]}
      />
      <h1 className={`mt-3 ${H1}`}>{COPY.noticesTitle(view.label)}</h1>
      <p className={`mt-2 text-[16px] text-muted ${PROSE}`}>{COPY.noticesIntro(view.label)}</p>

      {months.length === 0 ? (
        <div className={`mt-6 ${PROSE}`}>
          <p className="text-[18px] leading-[1.55] text-text">{COPY.noticesNone(view.label)}</p>
          <p className="mt-2 text-[16px] leading-[1.55] text-muted">{COPY.noticesNoneHint}</p>
        </div>
      ) : (
        <div className="mt-8 flex max-w-[64rem] flex-col gap-8">
          {months.map(({ month, notices }) => (
            <section key={month} aria-label={month}>
              <h2 className="font-heading font-semibold text-text text-[22px] leading-[1.25]">{month}</h2>
              <ul className="mt-3 flex flex-col divide-y divide-border rounded-md border border-border bg-surface px-5 sm:px-6">
                {notices.map((n) => (
                  <li key={n.id} className="py-4">
                    <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <a
                        href={`/${school}/notices/${n.id}?section=${sectionId}`}
                        className="text-[18px] font-semibold text-text underline decoration-muted/40 underline-offset-4 hover:decoration-text"
                      >
                        {n.title}
                      </a>
                      {n.urgent ? (
                        <span className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-error">
                          <span aria-hidden="true" className="size-2 rounded-full bg-error" />
                          {COPY.urgent}
                        </span>
                      ) : null}
                    </p>
                    <p className="mt-1 text-[15px] leading-[1.5] text-muted">{COPY.noticeFrom(n.senderName, n.audienceLabel, sentInWords(n.sentAt))}</p>
                    <p className="mt-1 text-[15px] leading-[1.5] text-text tabular-nums">
                      {COPY.noticeReach(n.families, view.label)}
                      {n.dueOn ? ` · ${COPY.noticeDone(n.done, n.families, dayInWords(n.dueOn) ?? n.dueOn)}` : ""}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </section>
  );
}
