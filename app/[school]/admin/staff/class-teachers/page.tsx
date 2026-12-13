// Class teachers, from its tile on the Staff page (Harsh, 13 December 2026,
// answer a): who is Class teacher of each Section of the session shown
// (?session=, else the current one). "Open Staff" on a Class teacher card and
// "Change" on Your Class lead here.
import type { Metadata } from "next";
import Link from "next/link";
import { DEFAULT_TERMS } from "@/lib/terms";
import { todayInIndia } from "../../subjects/logic";
import SessionSwitcher from "../../ui/SessionSwitcher";
import BackToStaff from "../BackToStaff";
import ClassTeachersManager from "../ClassTeachersManager";
import { staffCopy } from "../copy";
import { requireAdminSchool } from "../../guard";
import { partMetadata, partWords } from "../part-page";
import { readStaffSetUp } from "../setup-read";

const LINK = "text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted";

export async function generateMetadata({ params }: { params: Promise<{ school: string }> }): Promise<Metadata> {
  return partMetadata(params, staffCopy(DEFAULT_TERMS).classTeachers.heading);
}

export default async function ClassTeachersPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ session?: string | string[] }>;
}) {
  const { school } = await params;
  const { session: asked } = await searchParams;
  const found = await requireAdminSchool(school);
  const { terms, copy } = await partWords(found);
  const d = await readStaffSetUp(found, terms, asked);
  const shown = d.shown;
  return (
    <div>
      <BackToStaff school={found.slug} words={copy.tiles.back} />
      {!shown ? (
        <section aria-labelledby="class-teachers">
          <h1 id="class-teachers" className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">
            {copy.classTeachers.heading}
          </h1>
          <p className="mt-3 text-[15px] leading-[1.55] text-muted">
            {copy.classTeachers.noSession}{" "}
            <Link href={`/${found.slug}/admin/session`} className={LINK}>
              {copy.classTeachers.noSessionLink}
            </Link>
          </p>
        </section>
      ) : (
        <>
          {d.sessions.sessions.length > 1 ? (
            <SessionSwitcher
              sessions={d.sessions.sessions}
              shownId={shown.id}
              currentId={d.sessions.currentId}
              basePath={`/${found.slug}/admin/staff/class-teachers`}
              label={copy.classTeachers.sessionNav}
              currentMark={copy.classTeachers.currentMark}
              className="mb-6"
            />
          ) : null}
          <ClassTeachersManager
            school={found.slug}
            terms={terms}
            session={{ id: shown.id, name: shown.name }}
            sections={d.sections}
            staff={d.teachable}
            assignments={d.classTeacherRows}
            today={todayInIndia()}
          />
          {d.sections.length === 0 ? (
            <p className="mt-2 text-[15px] leading-[1.55] text-muted">
              <Link href={`/${found.slug}/admin/classes?session=${encodeURIComponent(shown.id)}`} className={LINK}>
                {copy.classTeachers.noSectionsLink}
              </Link>
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}
