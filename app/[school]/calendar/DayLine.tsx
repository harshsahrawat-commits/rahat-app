/**
 * One day of the school calendar in a list: its name, then its kind, dates
 * and Classes, and an exam week's "Marks due by". The School calendar's
 * months and "Coming up" list days with it, and so does a Section's "Coming
 * up" in Classes, so a day reads the same wherever staff meet it.
 */

import type { CalendarCopy } from "../admin/calendar/copy";
import type { DayView } from "../admin/calendar/view";

export default function DayLine({ day, copy }: { day: DayView; copy: CalendarCopy }) {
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
