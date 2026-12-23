/**
 * The week and month grid of My calendar, shared by the staff Calendar page
 * (app/[school]/calendar/MyCalendar.tsx) and the parent's
 * (app/parent/FamilyMyCalendar.tsx), so both draw a day the same way. It
 * holds no state and reads nothing: the page gives it the days, the address
 * of a view and day (hrefFor), and how to draw one item (entry), which opens
 * that side's own card.
 *
 * A week is seven columns, Monday to Sunday: across the top what lasts all
 * day, then the hours with what has a time. A month is its whole weeks, each
 * day with up to three items and "2 more", which opens that week. A closed
 * day is shaded, and today is marked in words as well. A week too wide for the
 * page scrolls sideways: its days are never narrower than a word such as
 * "Mathematics," in an entry (#1668). Today, the arrows and
 * Week or Month are plain links, so the address keeps the view and the day
 * (#252: Next.js 15.5's Link stalls on long pages). A day of the months
 * beside the one shown carries its month's name ("26 Oct"), so it never reads
 * as the month's own (#642).
 */

import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { dateWords } from "@/lib/agent/schedule";
import { hourWords, monthDayWords, shortDay, weekHours, type CalendarView, type ShownRange } from "@/lib/my-calendar/build";
import { MY_CALENDAR_WORDS as W } from "@/lib/my-calendar/words";

const FOCUS = "focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";
const PLAIN = `inline-flex min-h-[44px] items-center justify-center rounded-md border border-edge bg-bg px-4 text-[15px] font-medium text-text hover:border-muted ${FOCUS}`;

/** How many items a day of the month shows before "2 more". */
const MONTH_SHOWN = 3;

/** One day as the grid draws it; each side's items carry at least a key and a time ("HH:MM", or null for all day). */
export type GridDay<E extends { key: string; at: string | null }> = {
  day: string;
  today: boolean;
  inMonth: boolean;
  closed: boolean;
  allDay: E[];
  timed: E[];
};

export type HrefFor = (view: CalendarView, on: string) => string;

export function CalendarToolbar({ range, today, hrefFor, first }: { range: ShownRange; today: string; hrefFor: HrefFor; first?: ReactNode }) {
  const { view } = range;
  const pill = (v: CalendarView) =>
    v === view
      ? "inline-flex min-h-[44px] items-center px-4 text-[15px] font-medium bg-text text-bg"
      : `inline-flex min-h-[44px] items-center px-4 text-[15px] font-medium text-text hover:bg-text/[0.06] ${FOCUS}`;
  return (
    <div className="mt-8 flex flex-wrap items-center gap-3">
      {first}
      <a href={hrefFor(view, today)} className={PLAIN}>
        {W.today}
      </a>
      <a href={hrefFor(view, range.previous)} aria-label={W.previous[view]} className={`${PLAIN} px-3`}>
        <ChevronLeft aria-hidden="true" className="size-5" />
      </a>
      <a href={hrefFor(view, range.next)} aria-label={W.next[view]} className={`${PLAIN} px-3`}>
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
                <a href={hrefFor(v, range.on)} className={pill(v)}>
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
function DayHead({ day }: { day: GridDay<{ key: string; at: string | null }> }) {
  return (
    <div className={`border-l border-border px-2 py-2 ${day.closed ? "bg-text/[0.04]" : ""}`}>
      <p className="text-[15px] leading-[1.4] text-text">
        <span className={day.today ? "whitespace-nowrap rounded-full bg-current-page px-2 py-0.5 font-medium" : "font-medium"}>{shortDay(day.day)}</span>
        {day.today ? <span className="ml-1.5 text-muted">{W.todayMark}</span> : null}
      </p>
      <p className="sr-only">{dateWords(day.day)}</p>
    </div>
  );
}

export function CalendarWeek<E extends { key: string; at: string | null }>({ days, entry }: { days: GridDay<E>[]; entry: (e: E) => ReactNode }) {
  const hours = weekHours(days);
  const cell = (day: GridDay<E>) => `min-w-0 border-l border-t border-border p-1.5 ${day.closed ? "bg-text/[0.04]" : ""}`;
  return (
    <div className="mt-6 overflow-x-auto">
      <div className="grid min-w-[64rem] grid-cols-[4.5rem_repeat(7,minmax(0,1fr))] rounded-md border border-border border-l-0">
        <div aria-hidden="true" />
        {days.map((d) => (
          <DayHead key={d.day} day={d} />
        ))}

        <div className="border-t border-border px-2 py-2 text-[15px] text-muted">{W.allDay}</div>
        {days.map((d) => (
          <ul key={d.day} aria-label={`${W.allDay}, ${dateWords(d.day)}`} className={`${cell(d)} flex flex-col gap-1.5`}>
            {d.allDay.map((e) => (
              <li key={e.key}>{entry(e)}</li>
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
                    <li key={e.key}>{entry(e)}</li>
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

export function CalendarMonth<E extends { key: string; at: string | null }>({
  days,
  hrefFor,
  entry,
}: {
  days: GridDay<E>[];
  hrefFor: HrefFor;
  entry: (e: E) => ReactNode;
}) {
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
                  href={hrefFor("week", d.day)}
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
                    <li key={e.key}>{entry(e)}</li>
                  ))}
                </ul>
              ) : null}
              {more > 0 ? (
                <a href={hrefFor("week", d.day)} aria-label={W.moreLabel(more, dateWords(d.day))} className={`mt-1 inline-flex min-h-[44px] items-center px-2 text-[15px] font-medium text-primary underline underline-offset-4 hover:text-primary-hover ${FOCUS}`}>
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
