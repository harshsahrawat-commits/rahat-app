import type { Metadata } from "next";
import Link from "next/link";
import MoveOn from "@/components/app/MoveOn";
import { PROSE } from "@/lib/page-frame";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_TERMS } from "@/lib/terms";
import { ADMIN_COPY } from "../../copy";
import { isAdminOf, requireAdminSchool } from "../../guard";
import { schoolWords } from "../../school-words";
import { todayInIndia } from "../../subjects/logic";
import { clubsCopy } from "../copy";
import HousesManager from "./HousesManager";
import { readHousesPage } from "./read";

// School set-up › Clubs, houses and teams › Give houses
// (docs/school-architecture.md, "Houses, clubs and teams"): the admin gives
// the children of one Section (?section=) their houses. Changes are made by
// the client component through app/actions/setup-clubs.ts; this server page
// only reads.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ school: string }>;
}): Promise<Metadata> {
  const { school } = await params;
  return {
    title: (await isAdminOf(school)) ? ADMIN_COPY.titles.forArea(clubsCopy(DEFAULT_TERMS).houses.title) : ADMIN_COPY.titles.refused,
  };
}

/** After a save the page loads afresh with how many children it changed (HousesManager.tsx). */
const savedCount = (value: unknown) => (typeof value === "string" && /^\d{1,3}$/.test(value) ? Number(value) : null);

const LINK = "text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted";

export default async function GiveHousesPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ section?: string | string[]; saved?: string | string[] }>;
}) {
  const { school } = await params;
  const { section, saved } = await searchParams;
  const found = await requireAdminSchool(school);
  const { terms } = await schoolWords(found.id);
  const all = clubsCopy(terms);
  const copy = all.houses;
  const base = `/${found.slug}/admin`;
  const { sessionId, houses, inSchool, sections, shown } = await readHousesPage(await createClient(), found.id, section, todayInIndia());

  // An open page is read again by itself (components/app/ReminderBar.tsx).
  // With no Section in the address it would choose afresh each time, and what
  // the admin has chosen for this one and not saved would go. So the address
  // names the Section from the start.
  if (shown && shown.id !== section) return <MoveOn href={`${base}/clubs/houses?section=${encodeURIComponent(shown.id)}`} />;

  // What has to be there first, each with the page that adds it.
  const missing =
    houses.length === 0
      ? { words: copy.noHouses, link: copy.noHousesLink, href: `${base}/clubs` }
      : sessionId === null
        ? { words: copy.noSession, link: copy.noSessionLink, href: `${base}/session` }
        : sections.length === 0
          ? { words: copy.noSections, link: copy.noSectionsLink, href: `${base}/classes` }
          : null;

  return (
    <div>
      <p className="mb-3">
        <Link href={`${base}/clubs`} className="text-[15px] text-muted underline underline-offset-4 decoration-muted/40 hover:text-text">
          ← {all.title}
        </Link>
      </p>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{copy.title}</h1>
      <p className={`mt-4 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{copy.intro}</p>
      {missing || !shown ? (
        missing ? (
          <p className="mt-8 text-[15px] leading-[1.55] text-muted">
            {missing.words}{" "}
            <Link href={missing.href} className={LINK}>
              {missing.link}
            </Link>
          </p>
        ) : null
      ) : (
        <>
          <p className="mt-4 text-[15px] text-text">{copy.without(sections.reduce((n, s) => n + s.without, 0))}</p>
          <HousesManager school={found.slug} terms={terms} houses={houses} inSchool={inSchool} sections={sections} shown={shown} saved={savedCount(saved)} />
        </>
      )}
    </div>
  );
}
