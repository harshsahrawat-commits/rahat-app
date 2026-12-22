/**
 * Remarks, from the side menu: it first asks "Whose remarks do you want to
 * write?" and lists only the classes the person writes remarks for (the
 * owner, 30 October 2026, answer 3): the Class teacher's own Section, where
 * she writes about each child as a whole and shares the meeting's remarks,
 * then each group she teaches, where she writes about each child for that
 * subject. Each shows how many children have her remark. Someone with a
 * single choice goes straight to it. The card she opened last says "Last
 * opened", in its place: the lists keep the school's order (habits,
 * capability 4; lib/habits/recent.ts).
 *
 * The principal and the counsellor, who teach no class, write a remark from
 * a child's page under Students; the side menu shows them no Remarks row.
 *
 * The school comes from the address (#34); every read that fails reaches the
 * "couldn't load" screen, never an empty list (#75).
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import MoveOn from "@/components/app/MoveOn";
import { RECENT_COPY } from "@/lib/habits/copy";
import { screensAdapt } from "@/lib/habits/adapts";
import { readLastOpened } from "@/lib/habits/recent";
import { staffForPage } from "@/lib/school/staff-actor";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { readMyClassSections } from "../your-class/read";
import { REMARKS_COPY as COPY } from "./copy";
import { readGroupRoster, readRemarkGroups, readSectionRoster, writesRemarks } from "./read";
import NudgedLink from "./NudgedLink";

export const metadata: Metadata = { title: COPY.tabTitle };

/** The two screens a card opens, as habits keeps them (lib/habits/screens.ts). */
const GROUP_SCREEN = "/remarks/groups/[groupId]";
const SECTION_SCREEN = "/remarks/sections/[sectionId]";
const LAST_TAG = "w-fit rounded-full border border-border bg-surface px-2 py-0.5 text-[13px] font-normal text-muted";

export default async function RemarksPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const actor = await staffForPage(school);
  if (!actor) notFound();

  const writes = writesRemarks(actor);
  const [groups, sections] = writes ? await Promise.all([readRemarkGroups(actor), readMyClassSections(actor)]) : [[], []];
  const onlyGroup = groups.length === 1 && sections.length === 0 ? groups[0] : undefined;
  if (onlyGroup) return <MoveOn href={`/${school}/remarks/groups/${onlyGroup.id}`} />;
  const onlySection = sections.length === 1 && groups.length === 0 ? sections[0] : undefined;
  if (onlySection) return <MoveOn href={`/${school}/remarks/sections/${onlySection.id}`} />;
  // "Last opened" on a card, but never for the admin, whose screens Rahat does not arrange (audit F-254).
  const last =
    groups.length + sections.length > 1 && screensAdapt(actor.role)
      ? await readLastOpened(actor.supabase, actor.schoolId, [GROUP_SCREEN, SECTION_SCREEN])
      : null;
  const isLast = (screen: string, id: string) => last?.screen === screen && last.subjectId === id;

  // How far each list has got: "18 of 32 written".
  const [groupCounts, sectionCounts] = await Promise.all([
    Promise.all(groups.map(async (g) => (await readGroupRoster(actor, g)).reduce((n, r) => ({ done: n.done + (r.mine > 0 ? 1 : 0), total: n.total + 1 }), { done: 0, total: 0 }))),
    Promise.all(sections.map(async (s) => (await readSectionRoster(actor, s.id)).rows.reduce((n, r) => ({ done: n.done + (r.mine > 0 ? 1 : 0), total: n.total + 1 }), { done: 0, total: 0 }))),
  ]);
  const card =
    "flex min-h-[64px] flex-col justify-center gap-0.5 rounded-md border border-border bg-bg px-4 py-3 text-[18px] font-medium text-text hover:border-muted focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 group/card";
  const count = "text-[15px] font-normal text-muted tabular-nums";

  return (
    <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{COPY.title}</h1>
      {groups.length === 0 && sections.length === 0 ? (
        <div className={`mt-4 ${PROSE}`}>
          <p className="text-text text-[18px] leading-[1.55]">{COPY.nothing}</p>
          <p className="mt-2 text-muted text-[18px] leading-[1.55]">{COPY.nothingHint}</p>
        </div>
      ) : (
        <>
          <p className="mt-3 text-text text-[20px] leading-[1.4]">{COPY.question}</p>
          {sections.length > 0 ? (
            <div className="mt-8">
              <h2 className="font-heading font-semibold text-text text-[24px]">{COPY.yourClass}</h2>
              <p className={`mt-1 text-muted text-[15px] ${PROSE}`}>{COPY.yourClassHint}</p>
              <ul className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                {sections.map((s, i) => (
                  <li key={s.id}>
                    <NudgedLink href={`/${school}/remarks/sections/${s.id}`} className={card}>
                      <span className="group-hover/card:underline underline-offset-4 decoration-muted">{COPY.yourClassLabel(s.label)}</span>
                      <span className={count}>{COPY.written(sectionCounts[i].done, sectionCounts[i].total)}</span>
                      {isLast(SECTION_SCREEN, s.id) ? <span className={LAST_TAG}>{RECENT_COPY.lastOpened}</span> : null}
                    </NudgedLink>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {groups.length > 0 ? (
            <div className="mt-10">
              <h2 className="font-heading font-semibold text-text text-[24px]">{COPY.yourTeaching}</h2>
              <p className={`mt-1 text-muted text-[15px] ${PROSE}`}>{COPY.yourTeachingHint}</p>
              {/* The whole width (#94): two columns on a laptop, three or four on a large monitor. */}
              <ul className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                {groups.map((g, i) => (
                  <li key={g.id}>
                    <NudgedLink href={`/${school}/remarks/groups/${g.id}`} className={card}>
                      <span className="group-hover/card:underline underline-offset-4 decoration-muted">{g.label}</span>
                      <span className={count}>{COPY.written(groupCounts[i].done, groupCounts[i].total)}</span>
                      {isLast(GROUP_SCREEN, g.id) ? <span className={LAST_TAG}>{RECENT_COPY.lastOpened}</span> : null}
                    </NudgedLink>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
