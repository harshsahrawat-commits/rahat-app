/**
 * The safety net for a teacher who leaves (#1106), on the Substitution page
 * under those away: each teacher whose last day has passed, with her lessons
 * that day in the person's Sections that nobody has taken over, in the order
 * the day runs. It only shows them: a substitute is confirmed only for a
 * teacher who is away (confirm_cover()), so the page says the admin gives
 * each lesson to another teacher in the timetable, and that until then
 * someone has to take each class. On a day ahead whose last day has not
 * passed yet, it says the admin does that the day after it, since a change
 * in the timetable starts the day it is made. Read by leftOnDay() in
 * lib/timetable/cover-day.ts.
 */

import { addDays } from "@/lib/calendar/days";
import type { DayPeriod, LeftTeacher } from "@/lib/timetable/cover-day";
import { PROSE } from "@/lib/page-frame";
import { clockInWords } from "@/lib/timetable/times";
import { dayNamed, type CoverCopy } from "./copy";
import type { CoverLabels } from "./read";

type Props = {
  left: readonly LeftTeacher[];
  /** Today in India: a last day not passed yet is spoken of ahead. */
  today: string;
  periods: readonly DayPeriod[];
  names: Record<string, string>;
  labels: CoverLabels;
  copy: CoverCopy;
};

export default function LeftLessons({ left, today, periods, names, labels, copy }: Props) {
  const w = copy.left;
  const period = new Map(periods.map((p) => [p.id, p] as const));
  return (
    <section aria-labelledby="left-heading" className="mt-12">
      <h2 id="left-heading" className="font-heading text-[26px] font-semibold text-text">
        {w.heading}
      </h2>
      <p className={`mt-3 text-[16px] leading-[1.55] text-muted ${PROSE}`}>{w.hint}</p>
      <div className="mt-6 space-y-8">
        {left.map((t) => (
          <section key={t.staffId} aria-labelledby={`left-${t.staffId}`} className="rounded-xl border border-border bg-surface p-5">
            <h3 id={`left-${t.staffId}`} className="font-heading text-[22px] font-semibold leading-[1.25] text-text">
              {names[t.staffId] ?? ""}
            </h3>
            <p className="mt-2 text-[16px] leading-[1.45] text-text">{w.lastDay(dayNamed(t.leftOn), t.leftOn < today)}</p>
            {t.leftOn < today ? null : <p className="mt-1 text-[16px] leading-[1.45] text-muted">{w.notYet(dayNamed(addDays(t.leftOn, 1)))}</p>}
            <table className="mt-4 w-full border-collapse text-left">
              <caption className="sr-only">{w.tableLabel(names[t.staffId] ?? "")}</caption>
              <thead>
                <tr className="border-b border-border text-[14px] text-muted">
                  <th scope="col" className="w-[12rem] py-2 pr-4 font-medium">
                    {copy.table.period}
                  </th>
                  <th scope="col" className="w-[16rem] py-2 pr-4 font-medium">
                    {copy.table.lesson}
                  </th>
                  <th scope="col" className="py-2 font-medium">
                    {w.teacher}
                  </th>
                </tr>
              </thead>
              <tbody>
                {t.rows.map((r) => {
                  const p = period.get(r.periodId);
                  return (
                    <tr key={r.lessonId} className="border-b border-border align-top last:border-b-0">
                      <th scope="row" className="py-3 pr-4 text-left font-normal">
                        <span className="block text-[16px] font-medium text-text">{p?.name}</span>
                        {p ? <span className="block text-[14px] text-muted">{copy.times(clockInWords(p.startsAt), clockInWords(p.endsAt))}</span> : null}
                      </th>
                      <td className="py-3 pr-4">
                        <span className="block text-[16px] text-text">{labels.lessons[r.groupId] ?? ""}</span>
                        {r.roomId && labels.rooms[r.roomId] ? <span className="block text-[14px] text-muted">{labels.rooms[r.roomId]}</span> : null}
                      </td>
                      <td className="py-3">
                        <p className={`text-[16px] ${r.status === "over" ? "text-muted" : "font-medium text-text"}`}>{r.status === "over" ? copy.over : w.nobody}</p>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        ))}
      </div>
    </section>
  );
}
