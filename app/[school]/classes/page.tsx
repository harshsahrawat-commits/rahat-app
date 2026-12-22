/**
 * Classes (Harsh, 3 November 2026): the principal's and the admin's place in
 * the side menu for every Class's live view, with each Section's report cards
 * inside it rather than a menu row of their own ("report cards are only
 * worked on and generated when there's a parent-teacher meeting"). This
 * first step lists every Class of the school in its order, Nursery before
 * Class 1, each with its Sections this session and the children placed in
 * them today; one opens the Class's own page (./[classId]), which lists its
 * Sections. Two steps, as Harsh chose: one page with every Section of the
 * school "would crowd the entire page".
 *
 * Only the principal and the admin reach it (seesClasses); anyone else is
 * told whose it is. Named in the school's own words (Classes, Grades or
 * Standards). Plain links (#252).
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { todayInIndia } from "@/lib/attendance/register";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { staffForPage } from "@/lib/school/staff-actor";
import { schoolWords } from "../admin/school-words";
import { nextYearCopy } from "../next-year/copy";
import { classesWords } from "./copy";
import { readClasses, seesClasses } from "./read";

export async function generateMetadata({ params }: { params: Promise<{ school: string }> }): Promise<Metadata> {
  const actor = await staffForPage((await params).school);
  if (!actor) return {};
  return { title: classesWords((await schoolWords(actor.schoolId)).terms).tabTitle };
}

const H1 = "font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight";
const TILE =
  "flex min-h-[88px] flex-col justify-center gap-1 rounded-md border px-5 py-4 transition-colors duration-150 focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";

export default async function ClassesPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const { terms } = await schoolWords(actor.schoolId);
  const COPY = classesWords(terms);

  if (!seesClasses(actor.role)) {
    return (
      <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
        <h1 className={H1}>{COPY.heading}</h1>
        <div className={`mt-4 ${PROSE}`}>
          <p className="text-text text-[18px] leading-[1.55]">{COPY.notForYou}</p>
          <p className="mt-2 text-muted text-[18px] leading-[1.55]">{COPY.notForYouHint}</p>
        </div>
      </section>
    );
  }

  const classes = await readClasses(actor, todayInIndia());

  return (
    <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
      <h1 className={H1}>{COPY.heading}</h1>
      {classes === null ? (
        <p className={`mt-4 text-text text-[18px] leading-[1.55] ${PROSE}`}>{COPY.noSession}</p>
      ) : classes.length === 0 ? (
        <p className={`mt-4 text-text text-[18px] leading-[1.55] ${PROSE}`}>{COPY.noClasses}</p>
      ) : (
        <>
          <p className={`mt-3 text-muted text-[16px] leading-[1.55] ${PROSE}`}>{COPY.intro}</p>
          {/* The lists for next year, which the principal and the admin look at any time (the owner, 22 December 2026). */}
          <p className="mt-2 text-[16px]">
            <a href={`/${school}/next-year`} className="text-text underline decoration-muted/40 decoration-1 underline-offset-4 hover:decoration-muted">
              {/* button-words-allow: the page's own name, as the coordinator approved it in the plan */}
              {nextYearCopy(terms).fromClasses}
            </a>
          </p>
          <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-6">
            {classes.map((c) => (
              <li key={c.id}>
                {c.sections > 0 ? (
                  <a href={`/${school}/classes/${c.id}`} className={`${TILE} border-border bg-bg hover:border-muted`}>
                    <span className="text-[20px] font-semibold leading-[1.25] text-text">{c.name}</span>
                    <span className="text-[16px] text-muted tabular-nums">{COPY.tile(c.sections, c.children)}</span>
                  </a>
                ) : (
                  // A Class with no Section this session has nothing to open.
                  <div className={`${TILE} border-border bg-surface`}>
                    <span className="text-[20px] font-semibold leading-[1.25] text-muted">{c.name}</span>
                    <span className="text-[16px] text-muted">{COPY.tile(0, 0)}</span>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
