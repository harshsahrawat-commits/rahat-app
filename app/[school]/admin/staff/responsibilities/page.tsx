// Other responsibilities, from its tile on the Staff page (Harsh, 13 December
// 2026, answer a): who holds what, and the school's own responsibilities, with
// the Sections and Classes of the session shown (?session=, else the current one).
import type { Metadata } from "next";
import { DEFAULT_TERMS } from "@/lib/terms";
import { todayInIndia } from "../../subjects/logic";
import SessionSwitcher from "../../ui/SessionSwitcher";
import BackToStaff from "../BackToStaff";
import { staffCopy } from "../copy";
import { requireAdminSchool } from "../../guard";
import { partMetadata, partWords } from "../part-page";
import ResponsibilitiesManager from "../ResponsibilitiesManager";
import { readStaffSetUp } from "../setup-read";

export async function generateMetadata({ params }: { params: Promise<{ school: string }> }): Promise<Metadata> {
  return partMetadata(params, staffCopy(DEFAULT_TERMS).responsibilities.heading);
}

export default async function ResponsibilitiesPage({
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
  return (
    <div>
      <BackToStaff school={found.slug} words={copy.tiles.back} />
      {d.shown && d.sessions.sessions.length > 1 ? (
        <SessionSwitcher
          sessions={d.sessions.sessions}
          shownId={d.shown.id}
          currentId={d.sessions.currentId}
          basePath={`/${found.slug}/admin/staff/responsibilities`}
          label={copy.classTeachers.sessionNav}
          currentMark={copy.classTeachers.currentMark}
          className="mb-6"
        />
      ) : null}
      <ResponsibilitiesManager
        school={found.slug}
        terms={terms}
        kinds={d.schoolKinds}
        assignments={d.otherRows}
        staff={d.teachable}
        sections={d.sections}
        classes={d.classes}
        subjects={d.subjects}
        today={todayInIndia()}
      />
    </div>
  );
}
