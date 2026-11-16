import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PROSE } from "@/lib/page-frame";
import { dayInWords } from "@/lib/school/dates";
import { sectionLabel } from "@/lib/school/labels";
import { isUuid } from "@/lib/school/sessions";
import { schoolBySlug } from "@/lib/supabase/access";
import { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { DEFAULT_TERMS } from "@/lib/terms";
import { clockInWords } from "@/lib/timetable/times";
import { bySlot, changeDay, filledSlots, showsSaturday, slotKey, standingFrom } from "@/lib/timetable/week";
import { ADMIN_COPY } from "../../../copy";
import { isAdminOf, requireAdminSchool } from "../../../guard";
import { schoolWords } from "../../../school-words";
import { readSessions } from "../../../structure-reads";
import { todayInIndia } from "../../../subjects/logic";
import SessionSwitcher from "../../../ui/SessionSwitcher";
import { timetableCopy } from "../../copy";
import { readLessons, readPeriods, readSaturdayRows, readSessionDates } from "../../read";

// A teacher's week (docs/timetable.md), to check their load: the session's
// periods down and Monday to Saturday across, each box the lesson they teach
// then, with its Section and room, as the week stands from the day a change
// would start. The session shown is ?session=, else the current one. Someone
// who is not on this school's staff is "not found". Read only: lessons are
// set on each Section's week.
async function readTeacher(slug: string, staffId: string) {
  const found = await schoolBySlug(slug);
  if (!found || !isUuid(staffId)) return null;
  const supabase = await createClient();
  return readData(
    await supabase.from("staff").select("id, full_name, email").eq("school_id", found.id).eq("id", staffId).maybeSingle(),
  );
}

const nameOf = (s: { full_name: string | null; email: string | null }) => s.full_name ?? s.email ?? "";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ school: string; staffId: string }>;
}): Promise<Metadata> {
  const { school, staffId } = await params;
  if (!(await isAdminOf(school))) return {};
  const teacher = await readTeacher(school, staffId);
  return {
    title: teacher
      ? ADMIN_COPY.titles.forArea(timetableCopy(DEFAULT_TERMS).teacherWeek.title(nameOf(teacher)))
      : ADMIN_COPY.titles.notFound,
  };
}

const LINK = "text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted";

