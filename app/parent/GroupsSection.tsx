"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import ColourSpot from "@/app/[school]/admin/clubs/ColourSpot";
import { andList } from "@/app/[school]/admin/subjects/copy";
import type { FamilyClubRound } from "@/lib/parent/club-choices";
import type { FamilyGroup } from "@/lib/parent/groups";
import { dayWords } from "@/lib/pay/payslip";
import { totalInWords } from "@/lib/school/house-points";
import { CLUB_ITEM_COPY, clubChoiceHref } from "@/lib/waiting/club-items";
import { PARENT_COPY } from "./copy";
import { fetchClubChoices, fetchGroups } from "./parent-api";
import type { Loaded } from "./parent-view";

const COPY = PARENT_COPY.groups;
const CLUBS = PARENT_COPY.clubs;

/**
 * The house, the clubs and the teams a child is in, on their page
 * (docs/school-architecture.md, "Houses, clubs and teams"): one card each,
 * with the school's line about it, the child's post and who is in charge, and
 * the house's own points this year.
 * The school decides who is in which, clubs by what the families chose: while
 * it asks them, a line above the cards says until when, what this family
 * chose so far, and leads to the choice (ClubChoices.tsx), so an answer can
 * still change once "Waiting for you" has let it go. A child who is in none,
 * with nothing to choose, has no such part on the page, since many schools
 * keep no houses; a read that failed says so, and takes nothing the other
 * brought off the page.
 */
export default function GroupsSection({ studentId, childName }: { studentId: string; childName: string }) {
  const [result, setResult] = useState<{ groups: Loaded<FamilyGroup[]>; round: Loaded<FamilyClubRound | null> } | null>(null);

  useEffect(() => {
    let live = true;
    setResult(null);
    void Promise.all([fetchGroups(studentId), fetchClubChoices(studentId)]).then(([groups, round]) => {
      if (live) setResult({ groups, round });
    });
    return () => {
      live = false;
    };
  }, [studentId]);

  if (result === null) return null;
  const groups = result.groups.ok ? result.groups.value : [];
  const round = result.round.ok ? result.round.value : null;
  // The endpoints' own words, unrewritten, and once when both say the same.
  const failed = [...new Set([result.groups, result.round].flatMap((r) => (r.ok ? [] : [r.error])))];
  if (groups.length === 0 && round === null && failed.length === 0) return null;
  return (
    <section id="groups" aria-labelledby="groups-heading" className="@container scroll-mt-6">
      <h2 id="groups-heading" className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">
        {COPY.heading}
      </h2>
      {failed.map((error) => (
        <p key={error} className="mt-5 text-muted text-[18px] leading-[1.6]">
          {error}
        </p>
      ))}
      {round ? <Choice studentId={studentId} round={round} /> : null}
      {groups.length > 0 ? (
        <ul className="mt-5 grid gap-5 @2xl:grid-cols-2 @5xl:grid-cols-3">
          {groups.map((g) => (
            <li key={g.id} className="min-w-0">
              <article aria-label={g.name} className="h-full rounded-md border border-border bg-bg px-5 py-4">
                <p className="text-muted text-[15px]">{COPY.kinds[g.kind]}</p>
                <h3 className="mt-0.5 font-heading font-semibold text-text text-[20px] leading-[1.3] [overflow-wrap:anywhere]">
                  {g.colour ? <ColourSpot colour={g.colour} /> : null}
                  {g.name}
                </h3>
                {g.post ? <p className="mt-2 text-text text-[18px] leading-[1.5]">{COPY.post[g.post](childName)}</p> : null}
                {/* A house nobody has given points yet says nothing: many schools keep none. */}
                {g.points ? <p className="mt-2 text-text text-[18px] leading-[1.5]">{COPY.points(totalInWords(g.points))}</p> : null}
                {g.note ? <p className="mt-2 text-text text-[18px] leading-[1.5] [overflow-wrap:anywhere]">{g.note}</p> : null}
                {g.inCharge.length > 0 ? <p className="mt-2 text-muted text-[15px]">{COPY.inCharge(andList(g.inCharge))}</p> : null}
              </article>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

/** While the school asks: until when, what this family chose so far, and the way to choose or change it. */
function Choice({ studentId, round }: { studentId: string; round: FamilyClubRound }) {
  const names = new Map(round.clubs.map((c) => [c.id, c.name]));
  const chosen = (round.answer?.clubs ?? []).flatMap((id) => (id !== null && names.has(id) ? [names.get(id)!] : []));
  const answered = round.answer !== null && !round.askAgain;
  return (
    <div className="mt-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-md border border-border bg-surface px-5 py-4">
      <div className="min-w-0">
        {answered ? <p className="text-text text-[18px] leading-[1.5] [overflow-wrap:anywhere]">{chosen.length > 0 ? CLUBS.chose(andList(chosen)) : CLUBS.choseNone}</p> : null}
        {round.askAgain ? <p className="text-text text-[18px] leading-[1.5]">{CLUB_ITEM_COPY.goneFromOffer}</p> : null}
        <p className={answered ? "mt-1 text-muted text-[15px] leading-[1.5]" : "text-text text-[18px] leading-[1.5]"}>{CLUBS.asking(dayWords(round.lastDay))}</p>
      </div>
      <Link
        href={clubChoiceHref(studentId)}
        className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-edge bg-bg px-5 text-[15px] font-medium text-text transition-colors duration-150 hover:bg-text/[0.06] active:bg-text/[0.12] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
      >
        {answered ? CLUBS.change : CLUBS.choose}
      </Link>
    </div>
  );
}
