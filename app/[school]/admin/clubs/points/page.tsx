import type { Metadata } from "next";
import Link from "next/link";
import { PROSE } from "@/lib/page-frame";
import { dayInWords } from "@/lib/school/dates";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_TERMS } from "@/lib/terms";
import { ADMIN_COPY } from "../../copy";
import { isAdminOf, requireAdminSchool } from "../../guard";
import { schoolWords } from "../../school-words";
import { todayInIndia } from "../../subjects/logic";
import { clubsCopy } from "../copy";
import PointsManager from "./PointsManager";
import { readPointsPage } from "./read";

// School set-up › Clubs, houses and teams › House points
// (docs/school-architecture.md, "A house has points, and only the admin and the
// principal see every house's"): the admin sees every house's total of this session, writes
// what the houses earned and takes a mistake back. Changes are made by the
// client component through app/actions/setup-clubs.ts; this server page only
// reads. ?all=1 lists every entry of the session.
export async function generateMetadata({ params }: { params: Promise<{ school: string }> }): Promise<Metadata> {
  const { school } = await params;
  return {
    title: (await isAdminOf(school)) ? ADMIN_COPY.titles.forArea(clubsCopy(DEFAULT_TERMS).points.title) : ADMIN_COPY.titles.refused,
  };
}

const LINK = "text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted";

export default async function HousePointsPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ all?: string | string[] }>;
}) {
  const { school } = await params;
  const { all: everyEntry } = await searchParams;
  const found = await requireAdminSchool(school);
  const { terms } = await schoolWords(found.id);
  const all = clubsCopy(terms);
  const copy = all.points;
  const base = `/${found.slug}/admin`;
  const { session, houses, entries, more } = await readPointsPage(await createClient(), found.id, everyEntry === "1", todayInIndia());

  // What has to be there first, each with the page that adds it.
  const missing =
    session === null
      ? { words: copy.noSession, link: copy.noSessionLink, href: `${base}/session` }
      : houses.length === 0 && entries.length === 0
        ? { words: copy.noHouses, link: copy.noHousesLink, href: `${base}/clubs` }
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
      {missing ? (
        <p className="mt-8 text-[15px] leading-[1.55] text-muted">
          {missing.words}{" "}
          <Link href={missing.href} className={LINK}>
            {missing.link}
          </Link>
        </p>
      ) : session === null ? null : session.to < session.from ? (
        <p className="mt-8 text-[15px] leading-[1.55] text-muted">{copy.notStarted(session.name, dayInWords(session.from) ?? session.from)}</p>
      ) : (
        <PointsManager school={found.slug} terms={terms} session={session} houses={houses} entries={entries} more={more} />
      )}
    </div>
  );
}
