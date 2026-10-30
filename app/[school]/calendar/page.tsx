/**
 * The School calendar, for every member of staff (the school calendar flow,
 * step 5; the owner's answer 2 of 30 October 2026: everyone sees the
 * calendar, staff the whole school's, and only the admin changes it). A row
 * of its own in the side menu.
 *
 * One session at a time, the current one unless another is chosen
 * (?session=, as in School set-up): what is coming in the next 30 days, then
 * every month of the session with its school days and the days in it, each
 * with its dates and Classes, and an exam week's "Marks due by", which is for
 * staff. Beside them, the school's week and the session's school days for
 * each run of Classes. Read-only: the admin is pointed to School set-up.
 *
 * Row security lets the school's staff read the whole calendar (migration
 * 20261030140000); every read that fails reaches the "couldn't load" screen.
 */

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { todayInIndia } from "@/lib/attendance/register";
import type { Saturdays } from "@/lib/calendar/days";
import { readSessionCalendar } from "@/lib/calendar/read";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { isAdminRole } from "@/lib/roles";
import { shownSession } from "@/lib/school/sessions";
import { staffForPage } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import { schoolWords } from "../admin/school-words";
import SessionSwitcher from "../admin/ui/SessionSwitcher";
import { comingUpView, countsView, monthsView } from "../admin/calendar/build";
import { calendarCopy, type CalendarCopy } from "../admin/calendar/copy";
import { classRuns, listInWords } from "../admin/calendar/helpers";
import type { DayView } from "../admin/calendar/view";
import { SCHOOL_CALENDAR_COPY as COPY } from "./copy";

export const metadata: Metadata = { title: COPY.tabTitle };

const H1 = "font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight";
const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";
const H3 = "font-heading font-semibold text-text text-[20px] leading-[1.3]";

