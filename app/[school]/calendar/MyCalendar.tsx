/**
 * My calendar, the first tab of the staff Calendar page (the owner, 6
 * November 2026; the My calendar plan, pull request 1, drawn as the plan's
 * mock-up): the person's own week or month inside Rahat, from what Rahat
 * already keeps (lib/my-calendar/build.ts, read in ./my-calendar-reads.ts).
 *
 * The week and month grid is shared with the parent's calendar
 * (components/app/CalendarGrid.tsx); each item opens a card over the
 * calendar (./EntryButton.tsx). "+ New" adds a meeting or class (its own
 * page) or a reminder (a small form over the calendar), ./NewButton.tsx;
 * the plan, pull request 3.
 */

import { todayInIndia } from "@/lib/attendance/register";
import { CalendarMonth, CalendarToolbar, CalendarWeek, type HrefFor } from "@/components/app/CalendarGrid";
import { hasOwn, myCalendarDays, readOn, readView, shownRange, type CalendarEntry } from "@/lib/my-calendar/build";
import { MY_CALENDAR_WORDS as W } from "@/lib/my-calendar/words";
import type { StaffActor } from "@/lib/school/staff-actor";
import EntryButton from "./EntryButton";
import { readMyCalendar } from "./my-calendar-reads";
import NewButton from "./NewButton";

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
  const facts = await readMyCalendar(school, actor, today, now, range);
  const days = myCalendarDays(range, facts);
  const hrefFor: HrefFor = (view, on) => `/${school}/calendar?${view === "month" ? "view=month&" : ""}on=${on}`;
  const entry = (look: "week" | "month") =>
    function drawEntry(e: CalendarEntry) {
      return <EntryButton school={school} entry={e} look={look} />;
    };
  return (
    <section aria-label={range.label}>
      <CalendarToolbar range={range} today={today} hrefFor={hrefFor} first={<NewButton school={school} day={range.on} today={today} view={range.view} />} />
      {range.view === "week" ? <CalendarWeek days={days} entry={entry("week")} /> : <CalendarMonth days={days} hrefFor={hrefFor} entry={entry("month")} />}
      {hasOwn(days) ? null : <p className="mt-4 text-[18px] leading-[1.55] text-text">{W.nothing[range.view]}</p>}
      <p className="mt-4 max-w-[70ch] text-[15px] leading-[1.55] text-muted">{W.legend}</p>
    </section>
  );
}
