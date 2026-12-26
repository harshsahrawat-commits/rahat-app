/**
 * One piece of homework, to change or delete: for a teacher of its class, its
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
import { PAGE_GUTTER } from "@/lib/page-frame";
import { isUuid } from "@/lib/school/sessions";
import { staffForPage } from "@/lib/school/staff-actor";
import { schoolCalendars } from "../../calendar-reads";
import HomeworkForm from "../HomeworkForm";
import { HOMEWORK_COPY as COPY } from "../copy";
import { readHomeworkToChange } from "../read";

/** The piece in the address, if the person may change it (cached per request). */
const toChange = cache(async (school: string, homeworkId: string) => {
  const actor = await staffForPage(school);
  if (!actor || !isUuid(homeworkId)) return null;
  return readHomeworkToChange(actor, homeworkId, await schoolCalendars(actor.schoolId), todayInIndia());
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
  const { piece, of } = found;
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
      <div className="mt-6 max-w-[56rem]">
        <HomeworkForm
          mode="change"
          slug={school}
          back={back}
          of={of}
          piece={{ id: piece.id, body: piece.body, dueOn: piece.dueOn, changedAt: piece.changedAt, files: piece.files }}
        />
      </div>
    </section>
  );
}
