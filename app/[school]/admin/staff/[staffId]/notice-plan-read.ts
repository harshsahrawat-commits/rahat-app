/**
 * The read behind the plan for the notice period (docs/leaving.md, "The plan
 * for the notice period"; lib/leaving/notice-plan.ts): once a member of
 * staff has a last day, how their classes and Class teacher posts carry on
 * from the day after it. Rahat only proposes: nothing here writes. Apply,
 * the admin's alone, is app/actions/notice-plan.ts, and what it handed over
 * is read back here from notice_plan_changes (migration 20261201120000).
 *
 * The plan is made from the timetable of the session the handover day falls
 * in (or the first to begin after it): everyone's lessons then, her Class
 * teacher posts on her last day and everyone's from the handover day on, the
 * substitutions each colleague took this
 * month and the school's substitution rules. A class or post Apply has
 * handed over already is not planned again.
 *
 * Server-only, for the admin's page of the person in School set-up. A
 * failed read throws (readData), so the page never shows "nobody can take
 * it" because a read went wrong.
 */

import { addDays, type DatedCalendar } from "@/lib/calendar/days";
import { classTeachersForPlan, handoverDay, lessonsLeftToPlan, noticePlan, type NoticePlan } from "@/lib/leaving/notice-plan";
import type { PlanRules } from "@/lib/leave/long-leave-plan";
import { readSchoolSettings } from "@/lib/settings/read";
import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { coversByStaff } from "@/lib/timetable/cover-count";
import { isoWeekday, type DayLesson } from "@/lib/timetable/cover-day";
import { markTemporary, type LeavePlanRead, type NoticePlanRead } from "@/lib/timetable/upload";
import { allPages, inPieces, monthOf, readCountedCovers, readSession, readStaff, sessionFor, sessionsBetween } from "../../../cover/read";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

/** One class or Class teacher post Apply handed over, as it stands now. */
export type NoticeHandedOver = {
  id: string;
  kind: "group" | "class_teacher";
  /** "Hindi, 6-A", or the Section "6-B" for a Class teacher post. */
  label: string;
  /** The colleague who takes it, and from which day. */
  name: string;
  fromOn: string;
  /** "kept" when a moved last day could not move it, so the admin changes it in the timetable. */
  kept: boolean;
};

export type NoticePlanPage =
  /** No last day, no session's timetable reaches the handover day, or nothing of hers runs after her last day. */
  | { kind: "nothing" }
  | {
      kind: "plan";
      leftOn: string;
      /** The session whose timetable the plan is made from. */
      session: { name: string; endsOn: string };
      plan: NoticePlan;
      rules: PlanRules;
      /** What Apply has handed over already, classes first. */
      handedOver: NoticeHandedOver[];
      /** The session's periods by name ("Period 3"), for the swaps in words. */
      periodNames: Record<string, string>;
    };

