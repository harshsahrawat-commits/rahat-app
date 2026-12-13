// Post titles, from its tile on the Staff page (Harsh, 13 December 2026,
// answer a): the school's post titles under the kind of account each belongs to.
import type { Metadata } from "next";
import { DEFAULT_TERMS } from "@/lib/terms";
import BackToStaff from "../BackToStaff";
import { staffCopy } from "../copy";
import DesignationsManager from "../DesignationsManager";
import { requireAdminSchool } from "../../guard";
import { partMetadata, partWords } from "../part-page";
import { readStaffSetUp } from "../setup-read";

export async function generateMetadata({ params }: { params: Promise<{ school: string }> }): Promise<Metadata> {
  return partMetadata(params, staffCopy(DEFAULT_TERMS).designations.heading);
}

export default async function PostTitlesPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const found = await requireAdminSchool(school);
  const { terms, copy } = await partWords(found);
  const d = await readStaffSetUp(found, terms, undefined);
  return (
    <div>
      <BackToStaff school={found.slug} words={copy.tiles.back} />
      <DesignationsManager school={found.slug} terms={terms} designations={d.designations} />
    </div>
  );
}
