// Add person, from its tile on the Staff page (Harsh, 13 December 2026, answer a):
// the one flow of kind of account, then post title, then what they do (#225).
import type { Metadata } from "next";
import { DEFAULT_TERMS } from "@/lib/terms";
import AddPersonForm from "../AddPersonForm";
import BackToStaff from "../BackToStaff";
import { staffCopy } from "../copy";
import { requireAdminSchool } from "../../guard";
import { partMetadata, partWords } from "../part-page";
import { readStaffSetUp } from "../setup-read";

export async function generateMetadata({ params }: { params: Promise<{ school: string }> }): Promise<Metadata> {
  return partMetadata(params, staffCopy(DEFAULT_TERMS).add.heading);
}

export default async function AddPersonPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const found = await requireAdminSchool(school);
  const { terms, copy } = await partWords(found);
  const d = await readStaffSetUp(found, terms, undefined);
  return (
    <div>
      <BackToStaff school={found.slug} words={copy.tiles.back} />
      <AddPersonForm school={found.slug} terms={terms} kinds={d.kinds} titles={d.titles} duties={d.duties} roles={d.roles} />
    </div>
  );
}
