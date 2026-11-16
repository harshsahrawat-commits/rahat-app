/**
 * The reads behind cover (docs/timetable.md, "The Cover page"): one day as
 * the person who arranges cover sees it, the days around it, the item in
 * "Waiting for you", and a teacher's own "I can't come today". Server-only:
 * each read goes through the person's own Supabase client, so row security
 * decides what they see. Absences are read by the person herself, the admin,
 * the principal and whoever arranges cover in the school (staff_absences_read,
 * migration 20261115060000); covers, lessons and bell times by all staff.
 *
 * A failed read throws (readData), so a page shows "couldn't load" and never
 * a day with nobody away because the read went wrong.
 */

import { readData } from "@/lib/supabase/read-guard";
import type { StaffActor } from "@/lib/school/staff-actor";
import { sectionLabel } from "@/lib/school/labels";
import { addDays, schoolDayIn, type DatedCalendar } from "@/lib/calendar/days";
import { readSchoolSettings } from "@/lib/settings/read";
import { clockInIndia } from "@/lib/timetable/times";
import {
  buildCoverDay,
  isoWeekday,
  lessonsOn,
  needingCover,
  type AbsentTeacher,
  type DayAbsence,
  type DayCover,
  type DayGroup,
  type DayLesson,
  type DayPeriod,
  type DayStaff,
} from "@/lib/timetable/cover-day";
import type { CoverRules } from "@/lib/timetable/suggest";
import { readLessons, readPeriods } from "../admin/timetable/read";

type Supabase = StaffActor["supabase"];

/** Cover is arranged for today and the next 14 days, as confirm_cover() allows. */
export const COVER_AHEAD = 14;

const PAGE_SIZE = 1000;

/** Every page of a list read, for the lists a big school takes past 1,000 rows. */
async function allPages<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let at = 0; ; ) {
    const got = readData(await page(at, at + PAGE_SIZE - 1)) ?? [];
    rows.push(...got);
    if (got.length < PAGE_SIZE) return rows;
    at += got.length;
  }
}

/** The Sections whose cover the person arranges today (sections_i_arrange()). */
export async function sectionsIArrange(supabase: Supabase): Promise<Set<string>> {
  return new Set(readData(await supabase.rpc("sections_i_arrange")) ?? []);
}

type SessionDates = { id: string; name: string; startsOn: string; endsOn: string };

/** The session a day falls in, or null when none covers it. */
async function sessionOn(supabase: Supabase, schoolId: string, day: string): Promise<SessionDates | null> {
  const rows =
    readData(
      await supabase
        .from("academic_sessions")
        .select("id, name, starts_on, ends_on")
        .eq("school_id", schoolId)
        .lte("starts_on", day)
        .gte("ends_on", day)
        .order("starts_on", { ascending: false })
        .limit(1),
    ) ?? [];
  const s = rows[0];
  return s ? { id: s.id, name: s.name, startsOn: s.starts_on, endsOn: s.ends_on } : null;
}

/** Absences that have not been withdrawn and touch the days from `from` to `to`. */
async function readAbsences(supabase: Supabase, schoolId: string, from: string, to: string, staffId?: string): Promise<DayAbsence[]> {
  const rows = await allPages((a, b) => {
    let q = supabase
      .from("staff_absences")
      .select("id, staff_id, starts_on, ends_on, period_ids, reason, source, reported_by, created_at")
      .eq("school_id", schoolId)
      .is("withdrawn_at", null)
      .lte("starts_on", to)
      .gte("ends_on", from);
    if (staffId) q = q.eq("staff_id", staffId);
    return q.order("created_at").order("id").range(a, b);
  });
  return rows.map((r) => ({
    id: r.id,
    staffId: r.staff_id,
    startsOn: r.starts_on,
    endsOn: r.ends_on,
    periodIds: r.period_ids,
    reason: r.reason,
    source: r.source === "in_charge" ? "in_charge" : "self",
    reportedBy: r.reported_by,
    createdAt: r.created_at,
  }));
}

type LiveCover = DayCover & { onDate: string };

/** Covers not called off, on the days from `from` to `to`. */
async function readCovers(supabase: Supabase, schoolId: string, from: string, to: string): Promise<LiveCover[]> {
  const rows = await allPages((a, b) =>
    supabase
      .from("substitutions")
      .select("id, lesson_id, on_date, kind, staff_id")
      .eq("school_id", schoolId)
      .is("cancelled_at", null)
      .gte("on_date", from)
      .lte("on_date", to)
      .order("id")
      .range(a, b),
  );
  return rows.map((r) => ({ id: r.id, lessonId: r.lesson_id, onDate: r.on_date, kind: r.kind === "substitute" ? "substitute" : "supervision", staffId: r.staff_id }));
}