/** The plan for the notice period of one member of staff, for the admin. */
export async function readNoticePlan(
  supabase: ServerSupabase,
  schoolId: string,
  staffId: string,
  today: string,
  calendars: readonly DatedCalendar[],
): Promise<NoticePlanPage> {
  const her = readData(await supabase.from("staff").select("id, left_on").eq("school_id", schoolId).eq("id", staffId).maybeSingle());
  if (!her?.left_on) return { kind: "nothing" };
  const leftOn = her.left_on;
  const from = handoverDay(leftOn, today);

  // The session the handover day falls in, or the first to begin after it (a last day at a session's end).
  const sessions = await sessionsBetween(supabase, schoolId, from, addDays(from, 366));
  const session = sessionFor(sessions, from) ?? [...sessions].sort((a, b) => a.startsOn.localeCompare(b.startsOn))[0];
  if (!session) return { kind: "nothing" };

  const month = monthOf(today);
  const [data, staff, joined, booked, posts, monthCovers, settings, changes, leavePlans] = await Promise.all([
    readSession(supabase, schoolId, session, from, true),
    readStaff(supabase, schoolId, today),
    allPages((a, b) => supabase.from("staff").select("id, joined_on").eq("school_id", schoolId).order("id").range(a, b)),
    // Substitutions arranged from the handover day on: the timetable's guard counts their periods busy.
    readBooked(supabase, schoolId, from),
    // Every Class teacher post not ended before her last day, whatever day it begins: hers on that day are the
    // ones the plan hands on, and anyone's from the handover day on decides who is free (classTeachersForPlan()).
    allPages((a, b) =>
      supabase
        .from("responsibility_assignments")
        .select("staff_id, section_id, valid_from, valid_to")
        .eq("school_id", schoolId)
        .eq("code", "class_teacher")
        .or(`valid_to.is.null,valid_to.gte.${leftOn}`)
        .order("id")
        .range(a, b),
    ),
    // "Fewest substitutions this month", counted as the Substitution page counts them (#868).
    readCountedCovers(supabase, schoolId, month.from, month.to, calendars),
    readSchoolSettings(supabase, schoolId),
    allPages((a, b) =>
      supabase
        .from("notice_plan_changes")
        .select("id, kind, teaching_group_id, section_id, staff_id, from_on, last_change, made_lessons, whole_lessons")
        .eq("school_id", schoolId)
        .eq("leaver_id", staffId)
        .neq("last_change", "given_back")
        .order("applied_at")
        .order("id")
        .range(a, b),
    ),
    // What a long leave's plan gave colleagues for days not yet over (#1766).
    allPages((a, b) =>
      supabase
        .from("leave_plan_changes")
        .select("id, staff_id, teaching_group_id, from_on, to_on, ended_on, lesson_ids")
        .eq("school_id", schoolId)
        .eq("kind", "group")
        .gte("to_on", from)
        .order("id")
        .range(a, b),
    ),
  ]);
  const notices = changes.flatMap((c) => (c.kind === "group" ? [{ ...c, leaver_id: staffId }] : []));
  const { lentByLeave, handedOn } = await readHandedLessons(supabase, schoolId, from, data.lessons, leavePlans, notices);

  const handed = changes.filter((c) => c.kind === "group" || c.kind === "class_teacher");
  const handedGroups = new Set(handed.flatMap((c) => (c.kind === "group" && c.teaching_group_id ? [c.teaching_group_id] : [])));
  const handedPosts = new Set(handed.flatMap((c) => (c.kind === "class_teacher" && c.section_id ? [c.section_id] : [])));

  const joinedOn = new Map(joined.map((p) => [p.id, p.joined_on] as const));

  // Subject names by subject, from the groups' own words.
  const subjectNames: Record<string, string> = {};
  for (const g of data.groups) if (data.labels.subjects[g.id]) subjectNames[g.subjectId] = data.labels.subjects[g.id];

  const rules: PlanRules = { maxADay: settings.coverMaxADay, principal: settings.coverPrincipal, order: settings.coverOrder };
  const plan = noticePlan(
    {
      staffId,
      // Apply's own day (apply_notice_plan()): the plan leaves out a colleague who joins later.
      handoverOn: from,
      sessionEndsOn: session.endsOn,
      periods: data.periods.map((p) => p.id),
      // Her lessons of a class handed over already are no longer hers to plan, even when its colleague begins later.
      lessons: lessonsLeftToPlan(data.lessons, staffId, handedGroups),
      groups: data.groups,
      groupLabels: data.labels.lessons,
      sectionLabels: data.labels.sections,
      subjectNames,
      lentByLeave,
      handedOn,
      staff: staff.map((p) => ({ ...p, joinedOn: joinedOn.get(p.id) ?? null })),
      booked,
      classTeachers: classTeachersForPlan(
        staffId,
        leftOn,
        from,
        posts.flatMap((c) => (c.section_id ? [{ staffId: c.staff_id, sectionId: c.section_id, validFrom: c.valid_from, validTo: c.valid_to }] : [])),
        handedPosts,
      ),
      coversThisMonth: coversByStaff(monthCovers),
    },
    rules,
  );
  if (plan.groups.length === 0 && plan.nextClassTeacher.length === 0 && handed.length === 0) return { kind: "nothing" };

  const nameOf = new Map(staff.map((p) => [p.id, p.name] as const));
  const handedOver: NoticeHandedOver[] = handed
    .map((c) => ({
      id: c.id,
      kind: c.kind === "class_teacher" ? ("class_teacher" as const) : ("group" as const),
      label: (c.kind === "class_teacher" ? data.labels.sections[c.section_id ?? ""] : data.labels.lessons[c.teaching_group_id ?? ""]) ?? "",
      name: nameOf.get(c.staff_id) ?? "",
      fromOn: c.from_on,
      kept: c.last_change === "kept",
    }))
    .sort((a, b) => (a.kind === b.kind ? a.label.localeCompare(b.label, "en", { numeric: true }) : a.kind === "group" ? -1 : 1));

  const periodNames = Object.fromEntries(data.periods.map((p) => [p.id, p.name] as const));
  return { kind: "plan", leftOn, session: { name: session.name, endsOn: session.endsOn }, plan, rules, handedOver, periodNames };
}

