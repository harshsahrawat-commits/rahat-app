/**
 * Next year's Sections (docs/school-architecture.md, part 8; audit F-172 (a);
 * the owner, 22 December 2026): each Class of next school year with how far
 * its list has come. Whoever holds Section allotment for a Class arranges
 * its list; the principal and the admin look at any time and approve
 * nothing. The office, next year's Class teachers and families see nothing
 * here. One Class opens its own page (./[classId]).
 *
 * Reached from Home by whoever arranges a Class ("Your responsibilities")
 * and from Classes by the principal and the admin. Plain links (#252).
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { dayInWords } from "@/lib/school/dates";
import { staffForPage } from "@/lib/school/staff-actor";
import { schoolWords } from "../admin/school-words";
import { nextYearCopy } from "./copy";
import { hasSections, opensNextYear, readClassStates, readWaiting, readYears } from "./read";
import YearPills from "./YearPills";

export async function generateMetadata({ params }: { params: Promise<{ school: string }> }): Promise<Metadata> {
  const actor = await staffForPage((await params).school);
  if (!actor) return {};
  return { title: nextYearCopy((await schoolWords(actor.schoolId)).terms).tabTitle };
}

const H1 = "font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight";
const TEXT = `mt-4 text-text text-[18px] leading-[1.55] ${PROSE}`;

export default async function NextYearPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ session?: string | string[] }>;
}) {
  const [{ school }, query] = await Promise.all([params, searchParams]);
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const COPY = nextYearCopy((await schoolWords(actor.schoolId)).terms);

  if (!opensNextYear(actor)) {
    return (
      <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
        <h1 className={H1}>{COPY.heading}</h1>
        <p className={TEXT}>{COPY.notForYou}</p>
        <p className={`mt-2 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{COPY.notForYouHint}</p>
      </section>
    );
  }

  const { choices, shown, currentId } = await readYears(actor, query.session);
  const [classes, waiting] = shown ? await Promise.all([readClassStates(actor, shown.id), readWaiting(actor, shown.id)]) : [[], []];
  const notTheirs = shown !== null && classes.length === 0 && (await hasSections(actor, shown.id));

  return (
    <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
      <h1 className={H1}>{COPY.heading}</h1>
      {!shown ? (
        <p className={TEXT}>{COPY.noYear}</p>
      ) : (
        <>
          <p className="mt-3 max-w-[90ch] text-muted text-[16px] leading-[1.55]">{COPY.intro(shown.name, shown.id === currentId)}</p>
          <YearPills choices={choices} shownId={shown.id} href={`/${school}/next-year`} label={COPY.years} />
          {waiting.length > 0 ? (
            <div className="mt-6 rounded-md border border-border px-5 py-4">
              <h2 className="text-[16px] font-semibold text-text">{COPY.waiting}</h2>
              <ul className="mt-1 grid gap-1">
                {waiting.map((w) => (
                  <li key={`${w.forClass} ${w.fromClass}`} className="text-[16px] leading-[1.5] text-text">
                    {COPY.waitingFor(w, shown.name)}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {classes.length === 0 ? (
            <p className={TEXT}>{notTheirs ? COPY.notTheirs(shown.name) : COPY.noClasses(shown.name)}</p>
          ) : (
            <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
              {classes.map((c) => (
                <li key={c.id}>
                  <a
                    href={`/${school}/next-year/${c.id}?session=${shown.id}`}
                    className="flex h-full min-h-[128px] flex-col gap-1 rounded-md border border-border bg-bg px-5 py-4 transition-colors duration-150 hover:border-muted focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
                  >
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="text-[20px] font-semibold leading-[1.25] text-text">{c.name}</span>
                      <span className={`text-[15px] font-medium ${c.status === "open" ? "text-primary" : "text-muted"}`}>{COPY.status[c.status]}</span>
                    </span>
                    <span className="text-[16px] text-muted tabular-nums">
                      {[COPY.sections(c.sections), c.status === "not_started" ? null : COPY.children(c.children)].filter(Boolean).join(" · ")}
                    </span>
                    {c.unplaced > 0 ? <span className="text-[15px] font-medium text-primary-hover">{COPY.unplaced(c.unplaced)}</span> : null}
                    {c.status === "saved" ? (
                      <span className="text-[15px] text-muted">{COPY.savedBy(c.savedBy, c.savedOn ? dayInWords(c.savedOn) : null)}</span>
                    ) : null}
                    {c.arranges && actor.role !== "admin" ? <span className="mt-auto text-[15px] text-text">{COPY.yours}</span> : null}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