export default async function SchoolCalendarPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ session?: string | string[] }>;
}) {
  const { school } = await params;
  const { session: asked } = await searchParams;
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const { supabase, schoolId } = actor;
  const isAdmin = isAdminRole(actor.role);

  // Plain queries, no embeds: schools and academic_sessions point at each
  // other both ways, which PostgREST cannot tell apart.
  const [{ terms }, sessionsRes, schoolRes, classesRes] = await Promise.all([
    schoolWords(schoolId),
    supabase.from("academic_sessions").select("id, name, starts_on, ends_on").eq("school_id", schoolId).order("starts_on", { ascending: false }),
    supabase.from("schools").select("current_session_id").eq("id", schoolId).maybeSingle(),
    supabase.from("class_levels").select("id, name, sort_order").eq("school_id", schoolId).order("sort_order"),
  ]);
  const copy = calendarCopy(terms);
  const sessions = (readData(sessionsRes) ?? []).map((s) => ({ id: s.id, name: s.name, startsOn: s.starts_on, endsOn: s.ends_on }));
  const currentId = readData(schoolRes)?.current_session_id ?? null;
  const classes = (readData(classesRes) ?? []).map((c) => ({ id: c.id, name: c.name }));
  const shown = shownSession(sessions, currentId, asked);

  const header = (
    <>
      <h1 className={H1}>{COPY.title}</h1>
      <p className={`mt-4 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{COPY.intro}</p>
      <p className={`mt-2 text-muted text-[15px] leading-[1.55] ${PROSE}`}>
        {COPY.whoChanges}
        {isAdmin ? (
          <>
            {" "}
            <Link href={`/${school}/admin/calendar${shown ? `?session=${shown.id}` : ""}`} className="text-text underline underline-offset-4">
              {COPY.change}
            </Link>
          </>
        ) : null}
      </p>
    </>
  );

  if (!shown) {
    return (
      <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
        {header}
        <p className={`mt-8 text-[18px] leading-[1.55] text-text ${PROSE}`}>{COPY.noSession}</p>
      </section>
    );
  }

  const { calendar, classWeeks } = await readSessionCalendar(supabase, schoolId, shown.id);
  const today = todayInIndia();
  const className = new Map(classes.map((c) => [c.id, c.name] as const));
  const months = monthsView(calendar, shown, classes, copy);
  const soon = comingUpView(calendar, today, classes, copy);
  const counts = countsView(calendar, shown, classes, copy);
  // Classes with the same Saturdays of their own, together.
  const own = new Map<Saturdays, string[]>();
  for (const w of classWeeks) if (className.has(w.classLevelId)) own.set(w.saturdays, [...(own.get(w.saturdays) ?? []), w.classLevelId]);

  return (
    <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
      {header}
      <SessionSwitcher
        sessions={sessions}
        shownId={shown.id}
        currentId={currentId}
        basePath={`/${school}/calendar`}
        label={copy.sessionLabel}
        currentMark={copy.currentMark}
        className="mt-8"
      />

      {calendar.saturdays === null ? (
        <p className={`mt-8 text-[18px] leading-[1.55] text-text ${PROSE}`}>{COPY.notStarted(shown.name)}</p>
      ) : (
        <div className="mt-10 grid gap-12 xl:grid-cols-[minmax(0,1fr)_minmax(20rem,26rem)] xl:gap-16 2xl:gap-24">
          <div className="flex min-w-0 flex-col gap-12">
            <section aria-labelledby="calendar-soon">
              <div className="flex flex-wrap items-baseline gap-x-4">
                <h2 id="calendar-soon" className={H2}>
                  {COPY.comingUp.heading}
                </h2>
                <p className="text-[15px] text-muted">{COPY.comingUp.hint}</p>
              </div>
              {soon.length > 0 ? (
                <ul className="mt-4 flex flex-col divide-y divide-border rounded-md border border-border bg-surface px-5 sm:px-6">
                  {soon.map((d) => (
                    <DayLine key={d.id} day={d} copy={copy} />
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-[18px] leading-[1.55] text-muted">{COPY.comingUp.none}</p>
              )}
            </section>

            <section aria-labelledby="calendar-months">
              <h2 id="calendar-months" className={H2}>
                {COPY.months}
              </h2>
              <div className="mt-4 flex flex-col divide-y divide-border rounded-md border border-border bg-surface">
                {months.map((m) => (
                  <section key={m.key} aria-labelledby={`month-${m.key}`} className="px-5 py-4 sm:px-6">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                      <h3 id={`month-${m.key}`} className={H3}>
                        {m.label}
                      </h3>
                      <p className="text-[15px] text-muted">{copy.days.monthCount(m.schoolDays)}</p>
                    </div>
                    {m.days.length > 0 ? (
                      <ul className="mt-2 flex flex-col divide-y divide-border">
                        {m.days.map((d) => (
                          <DayLine key={d.id} day={d} copy={copy} />
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-1 text-[15px] text-muted">{copy.days.nothingThisMonth}</p>
                    )}
                  </section>
                ))}
              </div>
            </section>
          </div>

          <aside className="flex flex-col gap-12">
            <section aria-labelledby="calendar-week">
              <h2 id="calendar-week" className={H2}>
                {copy.week.heading}
              </h2>
              <p className="mt-3 text-[18px] leading-[1.5] text-text">{copy.week.line}</p>
              <p className="mt-1 text-[18px] leading-[1.5] text-text">{copy.week.school(copy.saturdays.options[calendar.saturdays].short)}</p>
              {own.size > 0 ? (
                <>
                  <h3 className={`mt-5 ${H3}`}>{copy.week.own.heading}</h3>
                  <ul className="mt-2 flex flex-col gap-1.5 text-[18px] leading-[1.5] text-text">
                    {[...own].map(([saturdays, ids]) => (
                      <li key={saturdays}>
                        {copy.week.own.item(listInWords(classRuns(new Set(ids), classes)), copy.saturdays.options[saturdays].short)}
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
            </section>
            <section aria-labelledby="calendar-counts">
              <h2 id="calendar-counts" className={H2}>
                {copy.counts.heading(shown.name)}
              </h2>
              <ul className="mt-4 flex flex-col gap-1.5 text-[18px] leading-[1.5] text-text">
                {counts.map((c) => (
                  <li key={c.classes}>{copy.counts.item(c.classes, c.n)}</li>
                ))}
              </ul>
            </section>
          </aside>
        </div>
      )}
    </section>
  );
}

/** One day: its name, then its kind, dates and Classes, and an exam week's marks date. */
function DayLine({ day, copy }: { day: DayView; copy: CalendarCopy }) {
  const facts = [copy.kinds[day.kind].label, day.datesInWords, day.classesInWords];
  return (
    <li className="py-3">
      <p className="text-[18px] font-medium leading-[1.4] text-text">{day.name}</p>
      <p className="text-[15px] leading-[1.5] text-muted">
        {facts.map((f, i) => (
          <span key={i}>
            {i > 0 ? (
              <>
                <span aria-hidden="true">{" · "}</span>
                <span className="sr-only">, </span>
              </>
            ) : null}
            {f}
          </span>
        ))}
      </p>
      {day.marksDueInWords ? <p className="text-[15px] leading-[1.5] text-text">{copy.days.marksDue(day.marksDueInWords)}</p> : null}
    </li>
  );
}
