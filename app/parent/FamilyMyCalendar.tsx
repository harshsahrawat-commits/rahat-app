"use client";

import { useCallback, useEffect, useState } from "react";
import { CalendarMonth, CalendarToolbar, CalendarWeek, type HrefFor } from "@/components/app/CalendarGrid";
import { familyHasOwn, type FamilyEntry } from "@/lib/my-calendar/family";
import { FAMILY_CALENDAR_WORDS as F } from "@/lib/my-calendar/words";
import FamilyEntryButton from "./FamilyEntryButton";
import { useParentLists } from "./ParentLists";
import { PARENT_COPY } from "./copy";
import { fetchMyCalendar, type FamilyMyCalendar as Calendar } from "./parent-api";
import type { Loaded } from "./parent-view";

/**
 * My calendar, for a parent: the first tab of the parent's Calendar page
 * (the My calendar plan, pull request 4; the owner's answers of 7 November
 * 2026). One week or month for the whole family, with each child's school
 * days, the notices with a deadline still waiting for them, and the meetings
 * and classes a member of staff invited a child to, each naming the child,
 * with Join and "I can't come" in its card (./FamilyEntryButton.tsx).
 * Everything arrives through GET /api/parent/my-calendar, like every other
 * parent page; the grid is the staff calendar's own
 * (components/app/CalendarGrid.tsx), so a day looks the same on both sides.
 * The address keeps the view and the day (?view=month&on=2026-11-12).
 * "Can't come", or taking it back, reads the calendar again and the family's
 * lists too, so the bar of a meeting on now leaves at once (#661).
 */
const hrefFor: HrefFor = (view, on) => `/parent/calendar?${view === "month" ? "view=month&" : ""}on=${on}`;

export default function FamilyMyCalendar({ view, on }: { view: string; on: string }) {
  const [calendar, setCalendar] = useState<Loaded<Calendar> | null>(null);
  const { reread } = useParentLists();

  const read = useCallback(async () => {
    const result = await fetchMyCalendar(view, on);
    setCalendar(result);
  }, [view, on]);

  useEffect(() => {
    let live = true;
    void fetchMyCalendar(view, on).then((result) => {
      if (live) setCalendar(result);
    });
    return () => {
      live = false;
    };
  }, [view, on]);

  if (calendar === null) {
    return (
      <p role="status" aria-live="polite" className="mt-10 text-muted text-[18px]">
        {PARENT_COPY.loading}
      </p>
    );
  }
  if (!calendar.ok) {
    return (
      <div className="mt-10 max-w-[720px]">
        <h2 className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">{PARENT_COPY.failed.heading}</h2>
        {/* The endpoint's own words, unrewritten. */}
        <p className="mt-3 text-muted text-[18px] leading-[1.6]">{calendar.error}</p>
      </div>
    );
  }

  const { range, days, today } = calendar.value;
  const entry = (look: "week" | "month") =>
    function drawEntry(e: FamilyEntry) {
      return (
        <FamilyEntryButton
          entry={e}
          look={look}
          onChanged={() => {
            void read();
            reread();
          }}
        />
      );
    };
  return (
    <section aria-label={range.label}>
      <CalendarToolbar range={range} today={today} hrefFor={hrefFor} />
      {range.view === "week" ? <CalendarWeek days={days} entry={entry("week")} /> : <CalendarMonth days={days} hrefFor={hrefFor} entry={entry("month")} />}
      {familyHasOwn(days) ? null : <p className="mt-4 text-[18px] leading-[1.55] text-text">{F.nothing[range.view]}</p>}
      <p className="mt-4 max-w-[70ch] text-[15px] leading-[1.55] text-muted">{F.legend}</p>
    </section>
  );
}
