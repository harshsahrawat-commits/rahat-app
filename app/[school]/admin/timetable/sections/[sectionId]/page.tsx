import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isUuid } from "@/lib/school/sessions";
import { DEFAULT_TERMS } from "@/lib/terms";
import { ADMIN_COPY } from "../../../copy";
import { isAdminOf, requireAdminSchool } from "../../../guard";
import { timetableCopy } from "../../copy";
import { readSection, SectionWeekView } from "./view";

// One Section's week in School set-up (docs/timetable.md), laid out in
// ./view.tsx, which the Timetable in Charge's own page shares. A Section
// that is not this school's, or no longer exists, is "not found".
export async function generateMetadata({
  params,
}: {
  params: Promise<{ school: string; sectionId: string }>;
}): Promise<Metadata> {
  const { school, sectionId } = await params;
  if (!(await isAdminOf(school))) return {};
  const section = await readSection(school, sectionId);
  return {
    title: section
      ? ADMIN_COPY.titles.forArea(timetableCopy(DEFAULT_TERMS).sectionWeek.title(section.label))
      : ADMIN_COPY.titles.notFound,
  };
}

export default async function SectionWeekPage({ params }: { params: Promise<{ school: string; sectionId: string }> }) {
  const { school, sectionId } = await params;
  const found = await requireAdminSchool(school);
  // A mistyped address is "not found", not a failed read.
  if (!isUuid(sectionId)) notFound();
  const section = await readSection(school, sectionId);
  if (!section) notFound();
  const base = `/${found.slug}/admin`;
  return <SectionWeekView found={found} section={section} timetableHref={`${base}/timetable`} teachingHref={`${base}/teaching`} />;
}
