/**
 * The principal's "Substitutions this month" page (docs/timetable.md, "Substitutions this
 * month"; the owner's decision 8a of 15 November 2026: Rahat counts covers
 * per teacher each month for the principal, and pay stays outside Rahat).
 * From "See each teacher's covers" on the home page's tile: how many covers
 * the month has, and a row per teacher with a cover in it, the most first,
 * with how many they taught and how many they sat with the class. Never the
 * covers one by one: the principal sees the school as numbers.
 *
 * `?m=2026-10` opens another month (from 2000 on); Other months steps back,
 * and forward up to the month of the last day cover can be arranged for.
 *
 * Only for the principal as the database knows them (schools_i_principal())
 * and the admin, who sees every tile the principal sees and the page it opens
 * (Harsh, 13 December 2026); everyone else finds it not there. The [school]
 * layout above has already turned away anyone not of the school. A failed
 * read throws, so the page says it couldn't load rather than showing no
 * covers.
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { addDays } from "@/lib/calendar/days";
import { todayInIndia } from "@/lib/attendance/register";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { monthFromSlug, monthWords } from "@/lib/pay/payslip";
import { monthOf, previousMonth } from "@/lib/pay/salaries";
import { staffForPage } from "@/lib/school/staff-actor";
import { nextMonth } from "@/lib/timetable/cover-month";
import { schoolCalendars } from "../../calendar-reads";
import { COVER_MONTH_WORDS } from "../month-copy";
import { seesTheSchoolAtAGlance, readCoverMonth } from "../month-read";
import { COVER_AHEAD } from "../read";

const words = COVER_MONTH_WORDS.page;

const NUMBER = "py-3 pr-5 text-right tabular-nums";

type Search = Promise<{ m?: string | string[] }>;

/**
 * The month shown: the one `?m=2026-10` asks for, up to the month of the last
 * day cover can be arranged for (14 days ahead), else this month.
 */
function monthShown(m: string | string[] | undefined, today: string): { month: string; thisMonth: string; lastMonth: string } {
  const thisMonth = monthOf(today);
  const lastMonth = monthOf(addDays(today, COVER_AHEAD));
  const asked = typeof m === "string" ? monthFromSlug(m) : null;
  return { month: asked !== null && asked <= lastMonth ? asked : thisMonth, thisMonth, lastMonth };
}

export async function generateMetadata({ params, searchParams }: { params: Promise<{ school: string }>; searchParams: Search }): Promise<Metadata> {
  // The tab names the page only for who may open it, as the page itself decides (#880).
  const actor = await staffForPage((await params).school);
  if (!actor || !(await seesTheSchoolAtAGlance(actor))) return { title: "Page not found — Rahat" };
  const { month } = monthShown((await searchParams).m, todayInIndia());
  return { title: `${words.title(monthWords(month))} — Rahat` };
}

export default async function CoverMonthPage({ params, searchParams }: { params: Promise<{ school: string }>; searchParams: Search }) {
  const { school } = await params;
  const { m } = await searchParams;
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const [sees, calendars] = await Promise.all([seesTheSchoolAtAGlance(actor), schoolCalendars(actor.schoolId)]);
  if (!sees) notFound();

  const today = todayInIndia();
  const { month, thisMonth, lastMonth } = monthShown(m, today);
  const data = await readCoverMonth(actor, month, today, calendars);
  const label = monthWords(month);
  const past = month < thisMonth;
  const later = data.ahead > 0;
  const before = previousMonth(month);
  const after = nextMonth(month);

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <p>
        <a href={`/${school}`} className="text-[15px] text-muted underline underline-offset-4 decoration-muted/40 hover:text-text">
          ← {words.back}
        </a>
      </p>
      <h1 className="mt-3 font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{words.title(label)}</h1>
      <p className={`mt-3 text-[18px] leading-[1.55] text-muted ${PROSE}`}>{words.intro}</p>

      <nav aria-label={words.months} className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-[16px] font-medium">
        <a href={`/${school}/cover/month?m=${before.slice(0, 7)}`} className="inline-flex min-h-[44px] items-center text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary">
          {words.previous(monthWords(before))}
        </a>
        {after <= lastMonth ? (
          <a href={`/${school}/cover/month?m=${after.slice(0, 7)}`} className="inline-flex min-h-[44px] items-center text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary">
            {words.next(monthWords(after))}
          </a>
        ) : null}
      </nav>

      {data.covers === 0 ? (
        <p className={`mt-8 rounded-xl border border-border bg-surface p-5 text-[18px] leading-[1.5] text-text ${PROSE}`}>{words.none(label, past)}</p>
      ) : (
        <>
          <p className="mt-8 text-[18px] leading-[1.5] text-text tabular-nums">
            {words.summary(data.covers, data.teachers.length)}
            {later ? ` ${words.ahead(data.ahead)}` : ""}
          </p>
          <div className="mt-5 max-w-[72rem] overflow-x-auto rounded-xl border border-border bg-surface">
            <table className="w-full border-collapse text-[18px] leading-[1.45]">
              <caption className="sr-only">{words.caption(label)}</caption>
              <thead>
                <tr className="text-left text-[15px] text-muted">
                  <th scope="col" className="py-3 pl-5 pr-4 font-medium">
                    {words.teacher}
                  </th>
                  <th scope="col" className={`${NUMBER} font-medium`}>
                    {words.count}
                  </th>
                  <th scope="col" className={`${NUMBER} font-medium`}>
                    {words.substitute}
                  </th>
                  <th scope="col" className={`${NUMBER} font-medium`}>
                    {words.supervision}
                  </th>
                  {later ? (
                    <th scope="col" className={`${NUMBER} font-medium`}>
                      {words.later}
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {data.teachers.map((t) => (
                  <tr key={t.staffId} className="border-t border-border">
                    <th scope="row" className="py-3 pl-5 pr-4 text-left font-medium text-text">
                      {t.name || words.unnamed}
                    </th>
                    <td className={`${NUMBER} font-semibold text-text`}>{t.covers}</td>
                    <td className={`${NUMBER} text-text`}>{t.substitute}</td>
                    <td className={`${NUMBER} text-text`}>{t.covers - t.substitute}</td>
                    {later ? <td className={`${NUMBER} text-muted`}>{t.ahead}</td> : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={`mt-4 text-[15px] leading-[1.5] text-muted ${PROSE}`}>{words.others(label, past)}</p>
        </>
      )}
    </div>
  );
}