/** The school's staff, past staff included, since a cover may name someone who has since left. */
async function readStaff(supabase: Supabase, schoolId: string, day: string): Promise<DayStaff[]> {
  const [people, someClasses] = await Promise.all([
    allPages((a, b) => supabase.from("staff").select("id, full_name, email, role, left_on").eq("school_id", schoolId).order("id").range(a, b)),
    // A Principal-kind in-charge of only some Classes is not the principal
    // here, as schools_i_principal() reads it.
    allPages((a, b) =>
      supabase
        .from("responsibility_assignments")
        .select("staff_id")
        .eq("school_id", schoolId)
        .eq("code", "in_charge")
        .not("class_level_ids", "is", null)
        .lte("valid_from", day)
        .or(`valid_to.is.null,valid_to.gte.${day}`)
        .order("id")
        .range(a, b),
    ),
  ]);
  const ofSome = new Set(someClasses.map((r) => r.staff_id));
  return people.map((s) => ({
    id: s.id,
    name: s.full_name ?? s.email ?? "",
    isAdmin: s.role === "admin",
    isPrincipal: s.role === "principal" && !ofSome.has(s.id),
    leftOn: s.left_on,
  }));
}

/** The words a day's lessons are shown in: each group's subject or name and its Sections. */
export type CoverLabels = {
  /** "3-A" for each Section of the session. */
  sections: Record<string, string>;
  /** "English, 3-A" for each teaching group. */
  lessons: Record<string, string>;
  /** The subject's name for each teaching group, for "teaches English". */
  subjects: Record<string, string>;
  rooms: Record<string, string>;
};

type SessionData = {
  session: SessionDates;
  periods: DayPeriod[];
  lessons: DayLesson[];
  groups: DayGroup[];
  /** Each Section's Class, for the calendar. */
  classOf: Map<string, string>;
  labels: CoverLabels;
};

/** One session's bell times, its lessons that have not ended before `from`, its groups and their words. */
async function readSession(supabase: Supabase, schoolId: string, session: SessionDates, from: string): Promise<SessionData> {
  const [periods, lessonRows, groupRows, groupSections, sectionRows, classRows, subjectRows, roomRows] = await Promise.all([
    readPeriods(supabase, schoolId, session.id),
    readLessons(supabase, schoolId, session.id, from),
    allPages((a, b) =>
      supabase.from("teaching_groups").select("id, kind, name, subject_id, closed_on").eq("school_id", schoolId).eq("session_id", session.id).order("id").range(a, b),
    ),
    // Every session's links: those of other sessions find no Section below.
    allPages((a, b) =>
      supabase.from("teaching_group_sections").select("teaching_group_id, section_id").eq("school_id", schoolId).order("teaching_group_id").order("section_id").range(a, b),
    ),
    allPages((a, b) => supabase.from("sections").select("id, name, class_level_id").eq("school_id", schoolId).eq("session_id", session.id).order("id").range(a, b)),
    allPages((a, b) => supabase.from("class_levels").select("id, name, short_name").eq("school_id", schoolId).order("id").range(a, b)),
    allPages((a, b) => supabase.from("subjects").select("id, name").eq("school_id", schoolId).order("id").range(a, b)),
    allPages((a, b) => supabase.from("rooms").select("id, name").eq("school_id", schoolId).order("id").range(a, b)),
  ]);
  const classes = new Map(classRows.map((c) => [c.id, c] as const));
  const sections: Record<string, string> = {};
  const classOf = new Map<string, string>();
  for (const s of sectionRows) {
    const klass = classes.get(s.class_level_id);
    if (!klass) continue;
    sections[s.id] = sectionLabel({ name: klass.name, shortName: klass.short_name }, s.name);
    classOf.set(s.id, s.class_level_id);
  }
  const subjectName = new Map(subjectRows.map((s) => [s.id, s.name] as const));
  const sectionsOf = new Map<string, string[]>();
  for (const gs of groupSections) {
    if (!(gs.section_id in sections)) continue;
    sectionsOf.set(gs.teaching_group_id, [...(sectionsOf.get(gs.teaching_group_id) ?? []), gs.section_id]);
  }
  const lessons: Record<string, string> = {};
  const subjects: Record<string, string> = {};
  const groups: DayGroup[] = groupRows.map((g) => {
    const sectionIds = (sectionsOf.get(g.id) ?? []).sort((a, b) => sections[a]!.localeCompare(sections[b]!, "en", { numeric: true }));
    const subject = subjectName.get(g.subject_id) ?? "";
    const what = g.kind === "whole_section" || !g.name ? subject : g.name;
    lessons[g.id] = sectionIds.length > 0 ? `${what}, ${sectionIds.map((s) => sections[s]).join(", ")}` : what;
    subjects[g.id] = subject;
    return { id: g.id, subjectId: g.subject_id, sectionIds, closedOn: g.closed_on };
  });
  return {
    session,
    periods,
    lessons: lessonRows.map((l) => ({
      id: l.id,
      periodId: l.period_id,
      weekday: l.weekday,
      groupId: l.teaching_group_id,
      staffId: l.staff_id,
      roomId: l.room_id,
      validFrom: l.valid_from,
      validTo: l.valid_to,
    })),
    groups,
    classOf,
    labels: { sections, lessons, subjects, rooms: Object.fromEntries(roomRows.map((r) => [r.id, r.name])) },
  };
}