/**
 * The lessons still a long leave plan's, and the ones still where this
 * leaver's own Apply put them: the lesson recorded, or what the admin made of
 * it since (markTemporary(), as the timetable upload tells it). A recorded
 * lesson may have ended since, so they are read by their ids.
 */
async function readHandedLessons(
  supabase: ServerSupabase,
  schoolId: string,
  from: string,
  running: readonly DayLesson[],
  plans: readonly LeavePlanRead[],
  notices: readonly NoticePlanRead[],
): Promise<{ lentByLeave: Set<string>; handedOn: Set<string> }> {
  const ids = [...new Set([...plans.flatMap((p) => p.lesson_ids), ...notices.flatMap((n) => [...n.made_lessons, ...n.whole_lessons])])];
  if (ids.length === 0) return { lentByLeave: new Set(), handedOn: new Set() };
  const recorded = (
    await Promise.all(
      inPieces(ids).map(
        async (piece) =>
          readData(await supabase.from("lessons").select("id, staff_id, teaching_group_id, period_id, weekday, valid_from, valid_to").eq("school_id", schoolId).in("id", piece)) ?? [],
      ),
    )
  ).flat();
  const current = running.map((l) => ({
    id: l.id,
    staff_id: l.staffId,
    teaching_group_id: l.groupId,
    period_id: l.periodId,
    weekday: l.weekday,
    valid_from: l.validFrom,
    valid_to: l.validTo,
  }));
  const runningIds = new Set(current.map((l) => l.id));
  const marked = markTemporary([...current, ...recorded.filter((l) => !runningIds.has(l.id))], from, plans, notices);
  return {
    lentByLeave: new Set(marked.flatMap((l) => (l.temporary ? [l.id] : []))),
    handedOn: new Set(marked.flatMap((l) => (l.handedFrom ? [l.id] : []))),
  };
}

/**
 * Each substitution arranged from a day on, as the period of the week its
 * substitute is booked in. One for her own lessons counts too: Apply calls it
 * off only class by class, after it has moved a swap's lessons, so until then
 * the timetable's guard still counts its substitute busy.
 */
async function readBooked(supabase: ServerSupabase, schoolId: string, from: string): Promise<{ staffId: string; weekday: number; periodId: string }[]> {
  const covers = await allPages((a, b) =>
    supabase
      .from("substitutions")
      .select("id, lesson_id, on_date, staff_id")
      .eq("school_id", schoolId)
      .is("cancelled_at", null)
      .gte("on_date", from)
      .order("id")
      .range(a, b),
  );
  if (covers.length === 0) return [];
  const lessons = (
    await Promise.all(
      inPieces([...new Set(covers.map((c) => c.lesson_id))]).map((ids) =>
        allPages((a, b) => supabase.from("lessons").select("id, period_id").eq("school_id", schoolId).in("id", ids).order("id").range(a, b)),
      ),
    )
  ).flat();
  const periodOf = new Map(lessons.map((l) => [l.id, l.period_id] as const));
  return covers.flatMap((c) => {
    const periodId = periodOf.get(c.lesson_id);
    return periodId ? [{ staffId: c.staff_id, weekday: isoWeekday(c.on_date), periodId }] : [];
  });
}
