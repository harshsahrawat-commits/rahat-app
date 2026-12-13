/**
 * The reads behind cover (docs/timetable.md, "The Substitution page"): one day as
 * the person who arranges cover sees it, the days around it, the item in
 * "Waiting for you", and a teacher's own "Can't come". Server-only:
 * each read goes through the person's own Supabase client, so row security
 * decides what they see. Absences are read by the person herself, the admin,
 * the principal and whoever arranges cover in the school (staff_absences_read,
 * migration 20261115060000), and why she is away only as absence_reasons()
 * allows (20261208130000, audit F-071); covers, lessons and bell times by all
 * staff.
 *
 * A failed read throws (readData), so a page shows "couldn't load" and never
 * a day with nobody away because the read went wrong. The plan for a long
 * leave reads the timetable through the same helpers (../leave/plan-read.ts).
 */

import { readData } from "@/lib/supabase/read-guard";
import type { StaffActor } from "@/lib/school/staff-actor";
import { sectionLabel } from "@/lib/school/labels";
import { addDays, type DatedCalendar } from "@/lib/calendar/days";
import { readSchoolSettings } from "@/lib/settings/read";
import { clockInIndia, momentInIndia, shortTime } from "@/lib/timetable/times";
import {
  buildCoverDay,
  closedSectionsOn,
  leftOnDay,
  markableOn,
  lessonsOn,
  needingCover,
  isThePrincipal,
  listedFor,
  taughtIn,
  type AbsentTeacher,
  type DayAbsence,
  type DayCover,
  type MarkableTeacher,
  type DayGroup,
  type DayLesson,
  type DayPeriod,
  type DayStaff,
} from "@/lib/timetable/cover-day";
import type { CoverRules } from "@/lib/timetable/suggest";
import { teachingSlots, type TeachingSlot } from "@/lib/timetable/my-lessons";
import { readMyClasses } from "@/lib/school/new-in-my-classes";
import { coversByStaff, coversTaught } from "@/lib/timetable/cover-count";
import { sectionDay, type SectionLesson } from "@/lib/timetable/section-day";
import { readLessons, readPeriods } from "../admin/timetable/read";
import type { CalledOffWhy, CoverNewsRow } from "./news";
import { readLeaveTypeChoices, type LeaveTypeChoice } from "../leave/read";

type Supabase = StaffActor["supabase"];

/** Cover is arranged for today and the next 14 days, as confirm_cover() allows. */
export const COVER_AHEAD = 14;

/** An absence lasts 31 days at most, its first day and 30 more (report_absence()). */
const LONGEST_ABSENCE = 30;

const PAGE_SIZE = 1000;

/** Every page of a list read, for the lists a big school takes past 1,000 rows. */
export async function allPages<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let at = 0; ; ) {
    const got = readData(await page(at, at + PAGE_SIZE - 1)) ?? [];
    rows.push(...got);
    if (got.length < PAGE_SIZE) return rows;
    at += got.length;
  }
}

/**
 * The Sections of this school whose cover the person arranges today.
 * sections_i_arrange() answers for every school the person works at, so
 * someone who arranges cover at one school and only teaches at another is
 * told at the second that others arrange it.
 */
export async function sectionsIArrange(supabase: Supabase, schoolId: string): Promise<Set<string>> {
  const anywhere = new Set(readData(await supabase.rpc("sections_i_arrange")) ?? []);
  if (anywhere.size === 0) return anywhere;
  const here = await allPages((a, b) => supabase.from("sections").select("id").eq("school_id", schoolId).order("id").range(a, b));
  return new Set(here.map((s) => s.id).filter((id) => anywhere.has(id)));
}

/**
 * The Sections of this school whose substitutions "Waiting for you" reminds
 * the person of today (sections_i_am_reminded_of()): those they arrange, but
 * for the admin, who arranges every Section, only those nobody else arranges,
 * so nobody is reminded twice.
 */
export async function sectionsIAmRemindedOf(supabase: Supabase, schoolId: string): Promise<Set<string>> {
  const anywhere = new Set(readData(await supabase.rpc("sections_i_am_reminded_of")) ?? []);
  if (anywhere.size === 0) return anywhere;
  const here = await allPages((a, b) => supabase.from("sections").select("id").eq("school_id", schoolId).order("id").range(a, b));
  return new Set(here.map((s) => s.id).filter((id) => anywhere.has(id)));
}

/**
 * Whether the person arranges cover for some Section of this school today:
 * sectionsIArrange()'s question with a yes or no, for the side menu and the
 * home page, which ask it on every page and need no list. One Section of
 * theirs found at this school answers.
 */
export async function arrangesCoverAt(supabase: Supabase, schoolId: string): Promise<boolean> {
  const anywhere = readData(await supabase.rpc("sections_i_arrange")) ?? [];
  if (anywhere.length === 0) return false;
  const found = await Promise.all(
    inPieces(anywhere).map(async (ids) => readData(await supabase.from("sections").select("id").eq("school_id", schoolId).in("id", ids).limit(1)) ?? []),
  );
  return found.some((rows) => rows.length > 0);
}

export type SessionDates = { id: string; name: string; startsOn: string; endsOn: string };

/** The sessions touching the days from `from` to `to`, the latest start first. */
export async function sessionsBetween(supabase: Supabase, schoolId: string, from: string, to: string): Promise<SessionDates[]> {
  const rows =
    readData(
      await supabase
        .from("academic_sessions")
        .select("id, name, starts_on, ends_on")
        .eq("school_id", schoolId)
        .lte("starts_on", to)
        .gte("ends_on", from)
        .order("starts_on", { ascending: false }),
    ) ?? [];
  return rows.map((s) => ({ id: s.id, name: s.name, startsOn: s.starts_on, endsOn: s.ends_on }));
}

/** The session a day falls in (the latest to start, should two overlap), or null when none covers it. */
export function sessionFor(sessions: readonly SessionDates[], day: string): SessionDates | null {
  return sessions.find((s) => s.startsOn <= day && day <= s.endsOn) ?? null;
}

