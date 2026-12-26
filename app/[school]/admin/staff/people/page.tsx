// Your staff, from its tile on the Staff page (Harsh, 13 December 2026, answer a):
// everyone who works at the school, each with a line of what they do and a
// link to their own page.
import type { Metadata } from "next";
import { DEFAULT_TERMS } from "@/lib/terms";
import { todayInIndia } from "../../subjects/logic";
import BackToStaff from "../BackToStaff";
import { staffCopy } from "../copy";
import { saidOnArrival } from "../left";
import { requireAdminSchool } from "../../guard";
import { partMetadata, partWords } from "../part-page";
import { kindNoticeDays } from "@/lib/leaving/notice";
import { readStaffSetUp } from "../setup-read";
import StaffManager from "../StaffManager";

export async function generateMetadata({ params }: { params: Promise<{ school: string }> }): Promise<Metadata> {
  return partMetadata(params, staffCopy(DEFAULT_TERMS).list.heading);
}

export default async function YourStaffPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ left?: string | string[] }>;
}) {
  const { school } = await params;
  const { left } = await searchParams;
  const found = await requireAdminSchool(school);
  const { terms, settings, copy } = await partWords(found);
  const d = await readStaffSetUp(found, terms, undefined);
  return (
    <div>
      <BackToStaff school={found.slug} words={copy.tiles.back} />
      <StaffManager
        school={found.slug}
        terms={terms}
        staff={d.staff}
        kinds={d.kinds}
        designations={d.designations}
        noticeRule={{ days: settings.staffNoticeDays, byKind: kindNoticeDays(d.kinds), today: todayInIndia() }}
        said={saidOnArrival(left, staffCopy(terms))}
      />
    </div>
  );
}
