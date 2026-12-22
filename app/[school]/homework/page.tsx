/**
 * Homework, from the side menu, for whoever teaches a class (the owner, 22
 * December 2026: "build transport and homework now"): on the left the form
 * that sets it, on the right what each of her classes has due, soonest
 * first, by day, then the last 30 days. Each piece opens to change or delete.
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
import { addDays } from "@/lib/calendar/days";
import { todayInIndia } from "@/lib/attendance/register";
import { isAdminRole } from "@/lib/roles";
import { dayNamed } from "@/lib/recheck/copy";
import { staffForPage } from "@/lib/school/staff-actor";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { schoolCalendars } from "../calendar-reads";
import HomeworkForm from "./HomeworkForm";
import { HOMEWORK_COPY as COPY } from "./copy";
import { readHomework, readHomeworkClasses, type HomeworkPiece } from "./read";

export const metadata: Metadata = { title: COPY.tabTitle };

const LINK = "underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted";

export default async function HomeworkPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const today = todayInIndia();
  const classes = await readHomeworkClasses(actor, await schoolCalendars(actor.schoolId), today);
  const { ahead, past } = await readHomework(actor, classes, today);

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
            {ahead.length === 0 ? (
              <p className={`mt-4 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{COPY.list.none}</p>
            ) : (
              <ByDay school={school} pieces={ahead} today={today} />
            )}
            {past.length > 0 ? (
              <details className="mt-10">
                <summary className="min-h-[44px] cursor-pointer font-heading font-semibold text-text text-[24px]">{COPY.list.past}</summary>
                <p className="mt-1 text-muted text-[15px]">{COPY.list.pastHint}</p>
                <ByDay school={school} pieces={past} today={today} />
              </details>
            ) : null}
          </div>
        </div>
      )}
    </section>
  );
}

/** The pieces under the day each is due, in the order given. */
function ByDay({ school, pieces, today }: { school: string; pieces: readonly HomeworkPiece[]; today: string }) {
  const days = [...new Set(pieces.map((p) => p.dueOn))];
  return (
    <ul className="mt-4 flex flex-col gap-8">
      {days.map((day) => {
        const soon = day === today ? COPY.list.dueToday : day === addDays(today, 1) ? COPY.list.dueTomorrow : null;
        return (
          <li key={day}>
            <h3 className="text-[18px] font-medium text-text">
              {dayNamed(day)}
              {soon ? <span className="ml-2 font-normal text-muted">{soon}</span> : null}
            </h3>
            <ul className="mt-3 divide-y divide-border rounded-md border border-border bg-bg">
              {pieces
                .filter((p) => p.dueOn === day)
                .map((p) => (
                  <li key={p.id} className="flex flex-wrap items-start gap-x-6 gap-y-1 px-4 py-3">
                    <div className="min-w-0 flex-1 basis-[16rem]">
                      <p className="text-[18px] font-medium text-text">{p.label}</p>
                      <p className={`mt-1 whitespace-pre-line break-words text-[18px] leading-[1.55] text-text ${PROSE}`}>{p.body}</p>
                      <p className="mt-1 text-[15px] text-muted">
                        {COPY.list.setBy(p.setBy ?? COPY.list.you, p.setAt)}
                        {p.changedAt ? ` · ${COPY.list.changed(p.changedAt)}` : null}
                      </p>
                    </div>
                    <a
                      href={`/${school}/homework/${p.id}`}
                      aria-label={COPY.list.changeAria(p.label, p.dueOn)}
                      className={`inline-flex min-h-[44px] items-center rounded text-[15px] text-muted hover:text-text focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 ${LINK}`}
                    >
                      {COPY.list.change}
                    </a>
                  </li>
                ))}
            </ul>
          </li>
        );
      })}
    </ul>
  );
}
