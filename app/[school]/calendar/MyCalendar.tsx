/**
 * My calendar, the first tab of the staff Calendar page (the owner, 6
 * November 2026; the My calendar plan, pull request 1, drawn as the plan's
 * mock-up): the person's own week or month inside Rahat, from what Rahat
 * already keeps (lib/my-calendar/build.ts, read in ./my-calendar-reads.ts).
 *
 * A week is seven columns, Monday to Sunday: across the top what lasts all
 * day, then the hours with the reminders and the tasks Rahat runs at their
 * time. A month is its whole weeks, each day with up to three items in one
 * line and "2 more", which opens that week. A closed day is shaded, and
 * today is marked in words as well. Each item opens a card over the
 * calendar (./EntryButton.tsx). Today, the arrows and Week or Month are
 * plain links, so the address keeps the view and the day (#252: Next.js
 * 15.5's Link stalls on long pages).
 *
 * "+ New" adds a meeting or class (its own page) or a reminder (a small
 * form over the calendar), ./NewButton.tsx; the plan, pull request 3. A
 * day of the months beside the one shown carries its month's name ("26
 * Oct"), so it never reads as the month's own (#642).
 */

import { ChevronLeft, ChevronRight } from "lucide-react";
import { todayInIndia } from "@/lib/attendance/register";
import { dateWords } from "@/lib/agent/schedule";
import { hasOwn, hourWords, monthDayWords, myCalendarDays, readOn, readView, shortDay, shownRange, weekHours, type ShownDay, type ShownRange } from "@/lib/my-calendar/build";
import { MY_CALENDAR_WORDS as W } from "@/lib/my-calendar/words";
import type { StaffActor } from "@/lib/school/staff-actor";
import EntryButton from "./EntryButton";
import { readMyCalendar } from "./my-calendar-reads";
import NewButton from "./NewButton";

const FOCUS = "focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";
const PLAIN = `inline-flex min-h-[44px] items-center justify-center rounded-md border border-edge bg-bg px-4 text-[15px] font-medium text-text hover:border-muted ${FOCUS}`;

/** How many items a day of the month shows before "2 more". */
const MONTH_SHOWN = 3;

function hrefFor(school: string, view: "week" | "month", on: string): string {
  return `/${school}/calendar?${view === "month" ? "view=month&" : ""}on=${on}`;
}