export default async function TeacherWeekPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; staffId: string }>;
  searchParams: Promise<{ session?: string | string[] }>;
}) {
  const { school, staffId } = await params;
  const { session: asked } = await searchParams;
  const found = await requireAdminSchool(school);
  if (!isUuid(staffId)) notFound();
  const teacher = await readTeacher(school, staffId);
  if (!teacher) notFound();
  const { terms } = await schoolWords(found.id);
  const copy = timetableCopy(terms);
  const supabase = await createClient();
  const base = `/${found.slug}/admin`;
  const name = nameOf(teacher);

  const sessions = await readSessions(supabase, found.id, asked);
  const shown = sessions.shown;
  if (!shown) {
    return (
      <div>
        <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{copy.teacherWeek.title(name)}</h1>
        <p className="mt-10 text-[15px] leading-[1.55] text-muted">
          {copy.noSession}{" "}
          <Link href={`${base}/session`} className={LINK}>
            {copy.noSessionLink}
          </Link>
        </p>
      </div>
    );
  }

  const [dates, periods, roomsRes, saturdayRows] = await Promise.all([
    readSessionDates(supabase, found.id, shown.id),
    readPeriods(supabase, found.id, shown.id),
    supabase.from("rooms").select("id, name").eq("school_id", found.id),
    readSaturdayRows(supabase, found.id, shown.id),
  ]);
  if (!dates) notFound();
  const today = todayInIndia();
  const shownOn = changeDay(today, dates) ?? dates.endsOn;
  const lessons = standingFrom(await readLessons(supabase, found.id, shown.id, shownOn, { staffId }), shownOn);

  // What each lesson is: its group's subject or name, and the Sections it draws from.
  const groupIds = [...new Set(lessons.map((l) => l.teaching_group_id))];
  const [groupsRes, groupSectionsRes] = await Promise.all([
    groupIds.length === 0
      ? Promise.resolve({ data: [], error: null })
      : supabase.from("teaching_groups").select("id, kind, name, subject_id").eq("school_id", found.id).in("id", groupIds),
    groupIds.length === 0
      ? Promise.resolve({ data: [], error: null })
      : supabase.from("teaching_group_sections").select("teaching_group_id, section_id").eq("school_id", found.id).in("teaching_group_id", groupIds),
  ]);
  const groups = readData(groupsRes) ?? [];
  const groupSections = readData(groupSectionsRes) ?? [];
  const subjectIds = [...new Set(groups.map((g) => g.subject_id))];
  const sectionIds = [...new Set(groupSections.map((g) => g.section_id))];
  const [subjectsRes, sectionsRes, classesRes] = await Promise.all([
    subjectIds.length === 0
      ? Promise.resolve({ data: [], error: null })
      : supabase.from("subjects").select("id, name").eq("school_id", found.id).in("id", subjectIds),
    sectionIds.length === 0
      ? Promise.resolve({ data: [], error: null })
      : supabase.from("sections").select("id, name, class_level_id").eq("school_id", found.id).in("id", sectionIds),
    supabase.from("class_levels").select("id, name, short_name").eq("school_id", found.id),
  ]);
  const subjectName = new Map((readData(subjectsRes) ?? []).map((s) => [s.id, s.name] as const));
  const classes = new Map((readData(classesRes) ?? []).map((c) => [c.id, c] as const));
  const sections = new Map(
    (readData(sectionsRes) ?? []).flatMap((s) => {
      const klass = classes.get(s.class_level_id);
      return klass ? [[s.id, sectionLabel({ name: klass.name, shortName: klass.short_name }, s.name)] as const] : [];
    }),
  );
  const roomName = new Map((readData(roomsRes) ?? []).map((r) => [r.id, r.name] as const));
  const sectionsOf = (groupId: string) =>
    groupSections.filter((g) => g.teaching_group_id === groupId).flatMap((g) => (sections.has(g.section_id) ? [g.section_id] : []));
  const groupInfo = new Map(
    groups.map((g) => [
      g.id,
      {
        label: g.kind === "whole_section" || !g.name ? (subjectName.get(g.subject_id) ?? "") : g.name,
        sectionIds: sectionsOf(g.id),
      },
    ]),
  );

  const slots = bySlot(lessons);
  const days = copy.week.days.slice(0, showsSaturday(saturdaysAnyOpen(saturdayRows), lessons) ? 6 : 5);
  const tw = copy.teacherWeek;

  return (
    <div>
      <p className="text-[15px]">
        <Link href={`${base}/timetable?session=${encodeURIComponent(shown.id)}`} className={LINK}>
          {copy.week.back}
        </Link>
      </p>
      <h1 className="mt-4 font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{tw.title(name)}</h1>
      <p className={`mt-4 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{tw.intro(shown.name)}</p>
      <p className="mt-2 text-[18px] leading-[1.55] text-text">{tw.load(filledSlots(lessons))}</p>

      {sessions.sessions.length > 1 ? (
        <SessionSwitcher
          sessions={sessions.sessions}
          shownId={shown.id}
          currentId={sessions.currentId}
          basePath={`${base}/timetable/teachers/${staffId}`}
          label={copy.sessionNav}
          currentMark={copy.currentMark}
          className="mt-8"
        />
      ) : null}

      {periods.length === 0 ? (
        <p className="mt-10 text-[15px] text-muted">{copy.week.noPeriods}</p>
      ) : lessons.length === 0 ? (
        <p className="mt-10 text-[15px] text-muted">{tw.empty}</p>
      ) : (
        <div className="mt-10 min-w-0 overflow-x-auto">
          <table aria-label={tw.gridLabel(name)} className="w-full table-fixed border-collapse text-[15px]">
            <thead>
              <tr>
                <th scope="col" className="w-[9rem] px-2 pb-2 text-left font-medium text-muted">
                  {copy.week.period}
                </th>
                {days.map((d) => (
                  <th key={d} scope="col" className="px-2 pb-2 text-left font-medium text-text">
                    {d}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {periods.map((p) => (
                <tr key={p.id} className="border-t border-border">
                  <th scope="row" className="px-2 py-2 text-left align-top font-normal">
                    <span className="block font-medium text-text">{p.name}</span>
                    <span className="block text-muted">{copy.periods.times(clockInWords(p.startsAt), clockInWords(p.endsAt))}</span>
                  </th>
                  {days.map((d, i) => {
                    const inBox = slots.get(slotKey(p.id, i + 1)) ?? [];
                    return (
                      <td key={d} className="px-2 py-2 align-top">
                        {inBox.length === 0 ? (
                          <span className="text-muted">{tw.free}</span>
                        ) : (
                          inBox.map((l) => {
                            const info = groupInfo.get(l.teaching_group_id);
                            return (
                              <span key={l.id} className="block max-w-full break-words leading-[1.35]">
                                <span className="block font-medium text-text hyphens-auto">{info?.label ?? ""}</span>
                                {(info?.sectionIds ?? []).map((sid) => (
                                  <Link key={sid} href={`${base}/timetable/sections/${sid}`} className={`${LINK} mr-2`}>
                                    {sections.get(sid)}
                                  </Link>
                                ))}
                                {l.room_id ? <span className="block text-muted">{roomName.get(l.room_id) ?? ""}</span> : null}
                                {l.valid_from > shownOn ? (
                                  <span className="block text-muted">{copy.week.from(dayInWords(l.valid_from) ?? l.valid_from)}</span>
                                ) : null}
                              </span>
                            );
                          })
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** A teacher's week spans Classes: Saturday shows unless every calendar row closes all Saturdays. */
function saturdaysAnyOpen(rows: readonly { saturdays: string }[]): string | null {
  if (rows.length === 0) return null;
  return rows.every((r) => r.saturdays === "none") ? "none" : "open";
}
