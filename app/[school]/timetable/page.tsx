import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import MoveOn from "@/components/app/MoveOn";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { dayInWords } from "@/lib/school/dates";
import { DEFAULT_TERMS } from "@/lib/terms";
import { changeDay, standingFrom } from "@/lib/timetable/week";
import { schoolWords } from "../admin/school-words";
import { readSectionsWithLabels, readSessions } from "../admin/structure-reads";
import { todayInIndia } from "../admin/subjects/logic";
import { readGroupSections } from "../admin/teaching/read";
import { timetableCopy } from "../admin/timetable/copy";
import { readLessons, readPeriods, readSaturdayRows, readSessionDates } from "../admin/timetable/read";
import UploadWeek from "../admin/timetable/UploadWeek";
import { sectionsByClass } from "../admin/timetable/week-summary";
import { timetablePlace } from "./holder";

/**
 * The Timetable in Charge's own Timetable page (docs/timetable.md, "Who
 * enters the week"; audit F-250, the name Harsh's of 8 December 2026): the
 * school's current session (or the one ?session= names), each Section of
 * their Classes leading to its week, and Upload from Excel for those
 * Sections. The bell times and rooms are the admin's, set in School set-up,
 * where the admin is sent. Reached from "Timetable" in the side menu, which
 * only whoever holds the job sees (app/[school]/menu-reach.ts); anyone else
 * on the staff is told who enters the weeks.
 */
export const metadata: Metadata = { title: `${timetableCopy(DEFAULT_TERMS).title} — Rahat` };

const H1 = "font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight";
const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";
const CARD = "flex flex-col rounded-md border border-border bg-surface px-4 py-3 hover:border-edge transition-colors";

export default async function HolderTimetablePage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ session?: string | string[] }>;
}) {
  const { school } = await params;
  const { session: asked } = await searchParams;
  const place = await timetablePlace(school);
  if (!place) notFound();
  if (place.kind === "admin") return <MoveOn href={`/${place.actor.slug}/admin/timetable`} />;
  const { actor } = place;
  const { terms } = await schoolWords(actor.schoolId);
  const copy = timetableCopy(terms);
  const h = copy.holder;

  if (place.kind === "neither") {
    return (
      <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
        <h1 className={H1}>{copy.title}</h1>
        <h2 className="mt-8 text-[20px] font-semibold text-text">{h.notYours.heading}</h2>
        <p className={`mt-2 text-[18px] leading-[1.55] text-muted ${PROSE}`}>{h.notYours.body}</p>
      </div>
    );
  }

  const { supabase, schoolId } = actor;
  // The current session, the weeks of the year the school is in, or the one
  // a Section's week sends back to (?session=), such as next year's.
  const { shown } = await readSessions(supabase, schoolId, asked);
  if (!shown) {
    return (
      <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
        <h1 className={H1}>{copy.title}</h1>
        <p className={`mt-4 text-[18px] leading-[1.55] text-muted ${PROSE}`}>{h.intro}</p>
        <p className="mt-10 text-[15px] leading-[1.55] text-muted">{h.noSession}</p>
      </div>
    );
  }

  const [periods, dates, sections, groupSections, saturdayRows] = await Promise.all([
    readPeriods(supabase, schoolId, shown.id),
    readSessionDates(supabase, schoolId, shown.id),
    readSectionsWithLabels(supabase, schoolId, shown.id),
    readGroupSections(supabase, schoolId, shown.id),
    readSaturdayRows(supabase, schoolId, shown.id),
  ]);
  // The week as a change made today would find it, as on School set-up's page.
  const today = todayInIndia();
  const day = dates ? (changeDay(today, dates) ?? dates.endsOn) : today;
  const lessons = standingFrom(await readLessons(supabase, schoolId, shown.id, day), day);
  const byClass = sectionsByClass({ sections, groupSections, lessons, periods: periods.length, saturdayRows, only: place.sections });

  const w = copy.week;
  const when = !dates
    ? null
    : today > dates.endsOn
      ? w.ended(shown.name)
      : today < dates.startsOn
        ? w.fromStart(dayInWords(dates.startsOn) ?? dates.startsOn)
        : w.fromToday;

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <h1 className={H1}>{copy.title}</h1>
      <p className={`mt-4 text-[18px] leading-[1.55] text-muted ${PROSE}`}>{h.intro}</p>
      <p className="mt-8 text-[15px] text-muted">{shown.name}</p>

      <section aria-labelledby="week-heading" className="mt-10">
        <h2 id="week-heading" className={H2}>
          {w.sectionsHeading}
        </h2>
        {when ? <p className={`mt-3 text-[15px] leading-[1.55] text-muted ${PROSE}`}>{when}</p> : null}
        {periods.length === 0 ? (
          <p className="mt-6 text-[15px] text-muted">{h.noPeriods}</p>
        ) : byClass.length === 0 ? (
          <p className="mt-6 text-[15px] text-muted">{h.noSections(shown.name)}</p>
        ) : (
          <div className="mt-6 flex flex-col gap-5">
            {byClass.map((klass) => (
              <div key={klass.id}>
                <p className="text-[15px] font-medium text-text">{klass.name}</p>
                <ul
                  aria-label={`${klass.name}: ${w.sectionsLabel(shown.name)}`}
                  className="mt-2 grid grid-cols-[repeat(auto-fill,minmax(min(100%,13rem),1fr))] gap-2"
                >
                  {klass.sections.map((s) => (
                    <li key={s.id}>
                      <Link href={`/${actor.slug}/timetable/sections/${s.id}`} className={CARD}>
                        <span className="text-[15px] font-medium text-text">{s.label}</span>
                        <span className="text-[15px] text-muted">{w.filled(s.filled, s.total)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
        {periods.length > 0 && byClass.length > 0 && dates && changeDay(today, dates) ? (
          <UploadWeek school={actor.slug} sessionId={shown.id} terms={terms} />
        ) : null}
      </section>
    </div>
  );
}
