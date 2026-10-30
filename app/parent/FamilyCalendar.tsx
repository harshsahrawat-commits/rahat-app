"use client";

import { useEffect, useState } from "react";
import type { FamilyCalendar as Calendar } from "@/lib/calendar/parent";
import { PAGE_GUTTER } from "@/lib/page-frame";
import { familyComingUp, familyMonths, saturdayLines, type FamilyDayView } from "./calendar-view";
import { PARENT_COPY } from "./copy";
import { fetchCalendar } from "./parent-api";
import type { Loaded } from "./parent-view";

/**
 * The School calendar, for a parent (the school calendar flow, step 5; the
 * owner's answer 2 of 30 October 2026): the holidays, exam weeks, PTMs and
 * events of their children's Classes only, as the school's admin set them.
 * One page for the whole family, from the side menu (ParentSideMenu.tsx):
 * what is coming in the next 30 days, then month by month, a day once however
 * many of the children it is for, naming them when there are several; beside
 * it, the week and the Saturdays each child's Class opens. Everything arrives
 * through GET /api/parent/calendar, like every other parent page.
 *
 * THE PAGE USES THE WHOLE SCREEN (lib/page-frame.ts): the days on the left,
 * the week in a rail on the right; one column on a narrow window.
 */
export default function FamilyCalendar() {
  const [calendar, setCalendar] = useState<Loaded<Calendar> | null>(null);

  useEffect(() => {
    let live = true;
    void fetchCalendar().then((result) => {
      if (live) setCalendar(result);
    });
    return () => {
      live = false;
    };
  }, []);

  const copy = PARENT_COPY.calendar;

  return (
    <section className={`${PAGE_GUTTER} py-10 sm:py-14`}>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.1] tracking-tight">{copy.heading}</h1>
      <p className="mt-3 text-muted text-[18px] leading-[1.6] max-w-[70ch]">{copy.intro}</p>

      {calendar === null ? (
        <p role="status" aria-live="polite" className="mt-10 text-muted text-[18px]">
          {PARENT_COPY.loading}
        </p>
      ) : !calendar.ok ? (
        <div className="mt-10 max-w-[720px]">
          <h2 className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">{PARENT_COPY.failed.heading}</h2>
          {/* The endpoint's own words, unrewritten. */}
          <p className="mt-3 text-muted text-[18px] leading-[1.6]">{calendar.error}</p>
        </div>
      ) : (
        <Days calendar={calendar.value} />
      )}
    </section>
  );
}

function Days({ calendar }: { calendar: Calendar }) {
  const copy = PARENT_COPY.calendar;
  const soon = familyComingUp(calendar);
  const months = familyMonths(calendar);
  return (
    <div className="mt-10 grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-16 2xl:grid-cols-[minmax(0,1fr)_400px] 2xl:gap-24">
      <div className="flex min-w-0 flex-col gap-12">
        <section aria-labelledby="family-soon">
          <div className="flex flex-wrap items-baseline gap-x-4">
            <h2 id="family-soon" className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">
              {copy.comingUp}
            </h2>
            <p className="text-muted text-[15px]">{copy.comingUpHint}</p>
          </div>
          {soon.length > 0 ? (
            <ul className="mt-4 flex flex-col divide-y divide-border rounded-md border border-border bg-surface px-5">
              {soon.map((d) => (
                <DayLine key={d.id} day={d} />
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-muted text-[18px] leading-[1.6]">{copy.nothingSoon}</p>
          )}
        </section>

        <section aria-labelledby="family-months">
          <h2 id="family-months" className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">
            {copy.months}
          </h2>
          {months.length > 0 ? (
            <div className="mt-4 flex flex-col divide-y divide-border rounded-md border border-border bg-surface">
              {months.map((m) => (
                <section key={m.key} aria-labelledby={`family-month-${m.key}`} className="px-5 py-4">
                  <h3 id={`family-month-${m.key}`} className="font-heading font-semibold text-text text-[20px] leading-[1.3]">
                    {m.label}
                  </h3>
                  <ul className="mt-2 flex flex-col divide-y divide-border">
                    {m.days.map((d) => (
                      <DayLine key={d.id} day={d} />
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          ) : (
            <p className="mt-3 text-muted text-[18px] leading-[1.6]">{copy.nothing}</p>
          )}
        </section>
      </div>

      <aside aria-label={copy.heading} className="flex flex-col gap-3">
        <p className="text-text text-[18px] leading-[1.5]">{copy.week}</p>
        {saturdayLines(calendar).map((line) => (
          <p key={line} className="text-text text-[18px] leading-[1.5]">
            {line}
          </p>
        ))}
      </aside>
    </div>
  );
}

/** One day: its name, then its kind, its dates and, for a family of several, whose; a day gone by is quieter. */
function DayLine({ day }: { day: FamilyDayView }) {
  return (
    <li className="py-3">
      <p className={`text-[18px] font-medium leading-[1.4] ${day.past ? "text-muted" : "text-text"}`}>{day.name}</p>
      <p className="text-muted text-[15px] leading-[1.5]">
        {day.facts.map((f, i) => (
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
    </li>
  );
}
