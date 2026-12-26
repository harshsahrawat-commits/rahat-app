/**
 * One group's children, for a teacher who teaches it today: each child with
 * "Written" or "Not written yet" for her remark in the group's subject, and
 * "18 of 32 written" (step 1's remarks flow). Write or Change opens the
 * child's remark beside the "About the child" panel.
 *
 * Only the group's teachers who hold "Write remarks about children" open it;
 * for anyone else, and for an address that names no such group, the page
 * doesn't exist. The school comes from the address (#34); every read that
 * fails reaches the "couldn't load" screen (#75).
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { isUuid } from "@/lib/school/sessions";
import { staffForPage } from "@/lib/school/staff-actor";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { readMyClassSections } from "../../../your-class/read";
import { REMARKS_COPY as COPY } from "../../copy";
import { readGroupRoster, readRemarkGroups, writesRemarks } from "../../read";
import RosterTable from "../../RosterTable";
import NudgedLink from "../../NudgedLink";

/** The group in the address, among the person's own (cached per request). */
const myGroup = cache(async (school: string, groupId: string) => {
  const actor = await staffForPage(school);
  if (!actor || !isUuid(groupId) || !writesRemarks(actor)) return null;
  const groups = await readRemarkGroups(actor);
  const group = groups.find((g) => g.id === groupId);
  return group ? { actor, group, groups } : null;
});

export async function generateMetadata({ params }: { params: Promise<{ school: string; groupId: string }> }): Promise<Metadata> {
  const { school, groupId } = await params;
  const found = await myGroup(school, groupId);
  return { title: found ? COPY.group.tabTitle(found.group.label) : "Page not found — Rahat" };
}

export default async function GroupRemarksPage({ params }: { params: Promise<{ school: string; groupId: string }> }) {
  const { school, groupId } = await params;
  const found = await myGroup(school, groupId);
  if (!found) notFound();
  const { actor, group, groups } = found;
  const [rows, sections] = await Promise.all([readGroupRoster(actor, group), readMyClassSections(actor)]);
  const here = `/${school}/remarks/groups/${group.id}`;
  const done = rows.filter((r) => r.mine > 0).length;

  return (
    <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
      {groups.length + sections.length > 1 ? (
        <NudgedLink
          href={`/${school}/remarks`}
          className="inline-flex items-center min-h-[44px] text-muted text-[15px] hover:text-text underline underline-offset-4 decoration-muted/40"
        >
          <span aria-hidden="true">←&nbsp;</span>
          {COPY.back}
        </NudgedLink>
      ) : null}
      <h1 className="mt-2 font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{group.label}</h1>
      <p className={`mt-2 text-muted text-[15px] leading-[1.5] ${PROSE}`}>{COPY.group.hint}</p>
      {rows.length === 0 ? (
        <p className="mt-6 text-text text-[18px]">{COPY.group.none}</p>
      ) : (
        <>
          <p className="mt-6 text-text text-[18px] tabular-nums">{COPY.written(done, rows.length)}</p>
          <RosterTable
            school={school}
            rows={rows.map((r) => ({ ...r, href: `/${school}/remarks/children/${r.studentId}?subject=${group.subjectId}&back=${encodeURIComponent(here)}` }))}
            showSection={new Set(rows.map((r) => r.section)).size > 1}
            yours={COPY.group.columns.remark}
          />
        </>
      )}
    </section>
  );
}
