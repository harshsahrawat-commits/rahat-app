import type { Metadata } from "next";
import { PROSE } from "@/lib/page-frame";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_TERMS } from "@/lib/terms";
import { ADMIN_COPY } from "../copy";
import { isAdminOf, requireAdminSchool } from "../guard";
import { schoolWords } from "../school-words";
import { todayInIndia } from "../subjects/logic";
import ClubsManager from "./ClubsManager";
import { clubsCopy } from "./copy";
import { readClubsPage } from "./read";

// School set-up › Clubs, houses and teams (docs/school-architecture.md,
// "Houses, clubs and teams"): the admin makes them and says who is in
// charge. Changes are made by the client component through
// app/actions/setup-clubs.ts; this server page only reads.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ school: string }>;
}): Promise<Metadata> {
  const { school } = await params;
  return {
    title: (await isAdminOf(school)) ? ADMIN_COPY.titles.forArea(clubsCopy(DEFAULT_TERMS).title) : ADMIN_COPY.titles.refused,
  };
}

export default async function ClubsSetupPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const found = await requireAdminSchool(school);
  const { terms } = await schoolWords(found.id);
  const copy = clubsCopy(terms);
  const today = todayInIndia();
  const { groups, staff, stopped } = await readClubsPage(await createClient(), found.id, today);

  return (
    <div>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{copy.title}</h1>
      <p className={`mt-4 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{copy.intro}</p>
      <ClubsManager school={found.slug} terms={terms} groups={groups} staff={staff} stopped={stopped} today={today} />
    </div>
  );
}
