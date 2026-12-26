/**
 * One piece of homework: on the left the form that changes or deletes it, on
 * the right the children it is for, whom its teacher marks Not done from its
 * due day on, with the photos and PDFs their families handed in through Rahat
 * (../HomeworkChildren.tsx); before the due day only the children who handed
 * something in are listed. For a teacher of its class, its
 * substitute today, and the school's admin (the owner's rule of 5 December
 * 2026: the admin can do anything outside the exceptions list). For anyone
 * else, also someone who may read it, and for a piece already deleted, the
 * page doesn't exist.
 *
 * A save or a delete leads to the Homework page, or, for an admin who sets
 * none, back to the child's page they came from (?child=).
 *
 * The school comes from the address (#34); a failed read reaches the
 * "couldn't load" screen (#75).
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { todayInIndia } from "@/lib/attendance/register";
import { notDoneOpen } from "@/lib/homework/rules";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { dayNamed } from "@/lib/recheck/copy";
import { isUuid } from "@/lib/school/sessions";
import { staffForPage } from "@/lib/school/staff-actor";
import { schoolCalendars } from "../../calendar-reads";
import HomeworkChildren from "../HomeworkChildren";
import HomeworkForm from "../HomeworkForm";
import OneAtATime from "../OneAtATime";
import { HOMEWORK_COPY as COPY } from "../copy";
import { readHomeworkChildren, readHomeworkToChange } from "../read";

/** The piece in the address, if the person may change it, and the moment before it was read (cached per request). */
const toChange = cache(async (school: string, homeworkId: string) => {
  const actor = await staffForPage(school);
  if (!actor || !isUuid(homeworkId)) return null;
  const today = todayInIndia();
  const drawnAt = Date.now();
  const found = await readHomeworkToChange(actor, homeworkId, await schoolCalendars(actor.schoolId), today);
  if (!found) return null;
  return { ...found, drawnAt, due: notDoneOpen(found.piece.dueOn, today), children: await readHomeworkChildren(actor, homeworkId) };
});

export async function generateMetadata({ params }: { params: Promise<{ school: string; homeworkId: string }> }): Promise<Metadata> {
  const { school, homeworkId } = await params;
  const found = await toChange(school, homeworkId);
  return { title: found ? COPY.one.tabTitle(found.of.label) : "Page not found — Rahat" };
}

export default async function OneHomeworkPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; homeworkId: string }>;
  searchParams: Promise<{ child?: string | string[] }>;
}) {
  const { school, homeworkId } = await params;
  const found = await toChange(school, homeworkId);
  if (!found) notFound();
  const { piece, of, due, children, drawnAt } = found;
  const withWork = children.filter((c) => c.handedIn);
  const { child } = await searchParams;
  const fromChild = typeof child === "string" && isUuid(child);
  const back = fromChild ? `/${school}/students/${child}` : `/${school}/homework`;

  return (
    <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
      <a
        href={back}
        className="inline-flex items-center min-h-[44px] text-muted text-[15px] hover:text-text underline underline-offset-4 decoration-muted/40"
      >
        <span aria-hidden="true">←&nbsp;</span>
        {fromChild ? COPY.one.backToChild : COPY.one.back}
      </a>
      <h1 className="mt-2 font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{COPY.one.heading(of.label)}</h1>
      <div className="mt-6 grid items-start gap-x-14 gap-y-12 lg:grid-cols-[minmax(22rem,2fr)_3fr]">
        <OneAtATime>
          <HomeworkForm
            mode="change"
            slug={school}
            back={back}
            of={of}
            piece={{ id: piece.id, body: piece.body, dueOn: piece.dueOn, changedAt: piece.changedAt, files: piece.files }}
            handedIn={withWork.length}
          />
          <section aria-labelledby="children" className="min-w-0 lg:mt-4">
            <h2 id="children" className="font-heading font-semibold text-text text-[24px]">
              {COPY.children.heading}
            </h2>
            {!due ? (
              <>
                <p className={`mt-3 text-[18px] leading-[1.55] text-muted ${PROSE}`}>{COPY.children.notYet(dayNamed(piece.dueOn))}</p>
                {/* Nobody can be marked yet: there is only early work to open. */}
                {withWork.length > 0 ? <HomeworkChildren slug={school} homeworkId={piece.id} childrenOfIt={withWork} drawnAt={drawnAt} mayMark={false} /> : null}
              </>
            ) : children.length === 0 ? (
              <p className={`mt-3 text-[18px] leading-[1.55] text-muted ${PROSE}`}>{COPY.children.none}</p>
            ) : (
              <>
                <p className={`mt-2 text-[15px] leading-[1.5] text-muted ${PROSE}`}>{`${COPY.children.hint} ${COPY.children.marksGo}`}</p>
                <HomeworkChildren slug={school} homeworkId={piece.id} childrenOfIt={children} drawnAt={drawnAt} mayMark />
              </>
            )}
          </section>
        </OneAtATime>
      </div>
    </section>
  );
}
