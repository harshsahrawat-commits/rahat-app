import type { Metadata } from "next";
import Link from "next/link";
import { todayInIndia } from "@/lib/attendance/register";
import { PROSE } from "@/lib/page-frame";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_TERMS } from "@/lib/terms";
import { ADMIN_COPY } from "../../copy";
import { isAdminOf, requireAdminSchool } from "../../guard";
import { schoolWords } from "../../school-words";
import { clubsCopy } from "../copy";
import ChoicesManager from "./ChoicesManager";
import RoundPanel from "./RoundPanel";
import { readChoicesPage } from "./read";

// School set-up › Clubs, houses and teams › Club choices
// (docs/school-architecture.md, "Families choose the clubs"): the admin
// writes what each club is and what children learn there, which families read
// before they choose, and asks them to choose until the end of a last day.
// Changes are made by the client component through
// app/actions/setup-club-choices.ts; this server page only reads.
export async function generateMetadata({ params }: { params: Promise<{ school: string }> }): Promise<Metadata> {
  const { school } = await params;
  return {
    title: (await isAdminOf(school)) ? ADMIN_COPY.titles.forArea(clubsCopy(DEFAULT_TERMS).choices.title) : ADMIN_COPY.titles.refused,
  };
}

export default async function ClubChoicesPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const found = await requireAdminSchool(school);
  const { terms } = await schoolWords(found.id);
  const all = clubsCopy(terms);
  const copy = all.choices;
  const today = todayInIndia();
  const { clubs, classes, round, placedOn, way } = await readChoicesPage(await createClient(), found.id, today);

  return (
    <div>
      <p className="mb-3">
        <Link href={`/${found.slug}/admin/clubs`} className="text-[15px] text-muted underline underline-offset-4 decoration-muted/40 hover:text-text">
          ← {all.title}
        </Link>
      </p>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{copy.title}</h1>
      <p className={`mt-4 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{copy.intro}</p>
      {clubs.length > 0 || round ? <RoundPanel school={found.slug} terms={terms} clubs={clubs} round={round} placedOn={placedOn} way={way} today={today} /> : null}
      {clubs.length === 0 ? (
        <p className="mt-8 text-[15px] leading-[1.55] text-muted">
          {copy.noClubs}{" "}
          <Link href={`/${found.slug}/admin/clubs`} className="text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted">
            {copy.noClubsLink}
          </Link>
        </p>
      ) : (
        <ChoicesManager school={found.slug} terms={terms} clubs={clubs} classes={classes} />
      )}
    </div>
  );
}
