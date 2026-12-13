// Other responsibilities, from its tile on the Staff page (Harsh, 13 December
// 2026, answer a): who holds what, and the school's own responsibilities.
import type { Metadata } from "next";
import { DEFAULT_TERMS } from "@/lib/terms";
import { todayInIndia } from "../../subjects/logic";
import BackToStaff from "../BackToStaff";
import { staffCopy } from "../copy";
import { requireAdminSchool } from "../../guard";
import { partMetadata, partWords } from "../part-page";
import ResponsibilitiesManager from "../ResponsibilitiesManager";
import { readStaffSetUp } from "../setup-read";

export async function generateMetadata({ params }: { params: Promise<{ school: string }> }): Promise<Metadata> {
  return partMetadata(params, staffCopy(DEFAULT_TERMS).responsibilities.heading);
}

export default async function ResponsibilitiesPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const found = await requireAdminSchool(school);
  const { terms, copy } = await partWords(found);
  const d = await readStaffSetUp(found, terms, undefined);
  return (
    <div>
      <BackToStaff school={found.slug} words={copy.tiles.back} />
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
