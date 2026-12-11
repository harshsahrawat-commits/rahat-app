/**
 * A Section's attendance today, read-only, opened from the "Today's
 * attendance" card on its page in Classes, and by a link for the office. Here
 * the principal, the admin and the office read what the register holds (Harsh, 3 November 2026: "click on it and
 * view the entire thing inside"): who is absent, on leave, not yet marked
 * and present, and who took it, each name opening the child's page. Absent
 * comes first, as the children a principal asks about. The admin takes any
 * Section's register (#1051), so whoever may mark it gets a way into it.
 *
 * Only the principal, the admin and the office reach it
 * (readsSectionAttendance; the office by a link, with no Classes in its menu
 * and no trail back, audit F-035); a Section that isn't the school's, or a
 * mistyped address, is "not found". Every read goes
 * through the person's own sign-in, and one that fails reaches the "couldn't
 * load" screen (#75). Plain links (#252).
 */

import { childPageFrom } from "@/lib/school/child-back";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { todayInIndia } from "@/lib/attendance/register";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { staffForPage } from "@/lib/school/staff-actor";
import { registersITakeToday } from "@/lib/attendance/takers";
import { isUuid } from "@/lib/school/sessions";
import { schoolWords } from "../../../../admin/school-words";
import { classesWords } from "../../../copy";
import Crumbs from "../../../Crumbs";
import RegisterDownload from "../../../RegisterDownload";
import { readsRegister, todaysRegistersRead } from "../../../attendance-rules-read";
import { readSectionView, readsSectionAttendance, seesClasses, type SectionChild } from "../../../read";

export async function generateMetadata({ params }: { params: Promise<{ school: string; sectionId: string }> }): Promise<Metadata> {
  const { school, sectionId } = await params;
  const actor = await staffForPage(school);
  if (!actor) return {};
  const COPY = classesWords((await schoolWords(actor.schoolId)).terms);
  if (!readsSectionAttendance(actor.role) || !isUuid(sectionId)) return { title: COPY.tabTitle };
  const view = await readSectionView(actor, sectionId.toLowerCase(), todayInIndia());
  return { title: view ? COPY.attendanceTab(view.label) : COPY.tabTitle };
}

const H1 = "font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight";

export default async function SectionAttendancePage({ params }: { params: Promise<{ school: string; sectionId: string }> }) {
  const { school, sectionId: asked } = await params;
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const COPY = classesWords((await schoolWords(actor.schoolId)).terms);

  if (!readsSectionAttendance(actor.role)) {
    return (
      <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
        <h1 className={H1}>{COPY.heading}</h1>
        <div className={`mt-4 ${PROSE}`}>
          <p className="text-text text-[18px] leading-[1.55]">{COPY.attendanceNotForYou}</p>
          <p className="mt-2 text-muted text-[18px] leading-[1.55]">{COPY.notForYouHint}</p>
        </div>
      </section>
    );
  }
  if (!isUuid(asked)) notFound();
  const sectionId = asked.toLowerCase();
  const today = todayInIndia();
  const [view, reads] = await Promise.all([readSectionView(actor, sectionId, today), todaysRegistersRead(actor, today)]);
  if (!view) notFound();
  // An in-charge of some Classes reaches every Section, but reads only her own Classes' registers, and one she covers today (#987).
  const ownRegister = readsRegister(reads, sectionId);
  // The register opens for whoever takes it today (its own page asks the same, lib/attendance/takers.ts).
  const takes = (await registersITakeToday(actor.supabase, today)).has(sectionId);

  const marked = (s: SectionChild["status"]) => view.children.filter((c) => c.status === s);
  const groups: { heading: string; children: SectionChild[] }[] = [
    { heading: COPY.groups.absent, children: marked("absent") },
    { heading: COPY.groups.onLeave, children: view.children.filter((c) => c.status === "approved_leave" || c.status === "medical_leave") },
    // On a day the calendar closes, an unmarked child is not missing.
    { heading: COPY.groups.notMarked, children: view.openToday ? marked(null) : [] },
    { heading: COPY.groups.present, children: marked("present") },
  ].filter((g) => g.children.length > 0);

  const standing =
    view.takenBy.length > 0 ? COPY.takenBy(view.takenBy) : view.openToday ? COPY.notTaken : COPY.closedToday;

  return (
    <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
      {/* The office has no Classes to go back to: every page of the trail is the principal's and the admin's. */}
      {seesClasses(actor.role) ? (
        <Crumbs
          trail={[
            { label: COPY.heading, href: `/${school}/classes` },
            { label: view.className, href: `/${school}/classes/${view.classId}` },
            { label: view.label, href: `/${school}/classes/sections/${sectionId}` },
            { label: COPY.attendanceCard },
          ]}
        />
      ) : null}
      <h1 className={`mt-3 ${H1}`}>{COPY.attendanceTitle(view.label)}</h1>
      {!ownRegister ? (
        <p className={`mt-4 text-text text-[18px] leading-[1.55] ${PROSE}`}>{COPY.notYourRegister(view.label)}</p>
      ) : view.children.length === 0 ? (
        <p className={`mt-4 text-text text-[18px] leading-[1.55] ${PROSE}`}>{COPY.noChildren}</p>
      ) : (
        <>
          {/* On a closed day with nothing marked, the calendar's line says it once. */}
          {view.openToday || view.takenBy.length > 0 ? <p className="mt-2 text-[18px] text-text tabular-nums">{COPY.today(view.counts, view.openToday)}</p> : null}
          <p className={`mt-1 text-[16px] text-muted ${PROSE}`}>{standing}</p>
          {takes ? (
            <p className="mt-3 text-[16px]">
              <a href={`/${school}/sections/${sectionId}/attendance`} className="inline-flex min-h-[44px] items-center font-medium text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary">
                {COPY.openRegister}
              </a>
            </p>
          ) : null}
          {groups.map((g) => (
            <div key={g.heading} className="mt-8 max-w-[88rem]">
              <h2 className="text-[18px] font-semibold text-text">
                {g.heading} <span className="font-normal text-muted tabular-nums">· {g.children.length}</span>
              </h2>
              <ul className="mt-3 grid gap-x-6 gap-y-2 grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] text-[17px]">
                {g.children.map((c) => (
                  <li key={c.studentId} className="flex items-baseline gap-3">
                    <span className="w-8 shrink-0 text-right tabular-nums text-muted">{c.rollNo ?? COPY.dash}</span>
                    <a href={childPageFrom(school, c.studentId, `/${school}/classes/sections/${sectionId}/attendance`)} className="text-primary underline-offset-4 hover:underline">
                      {c.name}
                    </a>
                    {c.status === "medical_leave" ? <span className="text-[15px] text-muted">{COPY.medicalLeave}</span> : null}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </>
      )}
      <RegisterDownload actor={actor} sectionId={sectionId} />
    </section>
  );
}
