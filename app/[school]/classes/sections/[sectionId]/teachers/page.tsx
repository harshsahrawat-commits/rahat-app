/**
 * Who teaches a Section, read-only, opened from the "Teachers" card on its
 * page in Classes (Harsh, 3 November 2026: "click on it and view the entire
 * thing inside"): its Class teacher and co-class teacher, then each subject
 * taught to it with whoever teaches it today, and the subjects nobody
 * teaches yet. A group the admin made and named (the Section's half for
 * Sanskrit, say) shows its name under the subject. The admin changes who
 * teaches what in School set-up, and gets a link there.
 *
 * Only the principal and the admin reach it (seesClasses); a Section that
 * isn't the school's, or a mistyped address, is "not found". Every read goes
 * through the person's own sign-in, and one that fails reaches the "couldn't
 * load" screen (#75). Plain links (#252).
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { todayInIndia } from "@/lib/attendance/register";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { isAdminRole } from "@/lib/roles";
import { staffForPage } from "@/lib/school/staff-actor";
import { isUuid } from "@/lib/school/sessions";
import { schoolWords } from "../../../../admin/school-words";
import { classesWords } from "../../../copy";
import Crumbs from "../../../Crumbs";
import { readSectionView, seesClasses } from "../../../read";
import { readSectionTeachers } from "../../../section-parts";

export async function generateMetadata({ params }: { params: Promise<{ school: string; sectionId: string }> }): Promise<Metadata> {
  const { school, sectionId } = await params;
  const actor = await staffForPage(school);
  if (!actor) return {};
  const COPY = classesWords((await schoolWords(actor.schoolId)).terms);
  if (!seesClasses(actor.role) || !isUuid(sectionId)) return { title: COPY.tabTitle };
  const view = await readSectionView(actor, sectionId.toLowerCase(), todayInIndia());
  return { title: view ? COPY.teachersTab(view.label) : COPY.tabTitle };
}

const H1 = "font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight";

export default async function SectionTeachersPage({ params }: { params: Promise<{ school: string; sectionId: string }> }) {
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
  const [view, teachers] = await Promise.all([readSectionView(actor, sectionId, today), readSectionTeachers(actor, sectionId, today)]);
  if (!view) notFound();

  const CELL = "px-4 py-3";
  return (
    <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
      <Crumbs
        trail={[
          { label: COPY.heading, href: `/${school}/classes` },
          { label: view.className, href: `/${school}/classes/${view.classId}` },
          { label: view.label, href: `/${school}/classes/sections/${sectionId}` },
          { label: COPY.teachersCard },
        ]}
      />
      <h1 className={`mt-3 ${H1}`}>{COPY.teachersTitle(view.label)}</h1>
      <p className="mt-2 text-[18px] text-text">{view.classTeachers.length > 0 ? COPY.classTeacher(view.classTeachers) : COPY.noClassTeacher}</p>
      {teachers.coClassTeachers.length > 0 ? <p className="mt-1 text-[18px] text-text">{COPY.coClassTeacher(teachers.coClassTeachers)}</p> : null}

      {teachers.subjects.length === 0 ? (
        <p className={`mt-8 text-text text-[18px] leading-[1.55] ${PROSE}`}>{COPY.noSubjects}</p>
      ) : (
        <>
          <div className="mt-8 max-w-[56rem] overflow-x-auto rounded-lg border border-border bg-surface">
            <table className="w-full border-collapse text-left text-[17px]">
              <thead>
                <tr className="border-b border-border text-[15px] text-muted">
                  <th scope="col" className={`${CELL} font-medium`}>
                    {COPY.subjectCol}
                  </th>
                  <th scope="col" className={`${CELL} font-medium`}>
                    {COPY.taughtByCol}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {teachers.subjects.map((s, i) => (
                  <tr key={`${s.subject}|${s.group ?? ""}|${i}`}>
                    <td className={CELL}>
                      <span className="text-text">{s.subject}</span>
                      {s.group ? <span className="block text-[15px] text-muted">{s.group}</span> : null}
                    </td>
                    <td className={CELL}>{s.teachers.length > 0 ? <span className="text-text">{s.teachers.join(", ")}</span> : <span className="text-muted">{COPY.noTeacher}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={`mt-3 text-[15px] text-muted ${PROSE}`}>{COPY.teachersHint}</p>
        </>
      )}
      {isAdminRole(actor.role) ? (
        <p className="mt-4 text-[16px]">
          <a href={`/${school}/admin/teaching`} className="text-primary underline underline-offset-4">
            {COPY.changeTeaching}
          </a>
        </p>
      ) : null}
    </section>
  );
}
