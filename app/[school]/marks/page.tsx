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
 * question with one answer only slows them down.
 *
 * The school comes from the address (#34); every read that fails reaches the
 * "couldn't load" screen, never an empty list (#75).
 */

import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { staffForPage } from "@/lib/school/staff-actor";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { MARKS_COPY as COPY } from "./copy";
import { readMarkGroups } from "./read";
import { readResultSections } from "./results";
import { readMyClassSections } from "../your-class/read";

export const metadata: Metadata = { title: COPY.tabTitle };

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
  if (onlyGroup) redirect(`/${school}/marks/groups/${onlyGroup.id}`);
  const onlySection = sections.length === 1 && groups.length === 0 ? sections[0] : undefined;
  if (onlySection) redirect(`/${school}/marks/sections/${onlySection.id}`);
  const card =
    "flex min-h-[64px] items-center rounded-md border border-border bg-bg px-4 py-3 text-[18px] font-medium text-text hover:border-muted hover:underline underline-offset-4 decoration-muted focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";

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
          {groups.length > 0 ? (
            <div className="mt-8">
              <h2 className="font-heading font-semibold text-text text-[24px]">{COPY.yourTeaching}</h2>
              <p className={`mt-1 text-muted text-[15px] ${PROSE}`}>{COPY.yourTeachingHint}</p>
              {/* The whole width (#94): two columns on a laptop, three or four on a large monitor. */}
              <ul className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                {groups.map((g) => (
                  <li key={g.id}>
                    <Link href={`/${school}/marks/groups/${g.id}`} className={card}>
                      {g.label}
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
                      {s.label}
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
