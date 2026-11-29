/**
 * A Section's children, opened from the Children card on its page in
 * Classes (Harsh, 3 November 2026: "click on it and view the entire thing
 * inside"): every child placed in the Section today, by roll number, with
 * today's mark in the register, each name opening the child's page. For
 * an in-charge of some Classes, a Section whose register she doesn't read
 * today has no Today column and one line saying so (#987).
 *
 * Only the principal and the admin reach it (seesClasses); a Section that
 * isn't the school's, or a mistyped address, is "not found". Plain links
 * (#252).
 */

import { childPageFrom } from "@/lib/school/child-back";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { todayInIndia } from "@/lib/attendance/register";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { staffForPage } from "@/lib/school/staff-actor";
import { isUuid } from "@/lib/school/sessions";
import { schoolWords } from "../../../../admin/school-words";
import { classesWords } from "../../../copy";
import Crumbs from "../../../Crumbs";
import { readsRegister, todaysRegistersRead } from "../../../attendance-rules-read";
import { readSectionView, seesClasses } from "../../../read";

export async function generateMetadata({ params }: { params: Promise<{ school: string; sectionId: string }> }): Promise<Metadata> {
  const { school, sectionId } = await params;
  const actor = await staffForPage(school);
  if (!actor) return {};
  const COPY = classesWords((await schoolWords(actor.schoolId)).terms);
  if (!seesClasses(actor.role) || !isUuid(sectionId)) return { title: COPY.tabTitle };
  const view = await readSectionView(actor, sectionId.toLowerCase(), todayInIndia());
  return { title: view ? COPY.childrenTab(view.label) : COPY.tabTitle };
}

const H1 = "font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight";

export default async function SectionChildrenPage({ params }: { params: Promise<{ school: string; sectionId: string }> }) {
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
  const [view, reads] = await Promise.all([readSectionView(actor, sectionId, today), todaysRegistersRead(actor, today)]);
  if (!view) notFound();
  const ownToday = readsRegister(reads, sectionId);

  return (
    <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
      <Crumbs
        trail={[
          { label: COPY.heading, href: `/${school}/classes` },
          { label: view.className, href: `/${school}/classes/${view.classId}` },
          { label: view.label, href: `/${school}/classes/sections/${sectionId}` },
          { label: COPY.childrenCard },
        ]}
      />
      <h1 className={`mt-3 ${H1}`}>{COPY.childrenTitle(view.label)}</h1>
      {view.children.length === 0 ? (
        <p className={`mt-4 text-text text-[18px] leading-[1.55] ${PROSE}`}>{COPY.noChildren}</p>
      ) : (
        <>
          <p className="mt-2 text-[16px] text-muted">{COPY.childrenIntro(view.children.length)}</p>
          {ownToday ? null : <p className={`mt-1 text-[16px] text-muted ${PROSE}`}>{COPY.notYourRegister(view.label)}</p>}
          <table className="mt-7 w-full max-w-[64rem] border-collapse text-left text-[17px]">
            <thead>
              <tr className="border-b border-border text-[15px] text-muted">
                <th scope="col" className="w-16 py-2.5 pr-4 font-medium">
                  {COPY.roll}
                </th>
                <th scope="col" className="py-2.5 pr-4 font-medium">
                  {COPY.name}
                </th>
                {ownToday ? (
                  <th scope="col" className="py-2.5 font-medium">
                    {COPY.todayCol}
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {view.children.map((c) => (
                <tr key={c.studentId} className="border-b border-border">
                  <td className="py-3 pr-4 tabular-nums text-muted">{c.rollNo ?? COPY.dash}</td>
                  <td className="py-3 pr-4">
                    <a href={childPageFrom(school, c.studentId, `/${school}/classes/sections/${sectionId}/children`)} className="text-primary underline-offset-4 hover:underline">
                      {c.name}
                    </a>
                  </td>
                  {ownToday ? (
                    <td className={`py-3 ${c.status === "absent" ? "font-semibold text-text" : c.status ? "text-text" : "text-muted"}`}>
                      {!view.openToday ? COPY.noSchool : c.status ? (COPY.status[c.status] ?? c.status) : COPY.notMarked}
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}
