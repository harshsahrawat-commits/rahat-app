/**
 * The Cover page (docs/timetable.md, "The Substitution page"), for whoever arranges
 * cover: the Substitution in Charge of some Classes, or the principal for any
 * Class without one (sections_i_arrange(); the owner's decision 3a of 15
 * November 2026), and the admin for every Section (the owner, 13 December 2026). A strip of days, today and the next 14, each with how many
 * teachers in the person's Sections are away; then the day chosen (?on=,
 * today by default): who is away, their lessons there, Rahat's suggestion for
 * each, and Confirm. "Mark a teacher absent" sits above, for when a teacher
 * tells the person instead of Rahat. Below, the lessons of any teacher whose
 * last day has passed that nobody has taken over, each with a substitute to
 * choose for the day (./CoverDay.tsx; L6b, #1106).
 *
 * Reached from "Cover" in the side menu (app/[school]/menu-reach.ts), from
 * "Arrange cover" in "Waiting for you" and from the link under it on the home
 * page. Anyone else on the staff is told who arranges cover here.
 */

import Link from "next/link";
import { isAdminRole } from "@/lib/roles";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { addDays } from "@/lib/calendar/days";
import { todayInIndia } from "@/lib/attendance/register";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { staffForPage } from "@/lib/school/staff-actor";
import { DEFAULT_TERMS } from "@/lib/terms";
import { isIsoDay } from "@/lib/timetable/cover-day";
import { schoolWords } from "../admin/school-words";
import { schoolCalendars } from "../calendar-reads";
import AbsenceForm from "./AbsenceForm";
import CoverDay from "./CoverDay";
import { coverCopy, dayNamed, dayShort } from "./copy";
import { COVER_AHEAD, readCoverPage, type CoverDayPill } from "./read";
import { CoverVoice, VoiceLine } from "./voice";

export const metadata: Metadata = { title: `${coverCopy(DEFAULT_TERMS).title} — Rahat` };

const H1 = "font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight";
const FOCUS = "focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";

/** The day the address asks for, kept to today and the next 14 days. */
function dayOf(on: string | string[] | undefined, today: string): string {
  const asked = isIsoDay(on) ? on : today;
  return asked < today || asked > addDays(today, COVER_AHEAD) ? today : asked;
}

function Days({ school, days, day, today, copy }: { school: string; days: CoverDayPill[]; day: string; today: string; copy: ReturnType<typeof coverCopy> }) {
  return (
    <nav aria-label={copy.days.label} className="mt-8">
      <ul className="flex flex-wrap gap-2">
        {days.map((d) => {
          const name = d.day === today ? copy.days.today : d.day === addDays(today, 1) ? copy.days.tomorrow : dayShort(d.day);
          const shown = d.day === day;
          return (
            <li key={d.day}>
              <a
                href={d.day === today ? `/${school}/cover` : `/${school}/cover?on=${d.day}`}
                aria-current={shown ? "date" : undefined}
                aria-label={`${dayNamed(d.day)}${d.away > 0 ? `, ${copy.days.away(d.away)}` : ""}`}
                className={`inline-flex min-h-[44px] flex-col justify-center rounded-md border px-3 py-1.5 text-[15px] leading-tight ${
                  shown ? "border-text bg-text text-bg" : "border-edge bg-bg text-text hover:border-muted"
                } ${FOCUS}`}
              >
                <span className="font-medium">{name}</span>
                <span className={shown ? "text-bg/85" : "text-muted"}>{d.away > 0 ? copy.days.away(d.away) : " "}</span>
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export default async function CoverPage({ params, searchParams }: { params: Promise<{ school: string }>; searchParams: Promise<{ on?: string | string[] }> }) {
  const { school } = await params;
  const { on } = await searchParams;
  const actor = await staffForPage(school);
  if (!actor) notFound();
  // One reading of the server's clock: today, and the moment the forms work today out from again (#919).
  const drawnAt = Date.now();
  const today = todayInIndia(new Date(drawnAt));
  const day = dayOf(on, today);
  const [{ terms }, calendars] = await Promise.all([schoolWords(actor.schoolId), schoolCalendars(actor.schoolId)]);
  const copy = coverCopy(terms);
  const page = await readCoverPage(actor, day, today, calendars);

  if (page.kind === "not_yours") {
    return (
      <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
        <h1 className={H1}>{copy.title}</h1>
        <h2 className="mt-8 text-[20px] font-semibold text-text">{isAdminRole(actor.role) ? copy.notYours.adminHeading : copy.notYours.heading}</h2>
        {isAdminRole(actor.role) ? (
          <p className={`mt-2 text-[18px] leading-[1.55] text-muted ${PROSE}`}>
            {copy.notYours.adminBody} {copy.notYours.adminChange.before}
            <Link href={`/${school}/admin/classes`} className="text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted">
              {copy.notYours.adminChange.link}
            </Link>
            {copy.notYours.adminChange.after}
          </p>
        ) : (
          <p className={`mt-2 text-[18px] leading-[1.55] text-muted ${PROSE}`}>{copy.notYours.body}</p>
        )}
      </div>
    );
  }

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <h1 className={H1}>{copy.title}</h1>
      <p className={`mt-3 text-[18px] leading-[1.55] text-muted ${PROSE}`}>{copy.intro}</p>
      <Days school={school} days={page.days} day={day} today={today} copy={copy} />

      {page.kind === "no_session" ? (
        <p className="mt-8 text-[18px] text-text">{copy.noSession}</p>
      ) : (
        <CoverVoice key={day}>
          <details className="mt-8">
            <summary className="inline-flex min-h-[44px] cursor-pointer items-center text-[16px] font-medium text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary">
              {copy.mark.heading}
            </summary>
            <div className="mt-1 max-w-[48rem]">
              <p className={`text-[15px] leading-[1.55] text-muted ${PROSE}`}>{copy.mark.hint}</p>
              <AbsenceForm id="mark" mode="mark" slug={school} terms={terms} today={today} drawnAt={drawnAt} firstDay={day} periods={page.periods} teachers={page.markable} />
            </div>
          </details>

          <h2 className="mt-10 font-heading text-[26px] font-semibold text-text">{copy.awayOn(dayNamed(day))}</h2>
          {/* Where Call off and Cancel absence speak, since the row or card they were in goes (#856). */}
          <VoiceLine className="mt-3" />
          {page.periods.length === 0 ? (
            <p className="mt-3 text-[18px] text-text">{copy.noPeriods}</p>
          ) : (
            <>
              {/* Nobody away still shows when only a leaver's lessons need someone (L6b). */}
              {page.teachers.every((t) => t.leftOn) ? <p className="mt-3 text-[18px] text-text">{copy.nobody(dayNamed(day))}</p> : null}
              {page.teachers.length > 0 ? (
                <CoverDay
                  slug={school}
                  terms={terms}
                  day={day}
                  today={today}
                  periods={page.periods}
                  teachers={page.teachers}
                  names={page.names}
                  labels={page.labels}
                  mayEndLeaveOf={page.mayEndLeaveOf}
                />
              ) : null}
            </>
          )}
        </CoverVoice>
      )}
    </div>
  );
}
