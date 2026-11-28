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
 * Only the principal and the admin reach it (seesClasses). A Class that
 * isn't the school's, or a mistyped address, is "not found". Plain links
 * (#252).
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { todayInIndia } from "@/lib/attendance/register";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { staffForPage } from "@/lib/school/staff-actor";
import { isUuid } from "@/lib/school/sessions";
import { readData } from "@/lib/supabase/read-guard";
import { schoolWords } from "../../admin/school-words";
import { classesWords } from "../copy";
import Crumbs from "../Crumbs";
import { readsRegister, todaysRegistersRead } from "../attendance-rules-read";
import { readClass, seesClasses } from "../read";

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

export default async function ClassPage({ params }: { params: Promise<{ school: string; classId: string }> }) {
  const { school, classId } = await params;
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
  // A mistyped address is "not found", not a failed read.
  if (!isUuid(classId)) notFound();
  // Registers read school-wide by the admin and the principal, and by an in-charge only in her own Classes and one she covers today (#987).
  const today = todayInIndia();
  const [view, reads] = await Promise.all([readClass(actor, classId.toLowerCase(), today), todaysRegistersRead(actor, today)]);
  if (!view) notFound();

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
    </section>
  );
}