/**
 * Absences touching the days from `from` to `to`. With `takenBack`, also
 * those taken back since `from` began in India: a teacher back at 10:05 still
 * leaves the periods that began before then to cover, as confirm_cover()
 * reads it.
 */
async function readAbsences(
  supabase: Supabase,
  schoolId: string,
  from: string,
  to: string,
  { takenBack, staffId }: { takenBack: boolean; staffId?: string },
): Promise<DayAbsence[]> {
  const since = new Date(`${from}T00:00:00+05:30`).toISOString();
  const rows = await allPages((a, b) => {
    let q = supabase
      .from("staff_absences")
      .select("id, staff_id, starts_on, ends_on, period_ids, source, reported_by, created_at, withdrawn_at")
      .eq("school_id", schoolId)
      .lte("starts_on", to)
      .gte("ends_on", from);
    q = takenBack ? q.or(`withdrawn_at.is.null,withdrawn_at.gte.${since}`) : q.is("withdrawn_at", null);
    if (staffId) q = q.eq("staff_id", staffId);
    return q.order("created_at").order("id").range(a, b);
  });
  // Why she is away comes only to herself, her Leave approver, the principal, the admin and whoever
  // arranges substitutions for her own Classes (absence_reasons(), audit F-071); anyone else sees that
  // she is away, with no reason.
  const reasons = new Map(
    (
      await Promise.all(
        inPieces(rows.map((r) => r.id)).map(
          async (ids) => readData(await supabase.rpc("absence_reasons", { p_school: schoolId, p_absences: ids })) ?? [],
        ),
      )
    )
      .flat()
      .map((r) => [r.absence_id, r.reason] as const),
  );
  return rows.map((r) => ({
    id: r.id,
    staffId: r.staff_id,
    startsOn: r.starts_on,
    endsOn: r.ends_on,
    periodIds: r.period_ids,
    reason: reasons.get(r.id) ?? null,
    // An approved leave's absence has words of its own ("On leave"); any other source reads as her own.
    source: r.source === "in_charge" || r.source === "leave" ? r.source : "self",
    reportedBy: r.reported_by,
    createdAt: r.created_at,
    // A moment the database gave always reads; were it not to, the absence counts as taken back before the day began.
    withdrawnAt: r.withdrawn_at === null ? null : (momentInIndia(r.withdrawn_at) ?? `${from}T00:00:00.000000`),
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

/**
 * The covers that stand on the days from `from` to `to` and count
 * (lib/timetable/cover-count.ts, #868): those whose lesson the school teaches
 * on the cover's day by its calendar. A holiday added after a cover was
 * confirmed calls off nothing, but the cover of a lesson not taught that day
 * is no duty to count. Each cover's lesson, its group and the group's
 * Sections are read, whatever session they are in, since a month can reach
 * across two.
 */
export async function readCountedCovers(supabase: Supabase, schoolId: string, from: string, to: string, calendars: readonly DatedCalendar[]): Promise<LiveCover[]> {
  const covers = await readCovers(supabase, schoolId, from, to);
  if (covers.length === 0) return [];
  const lessonRows = (
    await Promise.all(
      inPieces([...new Set(covers.map((c) => c.lessonId))]).map(
        async (ids) =>
          readData(await supabase.from("lessons").select("id, period_id, weekday, teaching_group_id, staff_id, room_id, valid_from, valid_to").eq("school_id", schoolId).in("id", ids)) ?? [],
      ),
    )
  ).flat();
  const groupIds = inPieces([...new Set(lessonRows.map((l) => l.teaching_group_id))]);
  const [groupRows, links] = await Promise.all([
    Promise.all(groupIds.map(async (ids) => readData(await supabase.from("teaching_groups").select("id, subject_id, closed_on").eq("school_id", schoolId).in("id", ids)) ?? [])).then((p) => p.flat()),
    Promise.all(
      groupIds.map((ids) =>
        allPages((a, b) =>
          supabase
            .from("teaching_group_sections")
            .select("teaching_group_id, section_id")
            .eq("school_id", schoolId)
            .in("teaching_group_id", ids)
            .order("teaching_group_id")
            .order("section_id")
            .range(a, b),
        ),
      ),
    ).then((p) => p.flat()),
  ]);
  const sectionRows = (
    await Promise.all(
      inPieces([...new Set(links.map((l) => l.section_id))]).map(
        async (ids) => readData(await supabase.from("sections").select("id, class_level_id").eq("school_id", schoolId).in("id", ids)) ?? [],
      ),
    )
  ).flat();
  const sectionsOf = new Map<string, string[]>();
  for (const l of links) sectionsOf.set(l.teaching_group_id, [...(sectionsOf.get(l.teaching_group_id) ?? []), l.section_id]);
  return coversTaught(
    covers,
    new Map(lessonRows.map((l) => [l.id, dayLesson(l)] as const)),
    new Map(groupRows.map((g) => [g.id, { id: g.id, subjectId: g.subject_id, sectionIds: sectionsOf.get(g.id) ?? [], closedOn: g.closed_on }] as const)),
    new Map(sectionRows.map((s) => [s.id, s.class_level_id] as const)),
    calendars,
  );
}

/** The school's staff, past staff included, since a cover may name someone who has since left. */
export async function readStaff(supabase: Supabase, schoolId: string, day: string): Promise<DayStaff[]> {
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
    isPrincipal: isThePrincipal(s.role, ofSome.has(s.id)),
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

export type SessionData = {
  session: SessionDates;
  periods: DayPeriod[];
  lessons: DayLesson[];
  groups: DayGroup[];
  /** Each Section's Class, for the calendar. */
  classOf: Map<string, string>;
  labels: CoverLabels;
};

/** A lesson as the day's reckoning reads it. */
function dayLesson(l: Awaited<ReturnType<typeof readLessons>>[number]): DayLesson {
  return {
    id: l.id,
    periodId: l.period_id,
    weekday: l.weekday,
    groupId: l.teaching_group_id,
    staffId: l.staff_id,
    roomId: l.room_id,
    validFrom: l.valid_from,
    validTo: l.valid_to,
  };
}

/** A list of ids in pieces small enough for one address each. */
export function inPieces<T>(ids: readonly T[], size = 150): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < ids.length; i += size) out.push(ids.slice(i, i + size));
  return out;
}

const NO_LABELS: CoverLabels = { sections: {}, lessons: {}, subjects: {}, rooms: {} };

/**
 * One session's bell times, its lessons that have not ended before `from`,
 * and its groups with their Sections; with `words`, also what each is called
 * (the Cover page shows them; "Waiting for you" only counts).
 */
export async function readSession(supabase: Supabase, schoolId: string, session: SessionDates, from: string, words: boolean): Promise<SessionData> {
  const [periods, lessonRows, groupRows, sectionRows, classRows, subjectRows, roomRows] = await Promise.all([
    readPeriods(supabase, schoolId, session.id),
    readLessons(supabase, schoolId, session.id, from),
    allPages((a, b) =>
      supabase.from("teaching_groups").select("id, kind, name, subject_id, closed_on").eq("school_id", schoolId).eq("session_id", session.id).order("id").range(a, b),
    ),
    allPages((a, b) => supabase.from("sections").select("id, name, class_level_id").eq("school_id", schoolId).eq("session_id", session.id).order("id").range(a, b)),
    words ? allPages((a, b) => supabase.from("class_levels").select("id, name, short_name").eq("school_id", schoolId).order("id").range(a, b)) : [],
    words ? allPages((a, b) => supabase.from("subjects").select("id, name").eq("school_id", schoolId).order("id").range(a, b)) : [],
    words ? allPages((a, b) => supabase.from("rooms").select("id, name").eq("school_id", schoolId).order("id").range(a, b)) : [],
  ]);
  // The groups' Sections: the links of this session's Sections only.
  const links = (
    await Promise.all(
      inPieces(sectionRows.map((r) => r.id)).map((ids) =>
        allPages((a, b) =>
          supabase
            .from("teaching_group_sections")
            .select("teaching_group_id, section_id")
            .eq("school_id", schoolId)
            .in("section_id", ids)
            .order("teaching_group_id")
            .order("section_id")
            .range(a, b),
        ),
      ),
    )
  ).flat();
  const classes = new Map(classRows.map((c) => [c.id, c] as const));
  const sections: Record<string, string> = {};
  const classOf = new Map<string, string>();
  for (const s of sectionRows) {
    classOf.set(s.id, s.class_level_id);
    const klass = classes.get(s.class_level_id);
    if (klass) sections[s.id] = sectionLabel({ name: klass.name, shortName: klass.short_name }, s.name);
  }
  const subjectName = new Map(subjectRows.map((s) => [s.id, s.name] as const));
  const sectionsOf = new Map<string, string[]>();
  for (const gs of links) sectionsOf.set(gs.teaching_group_id, [...(sectionsOf.get(gs.teaching_group_id) ?? []), gs.section_id]);
  const lessons: Record<string, string> = {};
  const subjects: Record<string, string> = {};
  const groups: DayGroup[] = groupRows.map((g) => {
    const sectionIds = (sectionsOf.get(g.id) ?? []).sort((a, b) => (sections[a] ?? a).localeCompare(sections[b] ?? b, "en", { numeric: true }));
    if (words) {
      const subject = subjectName.get(g.subject_id) ?? "";
      const what = g.kind === "whole_section" || !g.name ? subject : g.name;
      const named = sectionIds.flatMap((id) => sections[id] ?? []);
      lessons[g.id] = named.length > 0 ? `${what}, ${named.join(", ")}` : what;
      subjects[g.id] = subject;
    }
    return { id: g.id, subjectId: g.subject_id, sectionIds, closedOn: g.closed_on, kind: g.kind };
  });
  return {
    session,
    periods,
    lessons: lessonRows.map(dayLesson),
    groups,
    classOf,
    labels: words ? { sections, lessons, subjects, rooms: Object.fromEntries(roomRows.map((r) => [r.id, r.name])) } : NO_LABELS,
  };
}

function rulesOf(settings: { coverMaxADay: number; coverPrincipal: CoverRules["principal"]; coverOrder: CoverRules["order"] }): CoverRules {
  return { maxADay: settings.coverMaxADay, principal: settings.coverPrincipal, order: settings.coverOrder };
}

/** The first and last days of the day's month. */
export function monthOf(day: string): { from: string; to: string } {
  const from = `${day.slice(0, 8)}01`;
  const next = addDays(`${day.slice(0, 8)}28`, 4);
  return { from, to: addDays(`${next.slice(0, 8)}01`, -1) };
}

/**
 * Whoever teaches in the person's Sections in the session's lessons that
 * begin by `until`: the teachers whose cover the person arranges
 * (arranges_for_staff()).
 */
function teachersHere(data: SessionData, mine: ReadonlySet<string>, until: string): Set<string> {
  const groups = new Map(data.groups.map((g) => [g.id, g] as const));
  return new Set(
    data.lessons
      .filter((l) => l.validFrom <= until && (groups.get(l.groupId)?.sectionIds ?? []).some((s) => mine.has(s)))
      .map((l) => l.staffId),
  );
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
      /**
       * Those away, then the teachers whose last day has passed with their
       * lessons that day nobody has taken over (leftOn set; L6b, #1106).
       */
      teachers: AbsentTeacher[];
      /** Every member of staff's name, past staff included. */
      names: Record<string, string>;
      labels: CoverLabels;
      /**
       * The teachers the person may mark absent: those who teach in their
       * Sections, never themselves, and no one whose last day has passed,
       * each with her last day so the form offers her only up to it
       * (markableOn()). Their own absence is "Can't come",
       * an emergency today and leave on a later day (docs/leave.md).
       */
      markable: MarkableTeacher[];
      /**
       * Of those away on leave, whose leave the person may end: their own, or
       * one they approve today. Only they may mark one back, which ends the
       * leave (withdraw_absence(), leave_end_check()).
       */
      mayEndLeaveOf: string[];
    };

/** A day in the strip above the page, with how many teachers in the person's Sections are away then. */
export type CoverDayPill = { day: string; away: number };

/**
 * The Cover page for one day, today or one of the next 14. The day's own
 * session gives its bell times and lessons; the strip of days counts who is
 * away in the person's Sections, by the lessons of that same session.
 */
export async function readCoverPage(
  // staffId is the person's own staff row, so their own leave is theirs to end; the Rahat bar reads it first and has null for someone with no staff record.
  actor: Pick<StaffActor, "supabase" | "schoolId"> & { staffId: string | null },
  day: string,
  today: string,
  calendars: readonly DatedCalendar[],
): Promise<CoverPage> {
  const { supabase, schoolId } = actor;
  const mine = await sectionsIArrange(supabase, schoolId);
  if (mine.size === 0) return { kind: "not_yours" };
  const last = addDays(today, COVER_AHEAD);
  // The latest day an absence marked here may reach, for whom the person may mark.
  const reach = addDays(last, LONGEST_ABSENCE);
  const month = monthOf(day);
  const [sessions, absences, covers, staff, settings] = await Promise.all([
    sessionsBetween(supabase, schoolId, today, last),
    readAbsences(supabase, schoolId, today, last, { takenBack: true }),
    readCovers(supabase, schoolId, day, day),
    readStaff(supabase, schoolId, day),
    readSchoolSettings(supabase, schoolId),
  ]);
  // The strip counts as the day's list shows (listedFor()): someone marked
  // back today only when that took her out of one of her lessons in the
  // person's Sections, by today's session; an absence is only ever taken back
  // up to now, so a later day counts only those that stand.
  // Each pill counts the teachers of its own day's session, not of the day being viewed: in the fortnight before a new
  // session starts, a teacher who teaches 4-A this session but not the next is away "Today" however the page is viewed (#853).
  const hereBySession = new Map<string, ReadonlySet<string>>();
  const strip = async (known: ReadonlyMap<string, ReadonlySet<string>>, todays: SessionData | null, until: string): Promise<CoverDayPill[]> => {
    const periods = todays?.periods ?? [];
    const taughtToday = todays ? taughtIn(today, todays.lessons, todays.groups, closedSectionsOn(calendars, today, todays.classOf), mine, periods) : [];
    const days = Array.from({ length: COVER_AHEAD + 1 }, (_, i) => addDays(today, i));
    for (const d of days) {
      const s = sessionFor(sessions, d);
      if (s && !known.has(s.id) && !hereBySession.has(s.id)) hereBySession.set(s.id, teachersHere(await readSession(supabase, schoolId, s, d, false), mine, until));
    }
    return days.map((d) => {
      const s = sessionFor(sessions, d);
      // A day no session covers (the gap between two years) is counted by the session being viewed, as the whole strip was.
      const here = (s ? (known.get(s.id) ?? hereBySession.get(s.id)) : [...known.values()][0]) ?? new Set<string>();
      const away = new Set(absences.filter((a) => here.has(a.staffId) && listedFor(a, d, d === today ? taughtToday : [], periods)).map((a) => a.staffId));
      return { day: d, away: away.size };
    });
  };
  const session = sessionFor(sessions, day);
  const current = sessionFor(sessions, today);
  if (!session) {
    // A day in the holidays still shows the strip, counted by today's session.
    const now = current ? await readSession(supabase, schoolId, current, today, false) : null;
    return { kind: "no_session", today, day, days: await strip(new Map(now && current ? [[current.id, teachersHere(now, mine, last)]] : []), now, last) };
  }

  const onLeave = new Set(absences.filter((a) => a.source === "leave" && a.startsOn <= day && day <= a.endsOn).map((a) => a.staffId));
  const [data, monthCovers, approves] = await Promise.all([
    readSession(supabase, schoolId, session, today < day ? today : day, true),
    // "Fewest covers this month" counts only the covers of lessons taught on their days (#868).
    readCountedCovers(supabase, schoolId, month.from, month.to, calendars),
    // Whose leave the person approves, asked only when someone that day is away on leave.
    onLeave.size > 0 ? supabase.rpc("staff_i_approve_leave").then((r) => readData(r) ?? []) : Promise.resolve([] as string[]),
  ]);
  const here = teachersHere(data, mine, reach);
  const todays = !current ? null : current.id === session.id ? data : await readSession(supabase, schoolId, current, today, false);
  const coversThisMonth = coversByStaff(monthCovers);
  const now = day === today ? clockInIndia() : null;
  const dayAbsences = absences.filter((a) => a.startsOn <= day && day <= a.endsOn);
  const closedSections = closedSectionsOn(calendars, day, data.classOf);
  const teachers = buildCoverDay({
    day,
    now,
    periods: data.periods,
    lessons: data.lessons,
    groups: data.groups,
    absences: dayAbsences,
    covers,
    coversThisMonth,
    staff,
    mySections: mine,
    closedSections,
    rules: rulesOf(settings),
  }, { leavers: true });
  const markable = markableOn(staff, here, actor.staffId, today);
  return {
    kind: "day",
    today,
    day,
    days: await strip(new Map([[session.id, here], ...(todays && current ? [[current.id, teachersHere(todays, mine, reach)] as const] : [])]), todays, reach),
    session: { id: session.id, name: session.name },
    periods: data.periods,
    teachers,
    names: Object.fromEntries(staff.map((s) => [s.id, s.name])),
    labels: data.labels,
    markable,
    mayEndLeaveOf: [...new Set(actor.staffId ? [...approves, actor.staffId] : approves)].filter((id) => onLeave.has(id)),
  };
}

/** One day's periods still needing cover in the person's Sections, and whose they are. */
export type CoverNeedDay = { day: string; periods: number; names: string[] };

/**
 * For "Waiting for you": each day from today on with a period in the
 * Sections it reminds the person of (sectionsIAmRemindedOf()) that still needs cover. Most of the time nobody is away,
 * and one read of the absences answers: nothing. Only then does it ask whom
 * the person arranges for and read the days with someone away.
 */
export async function readCoverNeeds(actor: StaffActor, today: string, calendars: readonly DatedCalendar[]): Promise<CoverNeedDay[]> {
  const { supabase, schoolId } = actor;
  const last = addDays(today, COVER_AHEAD);
  const absences = await readAbsences(supabase, schoolId, today, last, { takenBack: true });
  if (absences.length === 0) return [];
  const mine = await sectionsIAmRemindedOf(supabase, schoolId);
  if (mine.size === 0) return [];

  const days = Array.from({ length: COVER_AHEAD + 1 }, (_, i) => addDays(today, i)).filter((d) =>
    absences.some((a) => a.startsOn <= d && d <= a.endsOn),
  );
  const [sessions, covers, staff, settings] = await Promise.all([
    sessionsBetween(supabase, schoolId, today, last),
    readCovers(supabase, schoolId, today, last),
    readStaff(supabase, schoolId, today),
    readSchoolSettings(supabase, schoolId),
  ]);
  // Each session is read once, however many of its days have someone away.
  const read = new Map<string, Promise<SessionData>>();
  const out: CoverNeedDay[] = [];
  const names = new Map(staff.map((s) => [s.id, s.name] as const));
  for (const day of days) {
    const session = sessionFor(sessions, day);
    if (!session) continue;
    if (!read.has(session.id)) read.set(session.id, readSession(supabase, schoolId, session, today, false));
    const data = await read.get(session.id)!;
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

/** A teacher whose lessons in the person's Sections have no teacher on some day from today to 14 days on, and the first such day (#1106). */
export type LeftNeed = { staffId: string; name: string; leftOn: string; from: string };

/**
 * For "Waiting for you": each teacher whose last day has passed, or passes
 * within the next 14 days, and who still has a lesson after it in the
 * person's Sections that nobody has taken over and that has no substitute
 * for its day (leftOnDay()), with the first day such a lesson is still to come. Until someone leaves, one read of the
 * staff with a last day answers: nothing. Only then does it ask whom the
 * person arranges for, and whether a lesson of one of them in the sessions
 * of those days still runs from today. A lesson of an earlier session, which
 * may carry no last day of its own, is not asked.
 */
export async function readLeftNeeds(actor: StaffActor, today: string, calendars: readonly DatedCalendar[]): Promise<LeftNeed[]> {
  const { supabase, schoolId } = actor;
  const last = addDays(today, COVER_AHEAD);
  const leavers = await allPages((a, b) => supabase.from("staff").select("id").eq("school_id", schoolId).lt("left_on", last).order("id").range(a, b));
  if (leavers.length === 0) return [];
  const mine = await sectionsIAmRemindedOf(supabase, schoolId);
  if (mine.size === 0) return [];
  const sessions = await sessionsBetween(supabase, schoolId, today, last);
  if (sessions.length === 0) return [];
  const running = await Promise.all(
    inPieces(leavers.map((s) => s.id)).map(
      async (ids) =>
        readData(
          await supabase
            .from("lessons")
            .select("id")
            .eq("school_id", schoolId)
            .in("session_id", sessions.map((s) => s.id))
            .in("staff_id", ids)
            .or(`valid_to.is.null,valid_to.gte.${today}`)
            .limit(1),
        ) ?? [],
    ),
  );
  if (running.every((r) => r.length === 0)) return [];

  const [absences, staff, covers] = await Promise.all([
    readAbsences(supabase, schoolId, today, last, { takenBack: true }),
    readStaff(supabase, schoolId, today),
    readCovers(supabase, schoolId, today, last),
  ]);
  const names = new Map(staff.map((s) => [s.id, s.name] as const));
  // Each session is read once, however many of its days are looked at.
  const read = new Map<string, Promise<SessionData>>();
  const found = new Map<string, LeftNeed>();
  for (let i = 0; i <= COVER_AHEAD; i++) {
    const day = addDays(today, i);
    const session = sessionFor(sessions, day);
    if (!session) continue;
    if (!read.has(session.id)) read.set(session.id, readSession(supabase, schoolId, session, today, false));
    const data = await read.get(session.id)!;
    const left = leftOnDay({
      day,
      now: day === today ? clockInIndia() : null,
      periods: data.periods,
      lessons: data.lessons,
      groups: data.groups,
      absences: absences.filter((a) => a.startsOn <= day && day <= a.endsOn),
      // A lesson with a substitute confirmed for the day is seen to.
      covers: covers.filter((c) => c.onDate === day),
      staff,
      mySections: mine,
      closedSections: closedSectionsOn(calendars, day, data.classOf),
    });
    for (const t of left) {
      // A period already over today is past helping; the first lesson still to come counts.
      if (found.has(t.staffId) || !t.rows.some((r) => r.status === "nobody")) continue;
      found.set(t.staffId, { staffId: t.staffId, name: names.get(t.staffId) ?? "", leftOn: t.leftOn, from: day });
    }
  }
  return [...found.values()];
}

/** What a teacher's own "Can't come" needs: their absences still to come, today's bell times, and what they teach in the days ahead. */
export type MyAbsences = {
  today: string;
  /** The bell times of today's session; empty when no session covers today. */
  periods: DayPeriod[];
  /** Today's session's last day, after which those bell times name nothing; null when no session covers today. */
  sessionEndsOn: string | null;
  /**
   * For each day from today to 14 days on, the lesson the person teaches in
   * each period ("English, 3-A" by period id), to show beside the period the
   * form offers for that day.
   */
  lessonsByDay: Record<string, Record<string, string>>;
  /** Their absences from today on that have not been withdrawn, the soonest first. */
  absences: DayAbsence[];
  /** Whether they teach any lesson in today's session from today on: only then is the form shown. */
  teaches: boolean;
  /** Their last day at the school, if one is set: the form lets no absence or leave run past it (#1124). */
  leftOn: string | null;
  /** The kinds of leave the school offers, for the form's day ahead, which is leave (docs/leave.md); none when the form is not shown. */
  leaveTypes: LeaveTypeChoice[];
};

/** A few teaching groups with their words ("English, 3-A") and their Sections' Classes, for one teacher's days. */
export async function readGroupLabels(supabase: Supabase, schoolId: string, groupIds: readonly string[]) {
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
  const classOf = new Map(sectionRows.map((s) => [s.id, s.class_level_id] as const));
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
  return { groups, labels, classOf, sectionNames: sectionName };
}

export async function readMyAbsences(actor: Pick<StaffActor, "supabase" | "schoolId" | "staffId">, today: string, calendars: readonly DatedCalendar[]): Promise<MyAbsences> {
  const { supabase, schoolId, staffId } = actor;
  const last = addDays(today, COVER_AHEAD);
  const [sessions, found, me] = await Promise.all([
    sessionsBetween(supabase, schoolId, today, today),
    // Every absence she says starts within 14 days of the day she said it. A
    // leave starting later is on the Leave page and My calendar; one touching
    // the next 14 days shows here, "On leave".
    readAbsences(supabase, schoolId, today, last, { takenBack: false, staffId }),
    supabase.from("staff").select("left_on").eq("id", staffId).eq("school_id", schoolId).maybeSingle(),
  ]);
  const leftOn = readData(me)?.left_on ?? null;
  const absences = found.sort((a, b) => a.startsOn.localeCompare(b.startsOn) || a.createdAt.localeCompare(b.createdAt));
  const session = sessionFor(sessions, today);
  if (!session) return { today, periods: [], sessionEndsOn: null, lessonsByDay: {}, absences, teaches: false, leftOn, leaveTypes: [] };
  const [periods, lessons, leaveTypes] = await Promise.all([
    readPeriods(supabase, schoolId, session.id),
    readLessons(supabase, schoolId, session.id, today, { staffId }),
    readLeaveTypeChoices(supabase, schoolId),
  ]);
  const ahead = lessons.filter((l) => l.valid_from <= last).map(dayLesson);
  const lessonsByDay: Record<string, Record<string, string>> = {};
  if (ahead.length > 0) {
    const { groups, labels, classOf } = await readGroupLabels(supabase, schoolId, [...new Set(ahead.map((l) => l.groupId))]);
    // The session's own bell times name the periods, so the days after it ends are left out.
    for (let d = today; d <= last && d <= session.endsOn; d = addDays(d, 1)) {
      const byPeriod: Record<string, string> = {};
      for (const l of lessonsOn(d, ahead, groups, closedSectionsOn(calendars, d, classOf))) byPeriod[l.periodId] = labels.get(l.groupId) ?? "";
      if (Object.keys(byPeriod).length > 0) lessonsByDay[d] = byPeriod;
    }
  }
  return { today, periods, sessionEndsOn: session.endsOn, lessonsByDay, absences, teaches: lessons.length > 0, leftOn, leaveTypes };
}

/**
 * The person's own lessons and covers from `from` to `to`, for My calendar
 * (lib/timetable/my-lessons.ts; docs/timetable.md, "A teacher's own week"):
 * their lessons in the sessions touching the days, the covers of them that
 * stand, the lessons of others they cover, and their own absences. Lessons,
 * covers, bell times and names are read by all staff, absences by the person
 * herself (staff_absences_read).
 */
export async function readMyLessons(actor: Pick<StaffActor, "supabase" | "schoolId" | "staffId">, from: string, to: string, calendars: readonly DatedCalendar[]): Promise<TeachingSlot[]> {
  const { supabase, schoolId, staffId } = actor;
  /** The covers that stand on the days. */
  function coversBetween() {
    return supabase.from("substitutions").select("id, lesson_id, on_date, kind, staff_id").eq("school_id", schoolId).is("cancelled_at", null).gte("on_date", from).lte("on_date", to);
  }
  const [sessions, absences, theirCovers] = await Promise.all([
    sessionsBetween(supabase, schoolId, from, to),
    readAbsences(supabase, schoolId, from, to, { takenBack: true, staffId }),
    allPages((a, b) => coversBetween().eq("staff_id", staffId).order("id").range(a, b)),
  ]);
  if (sessions.length === 0) return [];
  const bySession = await Promise.all(
    sessions.map(async (s) => {
      const [periods, lessons] = await Promise.all([readPeriods(supabase, schoolId, s.id), readLessons(supabase, schoolId, s.id, from, { staffId })]);
      return { session: { id: s.id, startsOn: s.startsOn, endsOn: s.endsOn, periods }, lessons: lessons.filter((l) => l.valid_from <= to).map((l) => ({ ...dayLesson(l), sessionId: s.id })) };
    }),
  );
  const own = bySession.flatMap((s) => s.lessons);
  const ownIds = new Set(own.map((l) => l.id));
  const otherIds = [...new Set(theirCovers.map((c) => c.lesson_id))].filter((id) => !ownIds.has(id));
  const [coversOfMine, others] = await Promise.all([
    Promise.all(inPieces([...ownIds]).map((ids) => allPages((a, b) => coversBetween().in("lesson_id", ids).order("id").range(a, b)))).then((p) => p.flat()),
    Promise.all(
      inPieces(otherIds).map(
        async (ids) =>
          readData(
            await supabase
              .from("lessons")
              .select("id, session_id, period_id, weekday, teaching_group_id, staff_id, room_id, valid_from, valid_to")
              .eq("school_id", schoolId)
              .in("id", ids),
          ) ?? [],
      ),
    ).then((p) => p.flat().map((l) => ({ ...dayLesson(l), sessionId: l.session_id }))),
  ]);
  const lessons = [...own, ...others];
  if (lessons.length === 0) return [];
  const covers = [...new Map([...theirCovers, ...coversOfMine].map((c) => [c.id, c] as const)).values()];
  const roomIds = [...new Set(lessons.flatMap((l) => (l.roomId ? [l.roomId] : [])))];
  const peopleIds = [...new Set([...covers.map((c) => c.staff_id), ...lessons.map((l) => l.staffId)])];
  const [{ groups, labels, classOf }, rooms, people] = await Promise.all([
    readGroupLabels(supabase, schoolId, [...new Set(lessons.map((l) => l.groupId))]),
    roomIds.length > 0 ? (readData(await supabase.from("rooms").select("id, name").eq("school_id", schoolId).in("id", roomIds)) ?? []) : [],
    readData(await supabase.from("staff").select("id, full_name, email, left_on").eq("school_id", schoolId).in("id", peopleIds)) ?? [],
  ]);
  return teachingSlots({
    staffId,
    from,
    to,
    sessions: bySession.map((s) => s.session),
    lessons,
    groups,
    classOf,
    calendars,
    covers: covers.map((c) => ({ id: c.id, lessonId: c.lesson_id, onDate: c.on_date, kind: c.kind === "substitute" ? "substitute" : "supervision", staffId: c.staff_id })),
    absences,
    lessonWords: Object.fromEntries(labels),
    rooms: Object.fromEntries(rooms.map((r) => [r.id, r.name])),
    names: Object.fromEntries(people.map((p) => [p.id, p.full_name ?? p.email ?? ""])),
    leftOn: Object.fromEntries(people.map((p) => [p.id, p.left_on])),
  });
}

/**
 * One Section's day for the Rahat bar: whether a session covers it, whether
 * the Section belongs to another session than that day's (a day past the end
 * of this session), whether the calendar closes it, its bell times and its
 * lessons.
 */
export type SectionDay = { session: boolean; otherSession: boolean; closed: boolean; periods: DayPeriod[]; lessons: SectionLesson[] };

/**
 * One Section's lessons on one day, period by period, with each lesson's
 * teacher and room and the cover that stands for it (lib/timetable/
 * section-day.ts), for "Who is substituting in 3-A's Period 2?" in the Rahat bar.
 * Lessons, covers, bell times and names are read by all staff; absences are
 * not read, so nothing here says who is away or why.
 */
export async function readSectionDay(supabase: Supabase, schoolId: string, sectionId: string, day: string, calendars: readonly DatedCalendar[]): Promise<SectionDay> {
  const session = sessionFor(await sessionsBetween(supabase, schoolId, day, day), day);
  if (!session) return { session: false, otherSession: false, closed: false, periods: [], lessons: [] };
  const [data, covers] = await Promise.all([readSession(supabase, schoolId, session, day, true), readCovers(supabase, schoolId, day, day)]);
  // Sections belong to one session: a day in the next session has none of this one's lessons.
  if (!data.classOf.has(sectionId)) return { session: true, otherSession: true, closed: false, periods: data.periods, lessons: [] };
  const closed = closedSectionsOn(calendars, day, data.classOf);
  if (closed.has(sectionId)) return { session: true, otherSession: false, closed: true, periods: data.periods, lessons: [] };
  const groupIds = new Set(data.groups.filter((g) => g.sectionIds.includes(sectionId)).map((g) => g.id));
  const lessonIds = new Set(data.lessons.filter((l) => groupIds.has(l.groupId)).map((l) => l.id));
  const theirCovers = covers.filter((c) => lessonIds.has(c.lessonId));
  // Past staff included: a lesson's teacher or its cover may have left since.
  const ids = [...new Set([...data.lessons.filter((l) => lessonIds.has(l.id)).map((l) => l.staffId), ...theirCovers.map((c) => c.staffId)])];
  const people = (
    await Promise.all(inPieces(ids).map(async (piece) => readData(await supabase.from("staff").select("id, full_name, email, left_on").eq("school_id", schoolId).in("id", piece)) ?? []))
  ).flat();
  const lessons = sectionDay({
    day,
    sectionId,
    periods: data.periods,
    lessons: data.lessons,
    groups: data.groups,
    closed,
    covers: theirCovers,
    labels: data.labels.lessons,
    rooms: data.labels.rooms,
    names: new Map(people.map((p) => [p.id, p.full_name ?? p.email ?? ""] as const)),
    // A cover by someone whose last day has passed covers nothing, as on the Cover page.
    leftOn: new Map(people.map((p) => [p.id, p.left_on] as const)),
  });
  return { session: true, otherSession: false, closed: false, periods: data.periods, lessons };
}

/**
 * The covers of today and the next 14 days that concern the person, each
 * with its lesson in words, for telling people (./news.ts): those they cover,
 * those of their own lessons, and those in a Section they are Class teacher
 * of, standing or called off. Covers, lessons, bell times and names are read
 * by all staff. Most days nothing is covered, and one read answers. Each
 * row says whether the school teaches its lesson that day (lessonsOn(), as
 * on My calendar) and whether the calendar closes the day for all of its
 * Sections: a holiday added later calls off nothing (#868), so coverNews()
 * tells nobody of a cover on such a day, standing or called off, while a
 * cover called off for a lesson ended by its group closing or a timetable
 * change still tells why.
 */
export async function readCoverNews(actor: StaffActor, today: string, calendars: readonly DatedCalendar[]): Promise<{ rows: CoverNewsRow[]; classSections: ReadonlySet<string>; registers: ReadonlySet<string> }> {
  const { supabase, schoolId, staffId } = actor;
  const [covers, { classSections }] = await Promise.all([
    allPages((a, b) =>
      supabase
        .from("substitutions")
        .select("id, lesson_id, on_date, kind, staff_id, confirmed_at, confirmed_by, cancelled_at, cancelled_by, cancelled_why, absence_id")
        .eq("school_id", schoolId)
        .gte("on_date", today)
        .lte("on_date", addDays(today, COVER_AHEAD))
        .order("id")
        .range(a, b),
    ),
    readMyClasses(supabase, { schoolId, staffId, today }),
  ]);
  const none = { rows: [], classSections, registers: new Set<string>() };
  if (covers.length === 0) return none;
  const lessonRows = (
    await Promise.all(
      inPieces([...new Set(covers.map((c) => c.lesson_id))]).map(
        async (ids) => readData(await supabase.from("lessons").select("id, period_id, weekday, teaching_group_id, staff_id, room_id, valid_from, valid_to").eq("school_id", schoolId).in("id", ids)) ?? [],
      ),
    )
  ).flat();
  const lessons = new Map(lessonRows.map((l) => [l.id, l] as const));
  // Those the person covers or whose lesson is theirs, or that they confirmed and that went because the teacher is back
  // (./news.ts); then, for a Class teacher, those whose group reaches one of their Sections.
  const mineBack = covers.filter((c) => c.confirmed_by === staffId && c.cancelled_why === "absence_withdrawn");
  const direct = covers.filter((c) => {
    const l = lessons.get(c.lesson_id);
    return (
      l !== undefined &&
      (c.staff_id === staffId ||
        l.staff_id === staffId ||
        mineBack.includes(c) ||
        // A later substitution of the same lesson and day, which says she is away again (./news.ts).
        mineBack.some((m) => m !== c && m.lesson_id === c.lesson_id && m.on_date === c.on_date))
    );
  });
  const rest = covers.filter((c) => lessons.has(c.lesson_id) && !direct.includes(c));
  let inMyClass: typeof covers = [];
  if (classSections.size > 0 && rest.length > 0) {
    const links = (
      await Promise.all(
        inPieces([...new Set(rest.map((c) => lessons.get(c.lesson_id)!.teaching_group_id))]).map(
          async (ids) =>
            readData(
              await supabase.from("teaching_group_sections").select("teaching_group_id").eq("school_id", schoolId).in("section_id", [...classSections]).in("teaching_group_id", ids),
            ) ?? [],
        ),
      )
    ).flat();
    const reach = new Set(links.map((l) => l.teaching_group_id));
    inMyClass = rest.filter((c) => reach.has(lessons.get(c.lesson_id)!.teaching_group_id));
  }
  const theirs = [...direct, ...inMyClass];
  if (theirs.length === 0) return none;
  const used = theirs.map((c) => lessons.get(c.lesson_id)!);
  const groupIds = [...new Set(used.map((l) => l.teaching_group_id))];
  const periodIds = [...new Set(used.map((l) => l.period_id))];
  const roomIds = [...new Set(used.flatMap((l) => (l.room_id ? [l.room_id] : [])))];
  const peopleIds = [...new Set([...theirs.map((c) => c.staff_id), ...used.map((l) => l.staff_id)])];
  const coversToday = theirs.some((c) => c.staff_id === staffId && c.on_date === today && c.cancelled_at === null);
  const [{ groups, labels, sectionNames, classOf }, periods, rooms, people, registerRows] = await Promise.all([
    readGroupLabels(supabase, schoolId, groupIds),
    Promise.all(
      inPieces(periodIds).map(async (ids) => readData(await supabase.from("timetable_periods").select("id, name, starts_at, ends_at").eq("school_id", schoolId).in("id", ids)) ?? []),
    ).then((p) => p.flat()),
    Promise.all(inPieces(roomIds).map(async (ids) => readData(await supabase.from("rooms").select("id, name").eq("school_id", schoolId).in("id", ids)) ?? [])).then((p) => p.flat()),
    Promise.all(inPieces(peopleIds).map(async (ids) => readData(await supabase.from("staff").select("id, full_name, email").eq("school_id", schoolId).in("id", ids)) ?? [])).then((p) => p.flat()),
    coversToday ? (readData(await supabase.rpc("registers_i_cover")) ?? []) : [],
  ]);
  const periodOf = new Map(periods.map((p) => [p.id, p] as const));
  const roomOf = new Map(rooms.map((r) => [r.id, r.name] as const));
  const nameOf = new Map(people.map((p) => [p.id, p.full_name ?? p.email ?? ""] as const));
  const closedOn = new Map<string, Set<string>>();
  const closedSections = (day: string) => {
    if (!closedOn.has(day)) closedOn.set(day, closedSectionsOn(calendars, day, classOf));
    return closedOn.get(day)!;
  };
  const taught = (day: string, l: (typeof lessonRows)[number]) => {
    const dayLesson: DayLesson = { id: l.id, periodId: l.period_id, weekday: l.weekday, groupId: l.teaching_group_id, staffId: l.staff_id, roomId: l.room_id, validFrom: l.valid_from, validTo: l.valid_to };
    return lessonsOn(day, [dayLesson], groups, closedSections(day)).length > 0;
  };
  // As lessonsOn() reads Sections: a group with none is never closed by the calendar.
  const dayClosed = (day: string, l: (typeof lessonRows)[number]) => {
    const sections = groups.get(l.teaching_group_id)?.sectionIds ?? [];
    const closed = closedSections(day);
    return sections.length > 0 && sections.every((s) => closed.has(s));
  };
  const rows: CoverNewsRow[] = theirs.flatMap((c) => {
    const l = lessons.get(c.lesson_id)!;
    const period = periodOf.get(l.period_id);
    if (!period) return [];
    return [
      {
        id: c.id,
        lessonId: c.lesson_id,
        onDate: c.on_date,
        kind: c.kind === "substitute" ? "substitute" : "supervision",
        staffId: c.staff_id,
        confirmedAt: c.confirmed_at,
        confirmedBy: c.confirmed_by,
        cancelledAt: c.cancelled_at,
        cancelledBy: c.cancelled_by,
        cancelledWhy: CALLED_OFF.has(c.cancelled_why as CalledOffWhy) ? (c.cancelled_why as CalledOffWhy) : c.cancelled_at === null ? null : "cancelled",
        teacherId: l.staff_id,
        period: period.name,
        startsAt: shortTime(period.starts_at),
        endsAt: shortTime(period.ends_at),
        lesson: labels.get(l.teaching_group_id) ?? "",
        sections: (groups.get(l.teaching_group_id)?.sectionIds ?? []).map((id) => ({ id, label: sectionNames.get(id) ?? "" })),
        room: l.room_id ? (roomOf.get(l.room_id) ?? null) : null,
        substitute: nameOf.get(c.staff_id) ?? "",
        teacher: nameOf.get(l.staff_id) ?? "",
        taught: taught(c.on_date, l),
        dayClosed: dayClosed(c.on_date, l),
        teacherLeft: c.absence_id === null,
      },
    ];
  });
  // A register open to them as the day's first lesson has its own item in Waiting for you, which says so; the lesson's item opens My calendar.
  return { rows, classSections, registers: new Set(registerRows.filter((r) => r.day === today && r.why !== "first_lesson").map((r) => r.section_id)) };
}

const CALLED_OFF = new Set<CalledOffWhy>(["changed", "absence_withdrawn", "substitute_away", "lesson_ended", "cancelled", "school_closed", "plan_applied", "plan_ended", "notice_plan", "timetable_replaced"]);
