/**
 * One child's remark (the owner, 30 October 2026): the write box on the left
 * and "About the child" on the right, across the whole width of the screen.
 * A teacher who writes more than one kind of remark about the child (her
 * subject and, as the child's Class teacher, the child as a whole) picks which
 * at the top (?subject=, a subject's id or "whole"). In each she may write
 * several through the term, each with the day she wrote it (Harsh, 5 December
 * 2026, audit F-267): those not shared yet are listed above the box, oldest
 * first, each with Change (?remark=, its id), and the box writes a new one
 * unless she is changing one. Save and the "←" link lead back to the list she
 * came from (?back=, ./back.ts). Words she has not saved stay with their box
 * when she moves between remarks, marked beside the link that leads back to
 * them, and words for a remark shared since leave their box and are shown to
 * her above it (../../draft.ts).
 *
 * Who may write about the child is the database's answer (codes_for_child,
 * "remarks.write"); someone it does not reach is told so, and an address
 * that names no child of the school doesn't exist. The school comes from the
 * address (#34); every read that fails reaches the "couldn't load" screen
 * (#75).
 */

import type { Metadata } from "next";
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
import { writerKey } from "../../draft";
import NudgedLink from "../../NudgedLink";
import RemarkWriter from "../../RemarkWriter";
import WaitingWords from "../../WaitingWords";

type Search = { subject?: string | string[]; remark?: string | string[]; back?: string | string[] };

/** The child's remark page for the person (cached per request, for the title). */
const writePage = cache(async (school: string, studentId: string, subject: string | undefined, remark: string | undefined) => {
  const actor = await staffForPage(school);
  if (!actor || !isUuid(studentId)) return null;
  return readWritePage(actor, studentId, subject, remark);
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
  const search = await searchParams;
  const page = await writePage(school, studentId, one(search.subject), one(search.remark));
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
  const page = await writePage(school, studentId, one(search.subject), one(search.remark));
  if (!page) notFound();
  const back = backTo(school, search.back);
  // A NudgedLink, as every move inside Remarks is: by a plain link the list could arrive and stay
  // unshown until the next key press (#252; journey 36 on GitHub, 22 December 2026).
  const backLink = (
    <NudgedLink
      href={back.href}
      className="inline-flex items-center min-h-[44px] text-muted text-[15px] hover:text-text underline underline-offset-4 decoration-muted/40"
    >
      <span aria-hidden="true">←&nbsp;</span>
      {COPY.writer.backTo[back.kind]}
    </NudgedLink>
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

  // The same signed-in teacher writePage read (cached for the request).
  const teacher = await staffForPage(school);
  if (!teacher) notFound();
  // Which box a teacher's unsaved words belong to (../../draft.ts).
  const box = (remarkId: string | null) => ({ staffId: teacher.staffId, studentId, subjectId: page.chosen.subjectId, remarkId });
  // Speak above the box only where the server can hear (Sarvam's key is set).
  const actor = speechIsOn() ? teacher : null;
  const voice = actor ? { schoolId: actor.schoolId } : null;
  // The child and their Section, as far as the teacher may see it: a
  // classmate's name spoken into the remark is written as the school writes it (#1550).
  const known = actor ? await readKnownNames(actor, page) : [page.name];

  const choiceHref = (subjectId: string | null, remarkId?: string) =>
    `/${school}/remarks/children/${studentId}?subject=${subjectId ?? "whole"}${remarkId ? `&remark=${remarkId}` : ""}&back=${encodeURIComponent(back.href)}`;
  const linkClass = "font-medium text-primary underline underline-offset-4 decoration-primary/40 hover:decoration-primary";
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
                    <NudgedLink
                      href={choiceHref(c.subjectId)}
                      className="inline-flex min-h-[44px] items-center rounded-md border border-border bg-bg px-4 text-[15px] font-medium text-text hover:border-muted"
                    >
                      {choiceLabel(c.label, c.subjectId)}
                    </NudgedLink>
                  )}
                </li>
              );
            })}
          </ul>
        </nav>
      ) : null}

      {/* The box and the panel side by side on a laptop, the box wider (#94). */}
      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] 2xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-6">
          {page.mine.length > 0 ? (
            <section aria-labelledby="mine-heading">
              <h2 id="mine-heading" className="font-heading font-semibold text-text text-[20px]">
                {COPY.writer.yours}
              </h2>
              <p className="mt-1 text-[15px] leading-[1.5] text-muted">{COPY.writer.yoursHint}</p>
              <ul className="mt-3 flex flex-col gap-4">
                {page.mine.map((r) => (
                  <li key={r.id} className="max-w-[75ch]">
                    <p className="text-[15px] text-muted">
                      {COPY.writer.writtenOn(r.writtenAt)}
                      {" · "}
                      {page.remark?.id === r.id ? (
                        <span aria-current="true" className="font-medium text-text">
                          {COPY.writer.changing}
                        </span>
                      ) : (
                        <>
                          <NudgedLink href={choiceHref(page.chosen.subjectId, r.id)} className={linkClass}>
                            {COPY.writer.change}
                          </NudgedLink>
                          <WaitingWords box={box(r.id)} />
                        </>
                      )}
                    </p>
                    <p className="mt-1 whitespace-pre-line text-[18px] leading-[1.55] text-text">{r.body}</p>
                  </li>
                ))}
              </ul>
              {page.remark ? (
                <p className="mt-4 flex flex-wrap items-center gap-x-1">
                  <NudgedLink href={choiceHref(page.chosen.subjectId)} className={`inline-flex min-h-[44px] items-center text-[15px] ${linkClass}`}>
                    {COPY.writer.fresh}
                  </NudgedLink>
                  <WaitingWords box={box(null)} />
                </p>
              ) : null}
            </section>
          ) : null}
          <RemarkWriter
            // A fresh box for each remark: switching subject, or between a remark and a new one, starts from those words;
            // so does an address whose remark was shared since, though it shows the box for a new one (../../draft.ts).
            key={writerKey(
              { subject: one(search.subject), remark: one(search.remark) },
              { subjectId: page.chosen.subjectId, remarkId: page.remark?.id ?? null },
            )}
            slug={school}
            staffId={teacher.staffId}
            studentId={studentId}
            subjectId={page.chosen.subjectId}
            label={COPY.writer.label(page.firstName, page.chosen.subjectId === null ? null : page.chosen.label)}
            remark={page.remark}
            back={back.href}
            voice={voice}
            names={[page.name]}
            known={known}
            open={{ subjects: page.choices.map((c) => c.subjectId), remarks: page.openIds, at: page.drawnAt }}
            asksNames={heardNamesEnabled()}
          />
        </div>
        <AboutChild firstName={page.firstName} about={page.about} />
      </div>
    </section>
  );
}
