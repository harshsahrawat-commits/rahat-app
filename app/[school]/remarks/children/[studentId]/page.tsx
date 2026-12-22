/**
 * One child's remark (the owner, 30 October 2026): the write box on the left
 * and "About the child" on the right, across the whole width of the screen.
 * A teacher who writes more than one remark about the child (her subject and,
 * as the child's Class teacher, the child as a whole) picks which at the top
 * (?subject=, a subject's id or "whole"). Save and the "←" link lead back to
 * the list she came from (?back=, ./back.ts).
 *
 * Who may write about the child is the database's answer (codes_for_child,
 * "remarks.write"); someone it does not reach is told so, and an address
 * that names no child of the school doesn't exist. The school comes from the
 * address (#34); every read that fails reaches the "couldn't load" screen
 * (#75).
 */

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { heardNamesEnabled } from "@/lib/feature-flags";
import { isUuid } from "@/lib/school/sessions";
import { staffForPage } from "@/lib/school/staff-actor";
import { speechIsOn } from "@/lib/speech/sarvam";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import AboutChild from "../../AboutChild";
import { backTo } from "../../back";
import { REMARKS_COPY as COPY } from "../../copy";
import { readKnownNames, readWritePage } from "../../read";
import RemarkWriter from "../../RemarkWriter";

type Search = { subject?: string | string[]; back?: string | string[] };

/** The child's remark page for the person (cached per request, for the title). */
const writePage = cache(async (school: string, studentId: string, subject: string | undefined) => {
  const actor = await staffForPage(school);
  if (!actor || !isUuid(studentId)) return null;
  return readWritePage(actor, studentId, subject);
});

function one(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" ? value : undefined;
}

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; studentId: string }>;
  searchParams: Promise<Search>;
}): Promise<Metadata> {
  const { school, studentId } = await params;
  const page = await writePage(school, studentId, one((await searchParams).subject));
  return { title: page ? COPY.writer.tabTitle(page.name) : "Page not found — Rahat" };
}

export default async function ChildRemarkPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; studentId: string }>;
  searchParams: Promise<Search>;
}) {
  const { school, studentId } = await params;
  const search = await searchParams;
  const page = await writePage(school, studentId, one(search.subject));
  if (!page) notFound();
  const back = backTo(school, search.back);
  const backLink = (
    <Link
      href={back.href}
      className="inline-flex items-center min-h-[44px] text-muted text-[15px] hover:text-text underline underline-offset-4 decoration-muted/40"
    >
      <span aria-hidden="true">←&nbsp;</span>
      {COPY.writer.backTo[back.kind]}
    </Link>
  );

  if (page.kind === "refused") {
    return (
      <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
        {backLink}
        <h1 className="mt-2 font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{COPY.writer.title(page.name)}</h1>
        <div className={`mt-4 ${PROSE}`}>
          <p className="text-text text-[18px] leading-[1.55]">{COPY.writer.notYours}</p>
          <p className="mt-2 text-muted text-[18px] leading-[1.55]">{COPY.writer.notYoursHint}</p>
        </div>
      </section>
    );
  }

  // Speak above the box only where the server can hear (Sarvam's key is set).
  const actor = speechIsOn() ? await staffForPage(school) : null;
  const voice = actor ? { schoolId: actor.schoolId } : null;
  // The child and their Section, as far as the teacher may see it: a
  // classmate's name spoken into the remark is written as the school writes it (#1550).
  const known = actor ? await readKnownNames(actor, page) : [page.name];

  const choiceHref = (subjectId: string | null) =>
    `/${school}/remarks/children/${studentId}?subject=${subjectId ?? "whole"}&back=${encodeURIComponent(back.href)}`;
  const choiceLabel = (label: string, subjectId: string | null) => (subjectId === null ? COPY.writer.whole : label);

  return (
    <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
      {backLink}
      <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{COPY.writer.title(page.name)}</h1>
        {page.section ? <span className="text-muted text-[18px]">{page.section}</span> : null}
      </div>

      {page.choices.length > 1 ? (
        <nav aria-label={COPY.writer.which} className="mt-5">
          <ul className="flex flex-wrap gap-2">
            {page.choices.map((c) => {
              const current = c.subjectId === page.chosen.subjectId;
              return (
                <li key={c.subjectId ?? "whole"}>
                  {/* The remark already open is marked, not a link: pressing it would only
                      open the same remark again. */}
                  {current ? (
                    <span
                      aria-current="page"
                      className="inline-flex min-h-[44px] items-center rounded-md border border-primary bg-current-page px-4 text-[15px] font-medium text-text"
                    >
                      {choiceLabel(c.label, c.subjectId)}
                    </span>
                  ) : (
                    <Link
                      href={choiceHref(c.subjectId)}
                      className="inline-flex min-h-[44px] items-center rounded-md border border-border bg-bg px-4 text-[15px] font-medium text-text hover:border-muted"
                    >
                      {choiceLabel(c.label, c.subjectId)}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        </nav>
      ) : null}

      {/* The box and the panel side by side on a laptop, the box wider (#94). */}
      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] 2xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <RemarkWriter
          // A fresh box for each remark: switching subject starts from that remark's words.
          key={page.chosen.subjectId ?? "whole"}
          slug={school}
          studentId={studentId}
          subjectId={page.chosen.subjectId}
          label={COPY.writer.label(page.firstName, page.chosen.subjectId === null ? null : page.chosen.label)}
          remark={page.remark}
          back={back.href}
          voice={voice}
          names={[page.name]}
          known={known}
          asksNames={heardNamesEnabled()}
        />
        <AboutChild firstName={page.firstName} about={page.about} />
      </div>
    </section>
  );
}
