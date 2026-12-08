/**
 * A Section's published results, for someone who sees them from Marks:
 * "Results you can see" (the principal every Section, an in-charge their
 * Classes, the examination in-charge every Section, a head of department
 * their subject's groups, the office and the counsellor every Section; #64).
 * A Class teacher reads her own Section's in "Your Class" instead (the owner,
 * 29 October 2026), so it is not offered here, but the address still opens.
 *
 * The principal and the admin open it from the Section's card in Classes,
 * so its back link returns them to that Section (Harsh, 3 November 2026);
 * anyone else goes back to Marks. The admin sees the published results only,
 * as everyone here does, and enters no marks (audit F-028, F-073, in place
 * of #1051's "Add a test or enter marks").
 *
 * Only a Section in the person's list opens; any other address says the page
 * doesn't exist. The school comes from the address (#34); every read that
 * fails reaches the "couldn't load" screen (#75).
 */

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { isUuid } from "@/lib/school/sessions";
import { staffForPage } from "@/lib/school/staff-actor";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { seesClasses } from "../../../classes/read";
import SectionResultsView from "../../SectionResultsView";
import { MARKS_COPY as COPY } from "../../copy";
import { readResultSections, readSectionResults } from "../../results";

const sectionResults = cache(async (school: string, sectionId: string) => {
  const actor = await staffForPage(school);
  if (!actor || !isUuid(sectionId)) return null;
  const mine = await readResultSections(actor, []);
  if (!mine.some((s) => s.id === sectionId)) return null;
  const results = await readSectionResults(actor, sectionId);
  if (!results) return null;
  return { results, inClasses: seesClasses(actor.role) };
});

export async function generateMetadata({ params }: { params: Promise<{ school: string; sectionId: string }> }): Promise<Metadata> {
  const { school, sectionId } = await params;
  const found = await sectionResults(school, sectionId);
  return { title: found ? COPY.results.tabTitle(found.results.label) : "Page not found — Rahat" };
}

export default async function SectionResultsPage({ params }: { params: Promise<{ school: string; sectionId: string }> }) {
  const { school, sectionId } = await params;
  const found = await sectionResults(school, sectionId);
  if (!found) notFound();
  const { results, inClasses } = found;
  return (
    <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
      <Link
        href={inClasses ? `/${school}/classes/sections/${sectionId}` : `/${school}/marks`}
        className="inline-flex items-center min-h-[44px] text-muted text-[15px] hover:text-text underline underline-offset-4 decoration-muted/40"
      >
        <span aria-hidden="true">←&nbsp;</span>
        {inClasses ? results.label : COPY.back}
      </Link>
      <h1 className="mt-2 font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">
        {`${COPY.results.heading}, ${results.label}`}
      </h1>
      <p className={`mt-2 text-muted text-[18px] ${PROSE}`}>{COPY.results.hint}</p>
      <SectionResultsView school={school} results={results} />
    </section>
  );
}