function Toolbar({ school, range, today }: { school: string; range: ShownRange; today: string }) {
  const { view } = range;
  const pill = (v: "week" | "month") =>
    v === view
      ? "inline-flex min-h-[44px] items-center px-4 text-[15px] font-medium bg-text text-bg"
      : `inline-flex min-h-[44px] items-center px-4 text-[15px] font-medium text-text hover:bg-text/[0.06] ${FOCUS}`;
  return (
    <div className="mt-8 flex flex-wrap items-center gap-3">
      <NewButton school={school} day={range.on} today={today} />
      <a href={hrefFor(school, view, today)} className={PLAIN}>
        {W.today}
      </a>
      <a href={hrefFor(school, view, range.previous)} aria-label={W.previous[view]} className={`${PLAIN} px-3`}>
        <ChevronLeft aria-hidden="true" className="size-5" />
      </a>
      <a href={hrefFor(school, view, range.next)} aria-label={W.next[view]} className={`${PLAIN} px-3`}>
        <ChevronRight aria-hidden="true" className="size-5" />
      </a>
      <h2 className="ml-1 font-heading text-[22px] font-semibold leading-[1.3] text-text">{range.label}</h2>
      <nav aria-label={W.view.label} className="ml-auto">
        <ul className="flex overflow-hidden rounded-md border border-edge">
          {(["week", "month"] as const).map((v) => (
            <li key={v}>
              {v === view ? (
                <span aria-current="true" className={pill(v)}>
                  {W.view[v]}
                </span>
              ) : (
                <a href={hrefFor(school, v, range.on)} className={pill(v)}>
                  {W.view[v]}
                </a>
              )}
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

/** A column's head: "Thu 12", with "today" in words beside today's. */
function DayHead({ day }: { day: ShownDay }) {
  return (
    <div className={`border-l border-border px-2 py-2 ${day.closed ? "bg-text/[0.04]" : ""}`}>
      <p className="text-[15px] leading-[1.4] text-text">
        <span className={day.today ? "rounded-full bg-current-page px-2 py-0.5 font-medium" : "font-medium"}>{shortDay(day.day)}</span>
        {day.today ? <span className="ml-1.5 text-muted">{W.todayMark}</span> : null}
      </p>
      <p className="sr-only">{dateWords(day.day)}</p>
    </div>
  );
}

function Week({ school, days }: { school: string; days: ShownDay[] }) {
  const hours = weekHours(days);
  const cell = (day: ShownDay) => `min-w-0 border-l border-t border-border p-1.5 ${day.closed ? "bg-text/[0.04]" : ""}`;
  return (
    <div className="mt-6 overflow-x-auto">
      <div className="grid min-w-[60rem] grid-cols-[4.5rem_repeat(7,minmax(0,1fr))] rounded-md border border-border border-l-0">
        <div aria-hidden="true" />
        {days.map((d) => (
          <DayHead key={d.day} day={d} />
        ))}

        <div className="border-t border-border px-2 py-2 text-[15px] text-muted">{W.allDay}</div>
        {days.map((d) => (
          <ul key={d.day} aria-label={`${W.allDay}, ${dateWords(d.day)}`} className={`${cell(d)} flex flex-col gap-1.5`}>
            {d.allDay.map((e) => (
              <li key={e.key}>
                <EntryButton school={school} entry={e} look="week" />
              </li>
            ))}
          </ul>
        ))}

        {hours.map((h) => (
          <div key={h} className="contents">
            <div className="border-t border-border px-2 py-1.5 text-[15px] text-muted">{hourWords(h)}</div>
            {days.map((d) => {
              const here = d.timed.filter((e) => Number(e.at!.slice(0, 2)) === h);
              return (
                <ul key={d.day} aria-label={`${hourWords(h)}, ${dateWords(d.day)}`} className={`${cell(d)} flex min-h-[3.25rem] flex-col gap-1.5`}>
                  {here.map((e) => (
                    <li key={e.key}>
                      <EntryButton school={school} entry={e} look="week" />
                    </li>
                  ))}
                </ul>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

function Month({ school, days }: { school: string; days: ShownDay[] }) {
  return (
    <div className="mt-6 overflow-x-auto">
      <div className="grid min-w-[60rem] grid-cols-7 rounded-md border border-border border-l-0">
        {WEEKDAYS.map((w) => (
          <p key={w} className="border-l border-border px-2 py-2 text-[15px] font-medium text-muted">
            {w}
          </p>
        ))}
        {days.map((d) => {
          const all = [...d.allDay, ...d.timed];
          const shown = all.slice(0, MONTH_SHOWN);
          const more = all.length - shown.length;
          return (
            <div key={d.day} className={`min-h-[9rem] min-w-0 border-l border-t border-border p-1.5 ${d.closed ? "bg-text/[0.04]" : ""}`}>
              <p className="flex items-center gap-1.5 px-1 text-[15px] leading-[1.4]">
                <a
                  href={hrefFor(school, "week", d.day)}
                  aria-label={dateWords(d.day)}
                  className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full px-1 font-medium underline-offset-4 hover:underline ${
                    d.today ? "bg-current-page text-text" : d.inMonth ? "text-text" : "text-muted"
                  } ${FOCUS}`}
                >
                  {d.inMonth ? Number(d.day.slice(8)) : monthDayWords(d.day)}
                </a>
                {d.today ? <span className="text-muted">{W.todayMark}</span> : null}
              </p>
              {shown.length > 0 ? (
                <ul className="mt-1 flex flex-col gap-1">
                  {shown.map((e) => (
                    <li key={e.key}>
                      <EntryButton school={school} entry={e} look="month" />
                    </li>
                  ))}
                </ul>
              ) : null}
              {more > 0 ? (
                <a href={hrefFor(school, "week", d.day)} aria-label={W.moreLabel(more, dateWords(d.day))} className={`mt-1 inline-flex min-h-[44px] items-center px-2 text-[15px] font-medium text-primary underline underline-offset-4 hover:text-primary-hover ${FOCUS}`}>
                  {W.more(more)}
                </a>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default async function MyCalendar({
  school,
  actor,
  view: askedView,
  on: askedOn,
}: {
  school: string;
  actor: StaffActor;
  view: string | string[] | undefined;
  on: string | string[] | undefined;
}) {
  const now = new Date();
  const today = todayInIndia(now);
  const range = shownRange(readView(askedView), readOn(askedOn, today));
  const facts = await readMyCalendar(school, actor, today, now);
  const days = myCalendarDays(range, facts);
  return (
    <section aria-label={range.label}>
      <Toolbar school={school} range={range} today={today} />
      {range.view === "week" ? <Week school={school} days={days} /> : <Month school={school} days={days} />}
      {hasOwn(days) ? null : <p className="mt-4 text-[18px] leading-[1.55] text-text">{W.nothing[range.view]}</p>}
      <p className="mt-4 max-w-[70ch] text-[15px] leading-[1.55] text-muted">{W.legend}</p>
    </section>
  );
}
