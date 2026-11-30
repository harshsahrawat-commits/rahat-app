import type { Metadata } from "next";
import Link from "next/link";
import { PROSE } from "@/lib/page-frame";
import { dayInWords } from "@/lib/school/dates";
import { createClient } from "@/lib/supabase/server";
import { readSchoolSettings } from "@/lib/settings/read";
import { readData } from "@/lib/supabase/read-guard";
import { DEFAULT_TERMS } from "@/lib/terms";
import { changeDay, filledSlots, showsSaturday, standingFrom } from "@/lib/timetable/week";
import { ADMIN_COPY } from "../copy";
import { isAdminOf, requireAdminSchool } from "../guard";
import { schoolWords } from "../school-words";
import { readSectionsWithLabels, readSessions, readTeachableStaff } from "../structure-reads";
import { todayInIndia } from "../subjects/logic";
import { readGroupSections } from "../teaching/read";
import SessionSwitcher from "../ui/SessionSwitcher";
import { timetableCopy } from "./copy";
import {
  readAdminStaffIds,
  readLessons,
  readPeriods,
  readSaturdayRows,
  readSessionDates,
  readStaffNames,
  saturdaysOf,
} from "./read";
import TimetableManager from "./TimetableManager";
import UploadWeek from "./UploadWeek";
import CoverRules from "./CoverRules";

// School set-up › Timetable (docs/timetable.md): the bell times of the
// session shown (?session=, else the current one), in the order they ring,
// and the school's rooms, which every session shares; below them the week,
// each Section's leading to its grid and each teacher's to their load.
// Changes are made by the client components; this server page only reads.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ school: string }>;
}): Promise<Metadata> {
  const { school } = await params;
  return {
    title: (await isAdminOf(school)) ? ADMIN_COPY.titles.forArea(timetableCopy(DEFAULT_TERMS).title) : ADMIN_COPY.titles.refused,
  };
}

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";
const H3 = "font-heading font-semibold text-text text-[20px] leading-[1.3]";
const LINK = "text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted";
const CARD = "flex flex-col rounded-md border border-border bg-surface px-4 py-3 hover:border-edge transition-colors";

