import type { Metadata } from "next";
import Link from "next/link";
import { countSchoolDays, sessionMonths } from "@/lib/calendar/days";
import { readSessionCalendar } from "@/lib/calendar/read";
import { PROSE } from "@/lib/page-frame";
import { dayInWords, rangeInWords } from "@/lib/school/dates";
import { shownSession } from "@/lib/school/sessions";
import { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { ADMIN_COPY } from "../copy";
import { isAdminOf, requireAdminSchool } from "../guard";
import { schoolWords } from "../school-words";
import SessionSwitcher from "../ui/SessionSwitcher";
import CalendarManager, { type CalendarView, type DayView } from "./CalendarManager";
import { calendarCopy } from "./copy";
import { classRuns, countGroups, listInWords, monthInWords } from "./helpers";

// Calendar (the school calendar flow, step 1; migration 20261030140000): one
// session's calendar at a time, chosen like Classes and Sections (?session=).
// The admin starts it by choosing the school's Saturdays, gives a Class its
// own where it differs, and adds the days that break the week. This server
// page reads and counts; the client component changes things, through
// app/actions/setup-calendar.ts.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ school: string }>;
}): Promise<Metadata> {
  const { school } = await params;
  return {
    title: (await isAdminOf(school)) ? ADMIN_COPY.titles.forArea("Calendar") : undefined,
  };
}

export default async function CalendarPage({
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
  const copy = calendarCopy(terms);
  const supabase = await createClient();

  // Plain queries, no embeds: schools and academic_sessions point at each
  // other both ways, which PostgREST cannot tell apart.
  const [sessionsRes, schoolRes, classesRes] = await Promise.all([
    supabase
      .from("academic_sessions")
      .select("id, name, starts_on, ends_on")
      .eq("school_id", found.id)
      .order("starts_on", { ascending: false }),
    supabase.from("schools").select("current_session_id").eq("id", found.id).maybeSingle(),
    supabase.from("class_levels").select("id, name, sort_order").eq("school_id", found.id).order("sort_order"),
  ]);
  const sessions = (readData(sessionsRes) ?? []).map((s) => ({ id: s.id, name: s.name, startsOn: s.starts_on, endsOn: s.ends_on }));
  const currentId = readData(schoolRes)?.current_session_id ?? null;
  const classes = (readData(classesRes) ?? []).map((c) => ({ id: c.id, name: c.name }));
  const shown = shownSession(sessions, currentId, asked);

  const header = (
    <>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{copy.title}</h1>
      <p className={`mt-4 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{copy.intro}</p>
    </>
  );

  if (!shown) {
    return (
      <div>
        {header}
        <p className={`mt-8 text-[18px] leading-[1.55] text-text ${PROSE}`}>
          {copy.noSession.body}{" "}
          <Link href={`/${found.slug}/admin/session`} className="underline underline-offset-4">
            {copy.noSession.link}
          </Link>
        </p>
      </div>
    );
  }

  const read = await readSessionCalendar(supabase, found.id, shown.id);
  const { calendar } = read;
  const className = new Map(classes.map((c) => [c.id, c.name] as const));

  const dayView = (d: (typeof calendar.days)[number]): DayView => ({
    id: d.id,
    kind: d.kind,
    name: d.name,
    startsOn: d.startsOn,
    endsOn: d.endsOn,
    wholeSchool: d.wholeSchool,
    classLevelIds: [...d.classLevelIds],
    marksDueOn: d.marksDueOn,
    marksDueInWords: d.marksDueOn ? (dayInWords(d.marksDueOn) ?? d.marksDueOn) : null,
    datesInWords: d.startsOn === d.endsOn ? (dayInWords(d.startsOn) ?? d.startsOn) : rangeInWords(d.startsOn, d.endsOn),
    classesInWords: d.wholeSchool ? copy.days.wholeSchool : listInWords(classRuns(new Set(d.classLevelIds), classes)),
  });

  // Each month of the session, its school days for the school as a whole, and
  // the days that start in it.
  const months = sessionMonths(shown.startsOn, shown.endsOn).map((m) => ({
    key: m.key,
    label: monthInWords(m.key),
    schoolDays: countSchoolDays(calendar, m.from, m.to, null),
    days: calendar.days.filter((d) => d.startsOn.slice(0, 7) === m.key).map(dayView),
  }));

  const counts =
    classes.length === 0
      ? [{ classes: copy.counts.school, n: countSchoolDays(calendar, shown.startsOn, shown.endsOn, null) }]
      : countGroups(classes, (id) => countSchoolDays(calendar, shown.startsOn, shown.endsOn, id));

  const view: CalendarView = {
    session: { id: shown.id, name: shown.name, startsOn: shown.startsOn, endsOn: shown.endsOn },
    saturdays: calendar.saturdays,
    classWeeks: read.classWeeks
      .filter((w) => className.has(w.classLevelId))
      .map((w) => ({ id: w.id, classLevelId: w.classLevelId, className: className.get(w.classLevelId)!, saturdays: w.saturdays })),
    classes,
    months,
    counts,
  };

  return (
    <div>
      {header}
      <p className={`mt-3 text-muted text-[15px] leading-[1.55] ${PROSE}`}>{copy.notUsedYet}</p>
      <SessionSwitcher
        sessions={sessions}
        shownId={shown.id}
        currentId={currentId}
        basePath={`/${found.slug}/admin/calendar`}
        label={copy.sessionLabel}
        currentMark={copy.currentMark}
        className="mt-8"
      />
      <CalendarManager key={shown.id} school={found.slug} view={view} terms={terms} />
    </div>
  );
}
