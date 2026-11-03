/**
 * The Class teacher's remarks for her own Section (the owner, 30 October
 * 2026, answers 1 and 5): her remark about each child as a whole, which
 * subjects' teachers have written and which have not yet, and, once the
 * parent-teacher meeting is done, "Share this meeting's remarks with
 * families", which shares every open remark about the Section's children,
 * whoever wrote it. From then they are kept as they were, and the next round
 * starts empty. The same tap shows the families the term's issued report
 * cards (pull request 11, part c; report_cards_to_show() says how many).
 *
 * Only the Section's Class teacher today opens it (readMyClassSections); for
 * anyone else, and for an address that names no such Section, the page
 * doesn't exist. Sharing is the database's own check too
 * (share_with_families()). The school comes from the address (#34); every
 * read that fails reaches the "couldn't load" screen (#75).
 */

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { isUuid } from "@/lib/school/sessions";
import { staffForPage } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { readMyClassSections } from "../../../your-class/read";
import { REMARKS_COPY as COPY } from "../../copy";
import { readRemarkGroups, readSectionRoster, writesRemarks } from "../../read";
import RosterTable from "../../RosterTable";
import ShareRemarks from "../../ShareRemarks";

/** The Section in the address, among the person's own Class (cached per request). */
const mySection = cache(async (school: string, sectionId: string) => {
  const actor = await staffForPage(school);
  if (!actor || !isUuid(sectionId) || !writesRemarks(actor)) return null;
  const sections = await readMyClassSections(actor);
  const section = sections.find((s) => s.id === sectionId);
  return section ? { actor, section, sections } : null;
});

export async function generateMetadata({ params }: { params: Promise<{ school: string; sectionId: string }> }): Promise<Metadata> {
  const { school, sectionId } = await params;
  const found = await mySection(school, sectionId);
  return { title: found ? COPY.section.tabTitle(found.section.label) : "Page not found — Rahat" };
}

export default async function SectionRemarksPage({ params }: { params: Promise<{ school: string; sectionId: string }> }) {
  const { school, sectionId } = await params;
  const found = await mySection(school, sectionId);
  if (!found) notFound();
  const { actor, section, sections } = found;
  const [roster, groups, cardsRes] = await Promise.all([
    readSectionRoster(actor, section.id),
    readRemarkGroups(actor),
    actor.supabase.rpc("report_cards_to_show", { p_section: section.id }),
  ]);
  // Each term's issued cards of the Section's children not yet shown to the families, in the terms' order.
  const cards = (readData(cardsRes) ?? []).map((t) => ({ termId: t.term_id, termName: t.term_name, count: t.cards }));
  const here = `/${school}/remarks/sections/${section.id}`;
  const done = roster.rows.filter((r) => r.remarkId).length;

  return (
    <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
      {groups.length + sections.length > 1 ? (
        <Link
          href={`/${school}/remarks`}
          className="inline-flex items-center min-h-[44px] text-muted text-[15px] hover:text-text underline underline-offset-4 decoration-muted/40"
        >
          <span aria-hidden="true">←&nbsp;</span>
          {COPY.back}
        </Link>
      ) : null}
      <h1 className="mt-2 font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{COPY.section.title(section.label)}</h1>
      <p className={`mt-2 text-muted text-[15px] leading-[1.5] ${PROSE}`}>{COPY.section.hint}</p>
      {roster.rows.length === 0 ? (
        <p className="mt-6 text-text text-[18px]">{COPY.section.none}</p>
      ) : (
        <>
          <p className="mt-6 text-text text-[18px] tabular-nums">{COPY.written(done, roster.rows.length)}</p>
          <RosterTable
            school={school}
            rows={roster.rows.map((r) => ({
              ...r,
              href: `/${school}/remarks/children/${r.studentId}?subject=whole&back=${encodeURIComponent(here)}`,
              extra: (
                <>
                  {r.written.length > 0 ? <span className="block text-text">{COPY.section.subjectsWritten(r.written.join(", "))}</span> : null}
                  {r.notYet.length > 0 ? <span className="block text-muted">{COPY.section.subjectsNotYet(r.notYet.join(", "))}</span> : null}
                  {r.written.length === 0 && r.notYet.length === 0 ? <span className="text-muted">{COPY.section.noSubjects}</span> : null}
                </>
              ),
            }))}
            showSection={false}
            yours={COPY.section.columns.yours}
            extraHeading={COPY.section.columns.subjects}
          />
        </>
      )}

      <section aria-label={COPY.share.heading} className="mt-12">
        <h2 className="font-heading font-semibold text-text text-[24px]">{COPY.share.heading}</h2>
        <p className={`mt-2 text-muted text-[15px] leading-[1.5] ${PROSE}`}>{COPY.share.hint}</p>
        <ShareRemarks slug={school} sectionId={section.id} open={roster.open} openChildren={roster.openChildren} cards={cards} />
      </section>
    </section>
  );
}