export default async function TimetablePage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ session?: string | string[] }>;
}) {
  const { school } = await params;
  const { session: asked } = await searchParams;
  const found = await requireAdminSchool(school);
  const { terms } = await schoolWords(found.id);
  const copy = timetableCopy(terms);
  const supabase = await createClient();
  const base = `/${found.slug}/admin`;

  const [sessions, roomsRes] = await Promise.all([
    readSessions(supabase, found.id, asked),
    supabase.from("rooms").select("id, name").eq("school_id", found.id).order("name"),
  ]);
  const shown = sessions.shown;
  const rooms = (readData(roomsRes) ?? []).map((r) => ({ id: r.id, name: r.name }));

  if (!shown) {
    return (
      <div>
        <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{copy.title}</h1>
        <p className={`mt-4 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{copy.intro}</p>
        <p className="mt-10 text-[15px] leading-[1.55] text-muted">
          {copy.noSession}{" "}
          <Link href={`${base}/session`} className={LINK}>
            {copy.noSessionLink}
          </Link>
        </p>
      </div>
    );
  }

  const [periods, dates, sections, groupSections, staff, names, admins, saturdayRows, settings] = await Promise.all([
    readPeriods(supabase, found.id, shown.id),
    readSessionDates(supabase, found.id, shown.id),
    readSectionsWithLabels(supabase, found.id, shown.id),
    readGroupSections(supabase, found.id, shown.id),
    readTeachableStaff(supabase, found.id),
    readStaffNames(supabase, found.id),
    readAdminStaffIds(supabase, found.id),
    readSaturdayRows(supabase, found.id, shown.id),
    readSchoolSettings(supabase, found.id),
  ]);

  // The week as a change made today would find it: the session's first day
  // before it starts, its last day once it has ended (to show how it stood).
  const today = todayInIndia();
  const day = dates ? (changeDay(today, dates) ?? dates.endsOn) : today;
  const lessons = standingFrom(await readLessons(supabase, found.id, shown.id, day), day);

  // Each Section's lessons: those of the groups that draw from it.
  const groupsOf = new Map<string, string[]>();
  for (const gs of groupSections) {
    const list = groupsOf.get(gs.section_id);
    if (list) list.push(gs.teaching_group_id);
    else groupsOf.set(gs.section_id, [gs.teaching_group_id]);
  }
  const byClass: { id: string; name: string; sections: { id: string; label: string; filled: number; total: number }[] }[] = [];
  for (const s of sections) {
    const groups = new Set(groupsOf.get(s.id) ?? []);
    const mine = lessons.filter((l) => groups.has(l.teaching_group_id));
    const days = showsSaturday(saturdaysOf(saturdayRows, s.classLevelId), mine) ? 6 : 5;
    const entry = { id: s.id, label: s.label, filled: filledSlots(mine), total: periods.length * days };
    const klass = byClass.at(-1);
    if (klass && klass.id === s.classLevelId) klass.sections.push(entry);
    else byClass.push({ id: s.classLevelId, name: s.className, sections: [entry] });
  }
  // Everyone who can teach, and anyone else who still has lessons this week
  // (a teacher whose last day is set but not yet reached), so no lesson's
  // teacher is missing from the loads.
  const teaching = new Map(staff.map((t) => [t.id, t.name] as const));
  for (const l of lessons) if (!teaching.has(l.staff_id)) teaching.set(l.staff_id, names.get(l.staff_id) ?? "");
  const teachers = [...teaching]
    .filter(([id]) => !admins.has(id))
    .map(([id, name]) => ({ id, name, load: filledSlots(lessons.filter((l) => l.staff_id === id)) }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const w = copy.week;
  const when = !dates
    ? null
    : today > dates.endsOn
      ? w.ended(shown.name)
      : today < dates.startsOn
        ? w.fromStart(dayInWords(dates.startsOn) ?? dates.startsOn)
        : w.fromToday;
  const sessionQuery = `?session=${encodeURIComponent(shown.id)}`;

  return (
    <div>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{copy.title}</h1>
      <p className={`mt-4 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{copy.intro}</p>

      {sessions.sessions.length > 1 ? (
        <SessionSwitcher
          sessions={sessions.sessions}
          shownId={shown.id}
          currentId={sessions.currentId}
          basePath={`${base}/timetable`}
          label={copy.sessionNav}
          currentMark={copy.currentMark}
          className="mt-8"
        />
      ) : (
        <p className="mt-8 text-[15px] text-muted">
          {shown.id === sessions.currentId ? `${shown.name} ${copy.currentMark}` : shown.name}
        </p>
      )}

      <TimetableManager school={found.slug} session={{ id: shown.id, name: shown.name }} periods={periods} rooms={rooms} />

      <section aria-labelledby="week-heading" className="mt-16">
        <h2 id="week-heading" className={H2}>
          {w.heading}
        </h2>
        <p className={`mt-3 text-[15px] leading-[1.55] text-muted ${PROSE}`}>{w.intro(shown.name)}</p>
        {when ? <p className={`mt-2 text-[15px] leading-[1.55] text-muted ${PROSE}`}>{when}</p> : null}

        {periods.length === 0 ? (
          <p className="mt-6 text-[15px] text-muted">{w.noPeriods}</p>
        ) : (
          <div className="mt-8 grid gap-x-16 gap-y-12 @min-[60rem]:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <section aria-labelledby="week-sections" className="min-w-0">
              <h3 id="week-sections" className={H3}>
                {w.sectionsHeading}
              </h3>
              {byClass.length === 0 ? (
                <p className="mt-4 text-[15px] text-muted">
                  {w.noSections(shown.name)}{" "}
                  <Link href={`${base}/classes${sessionQuery}`} className={LINK}>
                    {w.noSectionsLink}
                  </Link>
                </p>
              ) : (
                <div className="mt-4 flex flex-col gap-5">
                  {byClass.map((klass) => (
                    <div key={klass.id}>
                      <p className="text-[15px] font-medium text-text">{klass.name}</p>
                      <ul
                        aria-label={`${klass.name}: ${w.sectionsLabel(shown.name)}`}
                        className="mt-2 grid grid-cols-[repeat(auto-fill,minmax(min(100%,13rem),1fr))] gap-2"
                      >
                        {klass.sections.map((s) => (
                          <li key={s.id}>
                            <Link href={`${base}/timetable/sections/${s.id}`} className={CARD}>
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
            </section>

            <section aria-labelledby="week-teachers" className="min-w-0">
              <h3 id="week-teachers" className={H3}>
                {w.teachersHeading}
              </h3>
              {teachers.length === 0 ? (
                <p className="mt-4 text-[15px] text-muted">{w.noTeachers}</p>
              ) : (
                <ul aria-label={w.teachersLabel} className="mt-4 divide-y divide-border rounded-md border border-border bg-bg">
                  {teachers.map((t) => (
                    <li key={t.id} className="px-4 py-2 text-[15px]">
                      <Link href={`${base}/timetable/teachers/${t.id}${sessionQuery}`} className={LINK}>
                        {t.name}
                      </Link>
                      <span className="text-muted">
                        {" · "}
                        {w.load(t.load)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
        {periods.length > 0 && dates && changeDay(today, dates) ? (
          <UploadWeek school={found.slug} sessionId={shown.id} terms={terms} />
        ) : null}
      </section>

      <CoverRules
        school={found.slug}
        terms={terms}
        rules={{ maxADay: settings.coverMaxADay, principal: settings.coverPrincipal, order: settings.coverOrder }}
      />
    </div>
  );
}