/** The Sections whose Class the school's calendar closes on a day. */
function closedSectionsOn(calendars: readonly DatedCalendar[], day: string, classOf: ReadonlyMap<string, string>): Set<string> {
  const closed = new Set<string>();
  const byClass = new Map<string, boolean>();
  for (const [section, klass] of classOf) {
    if (!byClass.has(klass)) byClass.set(klass, schoolDayIn(calendars, day, klass).open);
    if (!byClass.get(klass)) closed.add(section);
  }
  return closed;
}

function rulesOf(settings: { coverMaxADay: number; coverPrincipal: CoverRules["principal"]; coverOrder: CoverRules["order"] }): CoverRules {
  return { maxADay: settings.coverMaxADay, principal: settings.coverPrincipal, order: settings.coverOrder };
}

/** The first and last days of the day's month. */
function monthOf(day: string): { from: string; to: string } {
  const from = `${day.slice(0, 8)}01`;
  const next = addDays(`${day.slice(0, 8)}28`, 4);
  return { from, to: addDays(`${next.slice(0, 8)}01`, -1) };
}

/** Whoever teaches in the person's Sections in the session's lessons. */
function teachersHere(data: SessionData, mine: ReadonlySet<string>): Set<string> {
  const groups = new Map(data.groups.map((g) => [g.id, g] as const));
  return new Set(data.lessons.filter((l) => (groups.get(l.groupId)?.sectionIds ?? []).some((s) => mine.has(s))).map((l) => l.staffId));
}

export type CoverPage =
  | { kind: "not_yours" }
  | { kind: "no_session"; today: string; day: string; days: CoverDayPill[] }
  | {
      kind: "day";
      today: string;
      day: string;
      days: CoverDayPill[];
      session: { id: string; name: string };
      periods: DayPeriod[];
      teachers: AbsentTeacher[];
      /** Every member of staff's name, past staff included. */
      names: Record<string, string>;
      labels: CoverLabels;
      /** The teachers the person may mark absent: those who teach in their Sections. */
      markable: { id: string; name: string }[];
    };

/** A day in the strip above the page, with how many teachers in the person's Sections are away then. */
export type CoverDayPill = { day: string; away: number };

/**
 * The Cover page for one day, today or one of the next 14. The day's own
 * session gives its bell times and lessons; the strip of days counts who is
 * away in the person's Sections, by the lessons of that same session.
 */
