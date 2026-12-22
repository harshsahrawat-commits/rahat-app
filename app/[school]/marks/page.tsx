/**
 * Marks, from the side menu: it first asks "Which class's marks do you want to
 * see or edit?" and lists only what the person is responsible for (the owner,
 * 29 October 2026). Picking one opens it.
 *
 * "Your teaching" lists each group whose tests the person adds and whose
 * marks they enter (groups_i_mark: they teach it today and hold "enter
 * marks" there; #64). "Results you can see" lists each Section whose
 * published results they read (groups_i_see_published, through the Sections
 * its groups draw on): the principal every Section, an in-charge their
 * Classes, the examination in-charge every Section, a head of department
 * their subject's, the office and the counsellor every Section. A Class
 * teacher's own Section is not here: it is in "Your Class" (the owner, 29
 * October 2026). Someone with a single choice goes straight to it, since a
 * question with one answer only slows them down. The card the person opened
 * last says "Last opened", in its place: the lists keep the school's order
 * (habits, capability 4; lib/habits/recent.ts).
 *
 * The school comes from the address (#34); every read that fails reaches the
 * "couldn't load" screen, never an empty list (#75).
 */

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import MoveOn from "@/components/app/MoveOn";
import { RECENT_COPY } from "@/lib/habits/copy";
import { screensAdapt } from "@/lib/habits/adapts";
import { readLastOpened } from "@/lib/habits/recent";
import { staffForPage } from "@/lib/school/staff-actor";
import { isAdminRole } from "@/lib/roles";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { MARKS_COPY as COPY } from "./copy";
import { readMarkGroups } from "./read";
import { readResultSections } from "./results";
import { readMyClassSections } from "../your-class/read";

export const metadata: Metadata = { title: COPY.tabTitle };

/** The two screens a card opens, as habits keeps them (lib/habits/screens.ts). */
const GROUP_SCREEN = "/marks/groups/[groupId]";
const SECTION_SCREEN = "/marks/sections/[sectionId]";
const LAST_TAG =
  "shrink-0 rounded-full border border-border bg-surface px-2 py-0.5 text-[13px] font-normal text-muted no-underline";

export default async function MarksPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const actor = await staffForPage(school);
  if (!actor) notFound();

  const [groups, classSections] = await Promise.all([readMarkGroups(actor), readMyClassSections(actor)]);
  const sections = await readResultSections(
    actor,
    classSections.map((s) => s.id),
  );
  const onlyGroup = groups.length === 1 && sections.length === 0 ? groups[0] : undefined;
  if (onlyGroup) return <MoveOn href={`/${school}/marks/groups/${onlyGroup.id}`} />;
  const onlySection = sections.length === 1 && groups.length === 0 ? sections[0] : undefined;
  if (onlySection) return <MoveOn href={`/${school}/marks/sections/${onlySection.id}`} />;
  // "Last opened" on a card, but never for the admin, whose screens Rahat does not arrange (audit F-254).
  const last =
    groups.length + sections.length > 1 && screensAdapt(actor.role)
      ? await readLastOpened(actor.supabase, actor.schoolId, [GROUP_SCREEN, SECTION_SCREEN])
      : null;
  const isLast = (screen: string, id: string) => last?.screen === screen && last.subjectId === id;
  const card =
    "flex min-h-[64px] flex-wrap items-center gap-2 rounded-md border border-border bg-bg px-4 py-3 text-[18px] font-medium text-text hover:border-muted hover:underline underline-offset-4 decoration-muted focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";

  return (
    <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{COPY.title}</h1>
      {groups.length === 0 && sections.length === 0 ? (
        <div className={`mt-4 ${PROSE}`}>
          <p className="text-text text-[18px] leading-[1.55]">{COPY.nothing}</p>
          {isAdminRole(actor.role) ? (
            <p className="mt-2 text-muted text-[18px] leading-[1.55]">
              {COPY.nothingAdmin.before}
              <Link href={`/${school}/admin/teaching`} className="text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted">
                {COPY.nothingAdmin.link}
              </Link>
              {COPY.nothingAdmin.after}
            </p>
          ) : (
            <p className="mt-2 text-muted text-[18px] leading-[1.55]">{COPY.nothingHint}</p>
          )}
        </div>
      ) : (
        <>
          <p className="mt-3 text-text text-[20px] leading-[1.4]">{COPY.question}</p>
          {groups.length > 0 ? (
            <div className="mt-8">
              <h2 className="font-heading font-semibold text-text text-[24px]">{COPY.yourTeaching}</h2>
              <p className={`mt-1 text-muted text-[15px] ${PROSE}`}>{COPY.yourTeachingHint}</p>
              {/* The whole width (#94): two columns on a laptop, three or four on a large monitor. */}
              <ul className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                {groups.map((g) => (
                  <li key={g.id}>
                    <Link href={`/${school}/marks/groups/${g.id}`} className={card}>
                      <span className="min-w-0 flex-1">{g.label}</span>
                      {isLast(GROUP_SCREEN, g.id) ? <span className={LAST_TAG}>{RECENT_COPY.lastOpened}</span> : null}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {sections.length > 0 ? (
            <div className="mt-10">
              <h2 className="font-heading font-semibold text-text text-[24px]">{COPY.resultsYouSee}</h2>
              <p className={`mt-1 text-muted text-[15px] ${PROSE}`}>{COPY.resultsYouSeeHint}</p>
              <ul className="mt-4 grid gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 2xl:grid-cols-8">
                {sections.map((s) => (
                  <li key={s.id}>
                    <Link href={`/${school}/marks/sections/${s.id}`} className={card}>
                      <span className="whitespace-nowrap">{s.label}</span>
                      {isLast(SECTION_SCREEN, s.id) ? <span className={LAST_TAG}>{RECENT_COPY.lastOpened}</span> : null}
                    </Link>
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
