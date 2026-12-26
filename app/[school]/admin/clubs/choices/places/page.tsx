import type { Metadata } from "next";
import Link from "next/link";
import { todayInIndia } from "@/lib/attendance/register";
import { PROSE } from "@/lib/page-frame";
import { dayWithWeekday } from "@/lib/school/dates";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_TERMS } from "@/lib/terms";
import { ADMIN_COPY } from "../../../copy";
import { isAdminOf, requireAdminSchool } from "../../../guard";
import { schoolWords } from "../../../school-words";
import { clubsCopy } from "../../copy";
import DrawNow from "./DrawNow";
import PlacesManager from "./PlacesManager";
import { readPlacesPage } from "./read";

// School set-up › Clubs, houses and teams › Club choices › Give places
// (docs/school-architecture.md, "Families choose the clubs"): once the last
// day is over, the admin makes the draw, where the places go by one, reads
// which club each child would get, changes what they like and gives the places.
// Changes are made by the client component through app/actions/setup-club-choices.ts; this server page only reads.
export async function generateMetadata({ params }: { params: Promise<{ school: string }> }): Promise<Metadata> {
  const { school } = await params;
  return {
    title: (await isAdminOf(school)) ? ADMIN_COPY.titles.forArea(clubsCopy(DEFAULT_TERMS).choices.giving.title) : ADMIN_COPY.titles.refused,
  };
}

export default async function ClubPlacesPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const found = await requireAdminSchool(school);
  const { terms } = await schoolWords(found.id);
  const { choices } = clubsCopy(terms);
  const copy = choices.giving;
  const page = await readPlacesPage(await createClient(), found.id, todayInIndia());

  return (
    <div>
      <p className="mb-3">
        <Link href={`/${found.slug}/admin/clubs/choices`} className="text-[15px] text-muted underline underline-offset-4 decoration-muted/40 hover:text-text">
          ← {choices.title}
        </Link>
      </p>
      <h1 id="club-places" tabIndex={-1} className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight focus:outline-none">
        {copy.title}
      </h1>
      {page.state === "ready" ? (
        <>
          <p className={`mt-4 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{copy.order[page.takeTurns ? "turns" : page.placesBy]} {copy.intro}</p>
          <PlacesManager school={found.slug} terms={terms} round={page.round} lastDay={page.lastDay} schoolDecides={page.placesBy === "school"} clubs={page.clubs} pupils={page.children} proposed={page.proposed} />
        </>
      ) : page.state === "undrawn" ? (
        <>
          <p className={`mt-4 text-[18px] leading-[1.55] text-text ${PROSE}`}>
            {choices.round.answered(page.answered, page.asked)} {copy.draw.how[page.takeTurns ? "turns" : "draw"]}
          </p>
          <p className={`mt-2 text-[18px] leading-[1.55] text-muted ${PROSE}`}>{copy.draw.more}</p>
          <DrawNow school={found.slug} terms={terms} round={page.round} headingId="club-places" />
        </>
      ) : (
        <p className={`mt-4 text-[18px] leading-[1.55] text-text ${PROSE}`}>{page.state === "early" ? copy.early(dayWithWeekday(page.lastDay) ?? page.lastDay) : copy.none}</p>
      )}
    </div>
  );
}