export async function readCoverPage(actor: StaffActor, day: string, today: string, calendars: readonly DatedCalendar[]): Promise<CoverPage> {
  const { supabase, schoolId } = actor;
  const mine = await sectionsIArrange(supabase);
  if (mine.size === 0) return { kind: "not_yours" };
  const last = addDays(today, COVER_AHEAD);
  const month = monthOf(day);
  const [session, absences, covers, staff, settings] = await Promise.all([
    sessionOn(supabase, schoolId, day),
    readAbsences(supabase, schoolId, today, last),
    readCovers(supabase, schoolId, month.from < today ? month.from : today, month.to > last ? month.to : last),
    readStaff(supabase, schoolId, day),
    readSchoolSettings(supabase, schoolId),
  ]);
  const strip = (here: ReadonlySet<string>): CoverDayPill[] =>
    Array.from({ length: COVER_AHEAD + 1 }, (_, i) => {
      const d = addDays(today, i);
      const away = new Set(absences.filter((a) => a.startsOn <= d && d <= a.endsOn && here.has(a.staffId)).map((a) => a.staffId));
      return { day: d, away: away.size };
    });
  if (!session) return { kind: "no_session", today, day, days: strip(new Set()) };

  const data = await readSession(supabase, schoolId, session, today < day ? today : day);
  const here = teachersHere(data, mine);
  const coversThisMonth = new Map<string, number>();
  for (const c of covers) if (c.onDate >= month.from && c.onDate <= month.to) coversThisMonth.set(c.staffId, (coversThisMonth.get(c.staffId) ?? 0) + 1);
  const teachers = buildCoverDay({
    day,
    now: day === today ? clockInIndia() : null,
    periods: data.periods,
    lessons: data.lessons,
    groups: data.groups,
    absences: absences.filter((a) => a.startsOn <= day && day <= a.endsOn),
    covers: covers.filter((c) => c.onDate === day),
    coversThisMonth,
    staff,
    mySections: mine,
    closedSections: closedSectionsOn(calendars, day, data.classOf),
    rules: rulesOf(settings),
  });
  const markable = staff
    .filter((s) => here.has(s.id) && !s.isAdmin && (s.leftOn === null || s.leftOn >= today))
    .map((s) => ({ id: s.id, name: s.name }))
    .sort((a, b) => a.name.localeCompare(b.name, "en"));
  return {
    kind: "day",
    today,
    day,
    days: strip(here),
    session: { id: session.id, name: session.name },
    periods: data.periods,
    teachers,
    names: Object.fromEntries(staff.map((s) => [s.id, s.name])),
    labels: data.labels,
    markable,
  };
}

/** One day's periods still needing cover in the person's Sections, and whose they are. */
export type CoverNeedDay = { day: string; periods: number; names: string[] };

/**
 * For "Waiting for you": each day from today on with a period in the
 * person's Sections that still needs cover. Most of the time nobody is away,
 * and one read of the absences answers: nothing. Only then does it ask whom
 * the person arranges for and read the days with someone away.
 */
export async function readCoverNeeds(actor: StaffActor, today: string, calendars: readonly DatedCalendar[]): Promise<CoverNeedDay[]> {
  const { supabase, schoolId } = actor;
  const last = addDays(today, COVER_AHEAD);
  const absences = await readAbsences(supabase, schoolId, today, last);
  if (absences.length === 0) return [];
  const mine = await sectionsIArrange(supabase);
  if (mine.size === 0) return [];

  const days = Array.from({ length: COVER_AHEAD + 1 }, (_, i) => addDays(today, i)).filter((d) =>
    absences.some((a) => a.startsOn <= d && d <= a.endsOn),
  );
  const [covers, staff, settings] = await Promise.all([
    readCovers(supabase, schoolId, today, last),
    readStaff(supabase, schoolId, today),
    readSchoolSettings(supabase, schoolId),
  ]);
  const sessions = new Map<string, SessionData | null>();
  const out: CoverNeedDay[] = [];
  const names = new Map(staff.map((s) => [s.id, s.name] as const));
  for (const day of days) {
    let data: SessionData | null | undefined = [...sessions.values()].find((s) => s && s.session.startsOn <= day && day <= s.session.endsOn);
    if (data === undefined) {
      const session = await sessionOn(supabase, schoolId, day);
      data = session ? (sessions.get(session.id) ?? (await readSession(supabase, schoolId, session, today))) : null;
      if (session) sessions.set(session.id, data);
    }
    if (!data) continue;
    const need = needingCover(
      buildCoverDay({
        day,
        now: day === today ? clockInIndia() : null,
        periods: data.periods,
        lessons: data.lessons,
        groups: data.groups,
        absences: absences.filter((a) => a.startsOn <= day && day <= a.endsOn),
        covers: covers.filter((c) => c.onDate === day),
        coversThisMonth: new Map(),
        staff,
        mySections: mine,
        closedSections: closedSectionsOn(calendars, day, data.classOf),
        rules: rulesOf(settings),
      }),
    );
    if (need.periods > 0) out.push({ day, periods: need.periods, names: need.teacherIds.map((id) => names.get(id) ?? "") });
  }
  return out;
}

/** What a teacher's own "I can't come today" needs: their absences still to come, and today's periods with what they teach then. */
export type MyAbsences = {
  today: string;
  /** Today's bell times, with the lesson the person teaches in each, if any; empty when no session covers today. */
  periods: (DayPeriod & { lesson: string | null })[];
  /** Their absences from today on that have not been withdrawn, the soonest first. */
  absences: DayAbsence[];
  /** Whether they teach any lesson in today's session: only then is the card shown. */
  teaches: boolean;
};

