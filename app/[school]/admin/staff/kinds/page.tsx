// Kinds of account, from its tile on the Staff page (Harsh, 13 December 2026,
// answer a): what each kind is for and what it can do in Rahat.
import type { Metadata } from "next";
import { DEFAULT_TERMS } from "@/lib/terms";
import BackToStaff from "../BackToStaff";
import { staffCopy } from "../copy";
import KindsManager from "../KindsManager";
import { requireAdminSchool } from "../../guard";
import { partMetadata, partWords } from "../part-page";
import { readStaffSetUp } from "../setup-read";

export async function generateMetadata({ params }: { params: Promise<{ school: string }> }): Promise<Metadata> {
  return partMetadata(params, staffCopy(DEFAULT_TERMS).kinds.heading);
}

export default async function KindsPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const found = await requireAdminSchool(school);
  const { terms, copy } = await partWords(found);
  const d = await readStaffSetUp(found, terms, undefined);
  return (
    <div>
      <BackToStaff school={found.slug} words={copy.tiles.back} />
      <KindsManager school={found.slug} terms={terms} kinds={d.kinds} />
    </div>
  );
}
