/**
 * What is coming up for a Section, read-only, opened from the "Coming up"
 * card on its page in Classes (Harsh, 3 November 2026: "click on it and view
 * the entire thing inside"): every day in the school calendar for its Class
 * or the whole school in the next 30 days (holidays and breaks, working
 * days, exam weeks with their marks date, PTMs and events), listed as the
 * School calendar lists them (DayLine), with a link to the whole calendar.
 *
 * Only the principal and the admin reach it (seesClasses); a Section that
 * isn't the school's, or a mistyped address, is "not found". Row security
 * lets the school's staff read the calendar (migration 20261030140000); a
 * read that fails reaches the "couldn't load" screen (#75). Plain links
 * (#252).
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { todayInIndia } from "@/lib/attendance/register";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { staffForPage } from "@/lib/school/staff-actor";
import { isUuid } from "@/lib/school/sessions";
import { readData } from "@/lib/supabase/read-guard";
import { dayView } from "../../../../admin/calendar/build";
import { calendarCopy } from "../../../../admin/calendar/copy";
import { schoolWords } from "../../../../admin/school-words";
import DayLine from "../../../../calendar/DayLine";
import { schoolCalendars } from "../../../../calendar-reads";
import { classesWords } from "../../../copy";
import Crumbs from "../../../Crumbs";
import { readSectionView, seesClasses } from "../../../read";
import { comingUpFor } from "../../../section-parts";

export async function generateMetadata({ params }: { params: Promise<{ school: string; sectionId: string }> }): Promise<Metadata> {
  const { school, sectionId } = await params;
  const actor = await staffForPage(school);
  if (!actor) return {};
  const COPY = classesWords((await schoolWords(actor.schoolId)).terms);
  if (!seesClasses(actor.role) || !isUuid(sectionId)) return { title: COPY.tabTitle };
  const view = await readSectionView(actor, sectionId.toLowerCase(), todayInIndia());
  return { title: view ? COPY.comingUpTab(view.label) : COPY.tabTitle };
}

const H1 = "font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight";

export default async function SectionComingUpPage({ params }: { params: Promise<{ school: string; sectionId: string }> }) {
  const { school, sectionId: asked } = await params;
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const { terms } = await schoolWords(actor.schoolId);
  const COPY = classesWords(terms);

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
  const [view, calendars, classesRead] = await Promise.all([
    readSectionView(actor, sectionId, today),
    schoolCalendars(actor.schoolId),
    actor.supabase.from("class_levels").select("id, name, sort_order").eq("school_id", actor.schoolId).order("sort_order"),
  ]);
  if (!view) notFound();
  const classes = (readData(classesRead) ?? []).map((c) => ({ id: c.id, name: c.name }));
  const copy = calendarCopy(terms);
  const soon = comingUpFor(calendars, view.classId, today).map((d) => dayView(d, classes, copy));

  return (
    <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
      <Crumbs
        trail={[
          { label: COPY.heading, href: `/${school}/classes` },
          { label: view.className, href: `/${school}/classes/${view.classId}` },
          { label: view.label, href: `/${school}/classes/sections/${sectionId}` },
          { label: COPY.comingUpCard },
        ]}
      />
      <h1 className={`mt-3 ${H1}`}>{COPY.comingUpTitle(view.label)}</h1>
      <p className={`mt-2 text-[16px] text-muted ${PROSE}`}>{COPY.comingUpHint(view.className)}</p>
      {soon.length > 0 ? (
        <ul className="mt-6 flex max-w-[56rem] flex-col divide-y divide-border rounded-md border border-border bg-surface px-5 sm:px-6">
          {soon.map((d) => (
            <DayLine key={d.id} day={d} copy={copy} />
          ))}
        </ul>
      ) : (
        <p className="mt-6 text-[18px] leading-[1.55] text-text">{COPY.comingUpNone}</p>
      )}
      <p className="mt-4 text-[16px]">
        <a href={`/${school}/calendar?tab=school`} className="text-primary underline underline-offset-4">
          {COPY.wholeCalendar}
        </a>
      </p>
    </section>
  );
}