/** A few teaching groups with their words ("English, 3-A"), for one teacher's day. */
async function readGroupLabels(supabase: Supabase, schoolId: string, groupIds: readonly string[]) {
  const [groupRows, links] = await Promise.all([
    readData(await supabase.from("teaching_groups").select("id, kind, name, subject_id, closed_on").eq("school_id", schoolId).in("id", [...groupIds])) ?? [],
    readData(await supabase.from("teaching_group_sections").select("teaching_group_id, section_id").eq("school_id", schoolId).in("teaching_group_id", [...groupIds])) ?? [],
  ]);
  const sectionIds = [...new Set(links.map((l) => l.section_id))];
  const subjectIds = [...new Set(groupRows.map((g) => g.subject_id))];
  const [sectionRows, classRows, subjectRows] = await Promise.all([
    sectionIds.length > 0 ? (readData(await supabase.from("sections").select("id, name, class_level_id").eq("school_id", schoolId).in("id", sectionIds)) ?? []) : [],
    readData(await supabase.from("class_levels").select("id, name, short_name").eq("school_id", schoolId)) ?? [],
    subjectIds.length > 0 ? (readData(await supabase.from("subjects").select("id, name").eq("school_id", schoolId).in("id", subjectIds)) ?? []) : [],
  ]);
  const classes = new Map(classRows.map((c) => [c.id, c] as const));
  const sectionName = new Map(
    sectionRows.flatMap((s) => {
      const klass = classes.get(s.class_level_id);
      return klass ? [[s.id, sectionLabel({ name: klass.name, shortName: klass.short_name }, s.name)] as const] : [];
    }),
  );
  const subjectName = new Map(subjectRows.map((s) => [s.id, s.name] as const));
  const groups = new Map<string, DayGroup>();
  const labels = new Map<string, string>();
  for (const g of groupRows) {
    const sectionIdsOf = links.filter((l) => l.teaching_group_id === g.id && sectionName.has(l.section_id)).map((l) => l.section_id);
    const what = g.kind === "whole_section" || !g.name ? (subjectName.get(g.subject_id) ?? "") : g.name;
    const names = sectionIdsOf.map((id) => sectionName.get(id)!).sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
    labels.set(g.id, names.length > 0 ? `${what}, ${names.join(", ")}` : what);
    groups.set(g.id, { id: g.id, subjectId: g.subject_id, sectionIds: sectionIdsOf, closedOn: g.closed_on });
  }
  return { groups, labels };
}

export async function readMyAbsences(actor: StaffActor, today: string): Promise<MyAbsences> {
  const { supabase, schoolId, staffId } = actor;
  const [session, absences] = await Promise.all([
    sessionOn(supabase, schoolId, today),
    readAbsences(supabase, schoolId, today, addDays(today, 400), staffId),
  ]);
  if (!session) return { today, periods: [], absences, teaches: false };
  const [periods, lessons] = await Promise.all([
    readPeriods(supabase, schoolId, session.id),
    readLessons(supabase, schoolId, session.id, today, { staffId }),
  ]);
  if (lessons.length === 0) return { today, periods: [], absences, teaches: absences.length > 0 };
  const todays = lessons.filter((l) => l.weekday === isoWeekday(today) && l.valid_from <= today && (l.valid_to === null || l.valid_to >= today));
  const labelOf = new Map<string, string>();
  const groupIds = [...new Set(todays.map((l) => l.teaching_group_id))];
  if (groupIds.length > 0) {
    const { groups, labels } = await readGroupLabels(supabase, schoolId, groupIds);
    const taught = lessonsOn(
      today,
      todays.map((x) => ({ id: x.id, periodId: x.period_id, weekday: x.weekday, groupId: x.teaching_group_id, staffId: x.staff_id, roomId: x.room_id, validFrom: x.valid_from, validTo: x.valid_to })),
      groups,
    );
    for (const l of taught) labelOf.set(l.periodId, labels.get(l.groupId) ?? "");
  }
  return {
    today,
    periods: periods.map((p) => ({ ...p, lesson: labelOf.get(p.id) ?? null })),
    absences: absences.sort((a, b) => a.startsOn.localeCompare(b.startsOn) || a.createdAt.localeCompare(b.createdAt)),
    teaches: true,
  };
}
