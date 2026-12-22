import type { Metadata } from "next";
import { notFound } from "next/navigation";
import MoveOn from "@/components/app/MoveOn";
import { PAGE_GUTTER } from "@/lib/page-frame";
import { isUuid } from "@/lib/school/sessions";
import { DEFAULT_TERMS } from "@/lib/terms";
import { timetableCopy } from "../../../admin/timetable/copy";
import { readSection, SectionWeekView } from "../../../admin/timetable/sections/[sectionId]/view";
import { timetablePlace } from "../../holder";

/**
 * One Section's week for the Timetable in Charge (docs/timetable.md, "Who
 * enters the week"; audit F-250): the same grid as School set-up's, for a
 * Section of their Classes only. Any other Section, or anyone who does not
 * hold the job, is "not found"; the admin is sent to School set-up's page.
 */
export async function generateMetadata({ params }: { params: Promise<{ school: string; sectionId: string }> }): Promise<Metadata> {
  const { school, sectionId } = await params;
  const place = await timetablePlace(school);
  if (place?.kind !== "holder" || !place.sections.has(sectionId)) return {};
  const section = await readSection(school, sectionId);
  return section ? { title: `${timetableCopy(DEFAULT_TERMS).sectionWeek.title(section.label)} — Rahat` } : {};
}

export default async function HolderSectionWeekPage({ params }: { params: Promise<{ school: string; sectionId: string }> }) {
  const { school, sectionId } = await params;
  const place = await timetablePlace(school);
  if (!place) notFound();
  if (place.kind === "admin") return <MoveOn href={`/${place.actor.slug}/admin/timetable/sections/${encodeURIComponent(sectionId)}`} />;
  if (place.kind !== "holder" || !isUuid(sectionId) || !place.sections.has(sectionId)) notFound();
  const section = await readSection(school, sectionId);
  if (!section) notFound();
  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <SectionWeekView
        found={{ id: place.actor.schoolId, slug: place.actor.slug }}
        section={section}
        timetableHref={`/${place.actor.slug}/timetable`}
        teachingHref={null}
        mine={place.sections}
      />
    </div>
  );
}
