"use client";

import { useEffect, useState } from "react";
import ColourSpot from "@/app/[school]/admin/clubs/ColourSpot";
import { andList } from "@/app/[school]/admin/subjects/copy";
import type { FamilyGroup } from "@/lib/parent/groups";
import { totalInWords } from "@/lib/school/house-points";
import { PARENT_COPY } from "./copy";
import { fetchGroups } from "./parent-api";
import type { Loaded } from "./parent-view";

const COPY = PARENT_COPY.groups;

/**
 * The house, the clubs and the teams a child is in, on their page
 * (docs/school-architecture.md, "Houses, clubs and teams"): one card each,
 * with the school's line about it, the child's post and who is in charge, and
 * the house's own points this year.
 * The school decides who is in which. A child who is in none has no such
 * part on the page, since many schools keep no houses; a read that failed
 * says so.
 */
export default function GroupsSection({ studentId, childName }: { studentId: string; childName: string }) {
  const [result, setResult] = useState<Loaded<FamilyGroup[]> | null>(null);

  useEffect(() => {
    let live = true;
    setResult(null);
    void fetchGroups(studentId).then((next) => {
      if (live) setResult(next);
    });
    return () => {
      live = false;
    };
  }, [studentId]);

  if (result === null || (result.ok && result.value.length === 0)) return null;
  return (
    <section id="groups" aria-labelledby="groups-heading" className="@container scroll-mt-6">
      <h2 id="groups-heading" className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">
        {COPY.heading}
      </h2>
      {!result.ok ? (
        // The endpoint's own words, unrewritten.
        <p className="mt-5 text-muted text-[18px] leading-[1.6]">{result.error}</p>
      ) : (
        <ul className="mt-5 grid gap-5 @2xl:grid-cols-2 @5xl:grid-cols-3">
          {result.value.map((g) => (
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
      )}
    </section>
  );
}
