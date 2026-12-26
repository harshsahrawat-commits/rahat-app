/**
 * Homework, from the side menu, for whoever teaches a class (the owner, 22
 * December 2026: "build transport and homework now"): on the left the form
 * that sets it, on the right what each of her classes has due, soonest
 * first, by day, then the last 30 days. Each piece opens to change or delete
 * it, and from its due day on to mark who did not do it.
 *
 * The classes are the database's answer (groups_i_set_homework()): those the
 * person teaches, and one whose lesson they take today as its substitute.
 * Another teacher of the same class sees and changes the same pieces, so
 * homework stays when a teacher leaves. Nobody else finds a list here: the
 * principal and the admin meet homework on a child's own page, never teacher
 * by teacher (the plan's check 10).
 *
 * The school comes from the address (#34); every read that fails reaches the
 * "couldn't load" screen, never an empty list (#75).
 */

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import HomeworkList from "@/components/homework/HomeworkList";
import { todayInIndia } from "@/lib/attendance/register";
import { isAdminRole } from "@/lib/roles";
import { staffForPage } from "@/lib/school/staff-actor";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { schoolCalendars } from "../calendar-reads";
import HomeworkForm from "./HomeworkForm";
import { HOMEWORK_COPY as COPY } from "./copy";
import { readHomework, readHomeworkClasses, staffHomeworkFile } from "./read";

export const metadata: Metadata = { title: COPY.tabTitle };

const LINK = "underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted";

export default async function HomeworkPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const today = todayInIndia();
  const classes = await readHomeworkClasses(actor, await schoolCalendars(actor.schoolId), today);
  const pieces = await readHomework(actor, classes, today);

  return (
    <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{COPY.title}</h1>
      {classes.length === 0 ? (
        <div className={`mt-4 ${PROSE}`}>
          <p className="text-text text-[18px] leading-[1.55]">{COPY.nothing}</p>
          {isAdminRole(actor.role) ? (
            <p className="mt-2 text-muted text-[18px] leading-[1.55]">
              {COPY.nothingAdmin.before}
              <Link href={`/${school}/admin/teaching`} className={`text-text ${LINK}`}>
                {COPY.nothingAdmin.link}
              </Link>
              {COPY.nothingAdmin.after}
            </p>
          ) : (
            <p className="mt-2 text-muted text-[18px] leading-[1.55]">{COPY.nothingHint}</p>
          )}
        </div>
      ) : (
        <div className="mt-8 grid items-start gap-x-14 gap-y-12 lg:grid-cols-[minmax(22rem,2fr)_3fr]">
          <div>
            <h2 className="font-heading font-semibold text-text text-[24px]">{COPY.form.heading}</h2>
            <HomeworkForm mode="set" slug={school} back={`/${school}/homework`} classes={classes} />
          </div>
          <div>
            <h2 className="font-heading font-semibold text-text text-[24px]">{COPY.list.ahead}</h2>
            <HomeworkList items={pieces} today={today} none={COPY.list.none} fileAt={staffHomeworkFile} open={(p) => `/${school}/homework/${p.id}`} />
          </div>
        </div>
      )}
    </section>
  );
}
