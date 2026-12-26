/**
 * The reads behind the plan for a long leave (docs/leave.md, "The plan for a
 * long leave"; lib/leave/long-leave-plan.ts): which long leaves the person
 * sees a plan for, and the timetable the plan is made from. Rahat only
 * suggests: nothing here writes. Apply, pressed by whoever arranges cover for
 * her classes, is app/actions/leave-plan.ts; what it handed over is read back
 * here from leave_plan_changes (migration 20261121160000), for the plan page
 * and for "For your information".
 *
 * A plan is for whoever approves her leave, from her application on
 * (./read.ts, readLongLeavesIApprove), and for whoever arranges cover for one
 * of her Sections, once it is approved: an approved leave is an absence,
 * which the school's arrangers read (staff_absences_read, migration
 * 20261115060000). The plan names her, her dates, her classes and her
 * colleagues, never the kind of leave or her note (the owner's follow-up A of
 * 17 November 2026), so this file reads no staff_leaves row at all.
 * Lessons, teaching groups, Class teachers, covers and bell times are read by
 * all staff. Unless LONG_LEAVE_PLAN is off, the plan is Rahat's own where it has
 * written one that still holds (./rahat-plan-read.ts), else the one by rules.
 *
 * Server-only. A failed read throws (readData), so a page never shows "nobody
 * can take it" because a read went wrong.
 */

import { readData } from "@/lib/supabase/read-guard";
import { sectionLabel } from "@/lib/school/labels";
import type { StaffActor } from "@/lib/school/staff-actor";
import { addDays, type DatedCalendar } from "@/lib/calendar/days";
import { readSchoolSettings } from "@/lib/settings/read";
import { longLeavePlanEnabled } from "@/lib/feature-flags";
import { coversByStaff } from "@/lib/timetable/cover-count";
import { bookedFor, isLongLeave, partlyFreeGroups, handedLessons, planInputs, planLongLeave, type LongLeavePlan, type PlanRules, type PlanTimetable } from "@/lib/leave/long-leave-plan";
import { allPages, inPieces, monthOf, readCountedCovers, readGroupLabels, readSession, readStaff, sectionsIAmRemindedOf, sectionsIArrange, sessionFor, sessionsBetween } from "../cover/read";
import { readPlanFacts, readRahatPlan, type PlanBase, type RahatPlanView } from "./rahat-plan-read";
import { type MadeFrom, type PlanFacts } from "@/lib/leave/rahat-plan";
import type { PlanNewsRow } from "./plan-news";
import type { ShortenedRow } from "./shortened-news";
import { readLongLeavesIApprove, type LeavePerson, type LongLeave } from "./read";

/** An absence's id, whose it is and the days it spans. */
type AbsenceSpan = { id: string; staff_id: string; starts_on: string; ends_on: string };

/**
 * Those of the absences that are of teachers whose substitutions the person
 * arranges: a teacher with a lesson during it in one of the person's Sections
 * `mine` (as arranges_for_staff() reads it), or a class or Class teacher post
 * of one of them handed over for it.
 */
async function ofTeachersIArrange<A extends AbsenceSpan>(
  supabase: StaffActor["supabase"],
  schoolId: string,
  mine: ReadonlySet<string>,
  absences: readonly A[],
  today: string,
): Promise<A[]> {
  if (absences.length === 0) return [];
  const staffIds = [...new Set(absences.map((r) => r.staff_id))];
  const [lessons, handedOver] = await Promise.all([
    Promise.all(
      inPieces(staffIds).map((ids) =>
        allPages((a, b) =>
          supabase
            .from("lessons")
            .select("staff_id, teaching_group_id, valid_from, valid_to")
            .eq("school_id", schoolId)
            .in("staff_id", ids)
            .or(`valid_to.is.null,valid_to.gte.${today}`)
            .order("id")
            .range(a, b),
        ),
      ),
    ).then((p) => p.flat()),
    // What Apply handed over for these leaves: once her lessons of a group are a colleague's for her leave's days, none of
    // hers runs during it, yet the leave stays the in-charge's to see, with what was applied (the school's arrangers read
    // leave_plan_changes).
    Promise.all(
      inPieces(absences.map((r) => r.id)).map((ids) =>
        allPages((a, b) =>
          supabase
            .from("leave_plan_changes")
            .select("id, absence_id, teaching_group_id, section_id")
            .eq("school_id", schoolId)
            .in("absence_id", ids)
            .order("id")
            .range(a, b),
        ),
      ),
    ).then((p) => p.flat()),
  ]);
  const groupIds = [...new Set([...lessons.map((l) => l.teaching_group_id), ...handedOver.flatMap((c) => (c.teaching_group_id ? [c.teaching_group_id] : []))])];
  const links = (
    await Promise.all(
      inPieces(groupIds).map((ids) =>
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
    )
  ).flat();
  const inMine = new Set(links.filter((l) => mine.has(l.section_id)).map((l) => l.teaching_group_id));
  const mineDuring = (r: A) =>
    lessons.some(
      (l) => l.staff_id === r.staff_id && inMine.has(l.teaching_group_id) && l.valid_from <= r.ends_on && (l.valid_to === null || l.valid_to >= r.starts_on),
    ) ||
    handedOver.some(
      (c) => c.absence_id === r.id && ((c.teaching_group_id !== null && inMine.has(c.teaching_group_id)) || (c.section_id !== null && mine.has(c.section_id))),
    );
  return absences.filter(mineDuring);
}

/**
 * The long leaves, not yet over, of the teachers whose cover the person
 * arranges: approved leave only, by its absence, kept to the teachers with a
 * lesson during it in one of the person's Sections (as arranges_for_staff()
 * reads it). Never their own: an in-charge on leave arranges no cover for
 * herself, as nobody approves their own leave (staff_i_approve_leave()).
 */
export async function readLongLeavesIArrange(actor: Pick<StaffActor, "supabase" | "schoolId" | "staffId">, today: string): Promise<LongLeave[]> {
  const { supabase, schoolId, staffId } = actor;
  const [mine, settings] = await Promise.all([sectionsIArrange(supabase, schoolId), readSchoolSettings(supabase, schoolId)]);
  if (mine.size === 0) return [];
  const absences = (
    await allPages((a, b) =>
      supabase
        .from("staff_absences")
        .select("id, staff_id, starts_on, ends_on")
        .eq("school_id", schoolId)
        .eq("source", "leave")
        .is("withdrawn_at", null)
        .gte("ends_on", today)
        .order("starts_on")
        .order("id")
        .range(a, b),
    )
  ).filter((r) => r.staff_id !== staffId && isLongLeave(r.starts_on, r.ends_on, settings.longLeavePlanDays));
  if (absences.length === 0) return [];

  const theirs = await ofTeachersIArrange(supabase, schoolId, mine, absences, today);
  if (theirs.length === 0) return [];
  const people =
    readData(
      await supabase
        .from("staff")
        .select("id, full_name")
        .eq("school_id", schoolId)
        .in("id", [...new Set(theirs.map((r) => r.staff_id))]),
    ) ?? [];
  const nameOf = new Map(people.map((p) => [p.id, p.full_name ?? "A member of staff"] as const));
  return theirs.map((r) => ({ staffId: r.staff_id, name: nameOf.get(r.staff_id) ?? "A member of staff", startsOn: r.starts_on, endsOn: r.ends_on, waiting: false }));
}

/**
 * Every long leave the person sees a plan for: those of the people whose
 * leave they approve, and those of the teachers whose cover they arrange;
 * one each, the soonest first.
 */
export async function readLongLeavesIPlan(
  actor: Pick<StaffActor, "supabase" | "schoolId" | "staffId">,
  today: string,
  people?: LeavePerson[],
): Promise<PlannedLeave[]> {
  const [approve, arrange] = await Promise.all([readLongLeavesIApprove(actor, today, people), readLongLeavesIArrange(actor, today)]);
  const key = (l: LongLeave) => `${l.staffId}:${l.startsOn}`;
  const arranged = new Set(arrange.map(key));
  const out = new Map<string, PlannedLeave>();
  // An approver's line goes first: it knows whether the leave still waits for a decision. Of two leaves from one day, the first listed.
  for (const l of [...approve, ...arrange]) {
    if (!out.has(key(l))) out.set(key(l), { ...l, arranges: arranged.has(key(l)) });
  }
  return [...out.values()].sort((a, b) => a.startsOn.localeCompare(b.startsOn) || a.name.localeCompare(b.name, "en"));
}

/** A long leave the person sees a plan for, and whether they arrange cover for her classes (so may apply it). */
export type PlannedLeave = LongLeave & { arranges: boolean };

/** One teaching group or Class teacher post Apply handed over for her leave. */
export type AppliedChange = {
  id: string;
  kind: "group" | "class_teacher";
  /** "English, 3-B", or the Section "3-A" for a Class teacher post. */
  label: string;
  /** The colleague who takes it. */
  name: string;
  fromOn: string;
  toOn: string;
  /** Who pressed Apply, and when. */
  byName: string;
  at: string;
};

/** The words a group's line needs: its subject's name and its Sections. */
export type GroupWords = { subject: string; sections: string };

export type LongLeavePlanPage =
  /** No session's timetable reaches her leave, or she teaches nothing then and is Class teacher of no Section. */
  | { kind: "nothing"; leave: LongLeave }
  | {
      kind: "plan";
      leave: LongLeave;
      /** The session whose timetable the plan is made from, and its last day. */
      session: { name: string; endsOn: string };
      /** The first day the plan is for: her first day, or today once her leave is under way. */
      from: string;
      /** Rahat's plan for what is not handed over yet. */
      plan: LongLeavePlan;
      /** The groups nobody is suggested for that a colleague is free for in some periods, never in all. */
      partlyFree: string[];
      groupWords: Record<string, GroupWords>;
      /** Each planned group's Sections, so the page and Apply keep to the Sections the person arranges. */
      groupSections: Record<string, string[]>;
      rules: PlanRules;
      /** What Apply has handed over already, groups first. */
      applied: AppliedChange[];
      /** The first day Apply would hand anything over: her first day, or tomorrow once her leave has begun. */
      applyFrom: string;
      /**
       * Her last day at the school when it falls within her leave, else null: Apply gives nothing back to her after
       * it, and a Class teacher post it hands over ends that day (apply_long_leave_plan()).
       */
      leavesOn: string | null;
      /** Rahat's own plan, once switched on: `plan` is Rahat's when its state is "written", else by rules. */
      rahat?: RahatPlanView;
    };

/**
 * The plan for one long leave, for the rest of it: from her first day, or
 * from today once it is under way. It is made from the timetable of the
 * session that day falls in (or the first to begin after it): her lessons
 * then, her colleagues' lessons, the Class teachers, who else is
 * on leave in the 63 days from it (all of her leave, for Rahat's own plan),
 * the covers each took this month, and the school's cover rules.
 */
export async function readLongLeavePlan(
  actor: Pick<StaffActor, "supabase" | "schoolId">,
  leave: LongLeave,
  today: string,
  calendars: readonly DatedCalendar[],
): Promise<LongLeavePlanPage> {
  const { page, base } = await readPlanAndBase(actor, leave, today, calendars);
  if (page.kind !== "plan" || !base || !longLeavePlanEnabled()) return page;
  const { view, plan } = await readRahatPlan(actor, base, calendars, today);
  if (!plan) return { ...page, rahat: view };
  // Rahat's plan gives a class only to someone who teaches its subject, so only their free periods count here.
  const partlyFree = partlyFreeGroups(plan, base.left.groups, base.left.colleagues, base.rules, { subjectOnly: true });
  return { ...page, plan, partlyFree, rahat: view };
}

/** Everything Rahat's model is given to write one leave's plan (app/api/leave/plan/route.ts); null when there is nothing left to plan. */
export async function readLongLeaveFacts(
  actor: Pick<StaffActor, "supabase" | "schoolId">,
  leave: LongLeave,
  today: string,
  calendars: readonly DatedCalendar[],
): Promise<{ facts: PlanFacts; from: MadeFrom } | null> {
  const { base } = await readPlanAndBase(actor, leave, today, calendars);
  return base ? readPlanFacts(actor, base, calendars) : null;
}

/** The plan by the school's rules, and what it was worked out from. */
async function readPlanAndBase(
  actor: Pick<StaffActor, "supabase" | "schoolId">,
  leave: LongLeave,
  today: string,
  calendars: readonly DatedCalendar[],
): Promise<{ page: LongLeavePlanPage; base: PlanBase | null }> {
  const { supabase, schoolId } = actor;
  const from = leave.startsOn > today ? leave.startsOn : today;
  const sessions = await sessionsBetween(supabase, schoolId, from, leave.endsOn);
  const session = sessionFor(sessions, from) ?? [...sessions].sort((a, b) => a.startsOn.localeCompare(b.startsOn))[0];
  if (!session) return { page: { kind: "nothing", leave }, base: null };

  const month = monthOf(today);
  const firstDay = from > session.startsOn ? from : session.startsOn;
  // What Rahat's own plan was made from is compared over all of her leave, never from today, so no day passing changes it.
  const wholeLeave = longLeavePlanEnabled();
  const wholeDay = leave.startsOn > session.startsOn ? leave.startsOn : session.startsOn;
  // Who else is on leave: staff_on_leave() answers at most 63 days. By the school's rules, the first 63 from the plan's
  // first day; for Rahat's own plan, every day of her leave, so a leave known already never comes into view later.
  const asked: [string, string][] = [];
  const upTo = (day: string) => (leave.endsOn < addDays(day, 62) ? leave.endsOn : addDays(day, 62));
  if (!wholeLeave) asked.push([firstDay, upTo(firstDay)]);
  else for (let day = leave.startsOn; day <= leave.endsOn; day = addDays(day, 63)) asked.push([day, upTo(day)]);
  const applyFrom = leave.startsOn > today ? leave.startsOn : addDays(today, 1);
  const [data, staff, classTeachers, onLeave, monthCovers, settings, appliedRows, arranged, onTheseDays] = await Promise.all([
    readSession(supabase, schoolId, session, wholeLeave ? wholeDay : firstDay, true),
    readStaff(supabase, schoolId, today),
    allPages((a, b) =>
      supabase
        .from("responsibility_assignments")
        .select("staff_id, section_id, valid_from, valid_to")
        .eq("school_id", schoolId)
        .eq("code", "class_teacher")
        .lte("valid_from", wholeLeave ? leave.endsOn : firstDay)
        .or(`valid_to.is.null,valid_to.gte.${wholeLeave ? wholeDay : firstDay}`)
        .order("id")
        .range(a, b),
    ),
    Promise.all(asked.map(([p_from, p_to]) => supabase.rpc("staff_on_leave", { p_school: schoolId, p_from, p_to }).then((r) => readData(r) ?? []))).then((p) => p.flat()),
    // "Fewest covers this month", counted as the Cover page counts them (#868).
    readCountedCovers(supabase, schoolId, month.from, month.to, calendars),
    readSchoolSettings(supabase, schoolId),
    // What Apply has handed over for this leave: every row of hers within its days.
    allPages((a, b) =>
      supabase
        .from("leave_plan_changes")
        .select("id, kind, teaching_group_id, section_id, staff_id, from_on, to_on, applied_by, applied_at, ended_on, lesson_ids")
        .eq("school_id", schoolId)
        .eq("leave_staff_id", leave.staffId)
        // This leave's rows, by the day each began: her leaves never overlap, and one that ends early keeps what was
        // handed over until its own last day.
        .gte("from_on", leave.startsOn)
        .lte("from_on", leave.endsOn)
        .order("applied_at")
        .order("id")
        .range(a, b),
    ),
    // The substitutions already arranged on the days Apply would hand a class over (#1136).
    allPages((a, b) =>
      supabase
        .from("substitutions")
        .select("id, lesson_id, on_date, staff_id")
        .eq("school_id", schoolId)
        .is("cancelled_at", null)
        .gte("on_date", applyFrom > firstDay ? applyFrom : firstDay)
        .lte("on_date", leave.endsOn)
        .order("id")
        .range(a, b),
    ),
    // Every class a long leave's plan handed over for any of these days, whoever's leave: each is an extra period (#1743).
    // By the function, not the table: a Leave approver who arranges no substitutions reads there only the leaves they
    // approve, and would count too few (#1795).
    allPages((a, b) => supabase.rpc("handed_over_periods", { p_school: schoolId, p_from: wholeLeave ? wholeDay : firstDay, p_to: leave.endsOn }).order("id").range(a, b)),
  ]);

  const rules: PlanRules = { maxADay: settings.coverMaxADay, principal: settings.coverPrincipal, order: settings.coverOrder };
  const herLastDay = staff.find((s) => s.id === leave.staffId)?.leftOn ?? null;
  const posts = classTeachers.flatMap((c) => (c.section_id ? [{ staffId: c.staff_id, sectionId: c.section_id, from: c.valid_from, to: c.valid_to }] : []));
  // Given back before the colleague's first day with it (her leave ended early, leave_plan_end()): never handed over.
  const handed = appliedRows.filter((r) => r.ended_on === null || r.ended_on > r.from_on);
  const extra = onTheseDays.filter((r) => r.ended_on === null || r.ended_on > r.from_on);
  // What Apply gave, for its weekday and period: a lesson since ended is not among the session's.
  const recorded = (
    await Promise.all(
      inPieces([...new Set(extra.flatMap((r) => r.lesson_ids))]).map(
        async (ids) => readData(await supabase.from("lessons").select("id, weekday, period_id").eq("school_id", schoolId).in("id", ids)) ?? [],
      ),
    )
  ).flat();
  const timetable: PlanTimetable = {
    staffId: leave.staffId,
    startsOn: firstDay,
    endsOn: leave.endsOn,
    lessons: data.lessons,
    groups: data.groups,
    groupLabels: data.labels.lessons,
    sectionLabels: data.labels.sections,
    staff,
    // Hers on the plan's first day; a colleague's on any day of it, so nobody stands in who is due a Section of their own.
    classTeachers: posts.filter((c) => (c.to === null || c.to >= firstDay) && (c.staffId !== leave.staffId || c.from <= firstDay)),
    away: new Set(onLeave.filter((l) => l.ends_on >= firstDay).map((l) => l.staff_id)),
    coversThisMonth: coversByStaff(monthCovers),
    booked: bookedFor(leave.staffId, arranged.map((c) => ({ lessonId: c.lesson_id, onDate: c.on_date, staffId: c.staff_id })), data.lessons),
    // One given back early ends the day before it is the teacher's again.
    handed: extra.map((r) => ({
      fromStaffId: r.leave_staff_id,
      groupId: r.teaching_group_id,
      from: r.from_on,
      to: r.ended_on ? addDays(r.ended_on, -1) : r.to_on,
      lessonIds: r.lesson_ids,
    })),
    recorded: recorded.map((l) => ({ id: l.id, weekday: l.weekday, periodId: l.period_id })),
  };
  const inputs = planInputs(timetable);
  // What is handed over is no longer planned: once her leave has begun, a group handed over from tomorrow still runs today.
  const handedGroups = new Set(handed.flatMap((r) => (r.kind === "group" && r.teaching_group_id ? [r.teaching_group_id] : [])));
  const handedPosts = new Set(handed.flatMap((r) => (r.kind === "class_teacher" && r.section_id ? [r.section_id] : [])));
  inputs.groups = inputs.groups.filter((g) => !handedGroups.has(g.groupId));
  inputs.sections = inputs.sections.filter((sec) => !handedPosts.has(sec.sectionId));
  // Whoever took a post of hers is Class teacher of it already, though it begins only tomorrow: they stand in for no other.
  const standInOf = new Map(handed.flatMap((r) => (r.kind === "class_teacher" && r.section_id ? [[r.section_id, r.staff_id] as const] : [])));
  inputs.colleagues = inputs.colleagues.map((c) => ({ ...c, classTeacherOf: new Set([...c.classTeacherOf, ...[...standInOf].flatMap(([section, staff]) => (staff === c.staffId ? [section] : []))]) }));
  if (inputs.groups.length === 0 && inputs.sections.length === 0 && handed.length === 0) return { page: { kind: "nothing", leave }, base: null };

  const nameOf = new Map(staff.map((p) => [p.id, p.name] as const));
  const applied: AppliedChange[] = handed
    .map((r) => ({
      id: r.id,
      kind: r.kind === "class_teacher" ? ("class_teacher" as const) : ("group" as const),
      label: (r.kind === "class_teacher" ? data.labels.sections[r.section_id ?? ""] : data.labels.lessons[r.teaching_group_id ?? ""]) ?? "",
      name: nameOf.get(r.staff_id) ?? "",
      fromOn: r.from_on,
      // The colleague's last day with it: the day before it is hers again, once her leave ended early.
      toOn: r.ended_on ? addDays(r.ended_on, -1) : r.to_on,
      byName: nameOf.get(r.applied_by) ?? "",
      at: r.applied_at,
    }))
    .sort((a, b) => (a.kind === b.kind ? a.label.localeCompare(b.label, "en", { numeric: true }) : a.kind === "group" ? -1 : 1));

  const groupWords: Record<string, GroupWords> = {};
  for (const g of inputs.groups) {
    groupWords[g.groupId] = {
      subject: data.labels.subjects[g.groupId] ?? "",
      sections: g.sectionIds.flatMap((id) => data.labels.sections[id] ?? []).join(", "),
    };
  }
  const leavesOn = herLastDay !== null && herLastDay <= leave.endsOn ? herLastDay : null;
  // Before Apply: a class handed over still counts as hers, so handing one over never makes the rest's plan out of date.
  const takerOf = new Map(handed.flatMap((r) => (r.kind === "group" && r.teaching_group_id ? [[r.teaching_group_id, r.staff_id] as const] : [])));
  // Only what was handed over: a period of the group the colleague already taught stays theirs.
  const wasHanded = handedLessons({ ...timetable, handed: timetable.handed?.filter((h) => h.fromStaffId === leave.staffId) });
  const beforeApply = (startsOn: string, classTeachers: PlanTimetable["classTeachers"]) => planInputs({
    ...timetable,
    startsOn,
    lessons: timetable.lessons.map((l) => (takerOf.get(l.groupId) === l.staffId && wasHanded(l) ? { ...l, staffId: leave.staffId } : l)),
    classTeachers: classTeachers.map((c) => (standInOf.get(c.sectionId) === c.staffId ? { ...c, staffId: leave.staffId } : c)),
    away: new Set(),
    // A substitution is booked for one day, and no day passing may change what this is compared by.
    booked: [],
  });
  const whole = beforeApply(wholeDay, posts);
  const nowBefore = beforeApply(firstDay, timetable.classTeachers);
  const base: PlanBase = {
    leave,
    from: firstDay,
    sessionEndsOn: session.endsOn,
    leavesOn,
    rules,
    left: inputs,
    whole,
    awayEver: new Set(onLeave.map((l) => l.staff_id)),
    away: timetable.away,
    booked: timetable.booked ?? [],
    handed: [...takerOf].map(([groupId, staffId]) => ({
      groupId,
      label: data.labels.lessons[groupId] ?? "",
      subjectId: data.groups.find((g) => g.id === groupId)?.subjectId ?? "",
      staffId,
      name: nameOf.get(staffId) ?? "",
      slots: nowBefore.groups.find((g) => g.groupId === groupId)?.slots ?? [],
    })),
    handedPosts: standInOf,
    classOf: data.classOf,
    sectionLabels: data.labels.sections,
    periodNames: new Map(data.periods.map((p) => [p.id, p.name] as const)),
  };
  const plan = planLongLeave(inputs.groups, inputs.sections, inputs.colleagues, rules);
  const page: LongLeavePlanPage = {
    kind: "plan",
    leave,
    session: { name: session.name, endsOn: session.endsOn },
    from: firstDay,
    plan,
    partlyFree: partlyFreeGroups(plan, inputs.groups, inputs.colleagues, rules),
    groupWords,
    groupSections: Object.fromEntries(inputs.groups.map((g) => [g.groupId, [...g.sectionIds]])),
    rules,
    applied,
    applyFrom,
    leavesOn,
  };
  return { page, base };
}

/** A few Sections in words ("3-A"), for Apply's news. */
async function readSectionWords(supabase: StaffActor["supabase"], schoolId: string, ids: readonly string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const [sections, classes] = await Promise.all([
    supabase.from("sections").select("id, name, class_level_id").eq("school_id", schoolId).in("id", [...ids]).then((r) => readData(r) ?? []),
    supabase.from("class_levels").select("id, name, short_name").eq("school_id", schoolId).then((r) => readData(r) ?? []),
  ]);
  const classOf = new Map(classes.map((c) => [c.id, c] as const));
  return new Map(
    sections.flatMap((sec) => {
      const klass = classOf.get(sec.class_level_id);
      return klass ? [[sec.id, sectionLabel({ name: klass.name, shortName: klass.short_name }, sec.name)] as const] : [];
    }),
  );
}

/**
 * Apply's news for the person since a moment (./plan-news.ts): the groups and
 * Class teacher posts handed to them for a colleague's leave, and, when the
 * leave is theirs, every one handed over; and those given back to her since
 * then, when her leave ended early. By the person's own staff row,
 * whatever else of the school's they may read; the words from the groups',
 * Sections' and staff's own rows, which every member of staff reads.
 */
export async function readPlanNews(actor: Pick<StaffActor, "supabase" | "schoolId" | "staffId">, since: string): Promise<PlanNewsRow[]> {
  const { supabase, schoolId, staffId } = actor;
  const rows =
    readData(
      await supabase
        .from("leave_plan_changes")
        .select("id, kind, teaching_group_id, section_id, leave_staff_id, staff_id, from_on, to_on, applied_by, applied_at, ended_on, ended_at")
        .eq("school_id", schoolId)
        .or(`staff_id.eq.${staffId},leave_staff_id.eq.${staffId}`)
        // Applied since then, or given back to her since then: a long leave can end early months after Apply.
        .or(`applied_at.gte.${since},ended_at.gte.${since}`)
        // Newest first, so a long list loses its oldest rows, never the latest press.
        .order("applied_at", { ascending: false })
        .order("id")
        .limit(200),
    ) ?? [];
  if (rows.length === 0) return [];
  const groupIds = [...new Set(rows.flatMap((r) => (r.kind === "group" && r.teaching_group_id ? [r.teaching_group_id] : [])))];
  const sectionIds = [...new Set(rows.flatMap((r) => (r.kind === "class_teacher" && r.section_id ? [r.section_id] : [])))];
  const peopleIds = [...new Set(rows.flatMap((r) => [r.leave_staff_id, r.staff_id, r.applied_by]))];
  const [groups, sections, people] = await Promise.all([
    groupIds.length > 0 ? readGroupLabels(supabase, schoolId, groupIds).then((g) => g.labels) : new Map<string, string>(),
    readSectionWords(supabase, schoolId, sectionIds),
    supabase
      .from("staff")
      .select("id, full_name, email")
      .eq("school_id", schoolId)
      .in("id", peopleIds)
      .then((r) => readData(r) ?? []),
  ]);
  const nameOf = new Map(people.map((p) => [p.id, p.full_name ?? p.email ?? "A member of staff"] as const));
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind === "class_teacher" ? ("class_teacher" as const) : ("group" as const),
    label: (r.kind === "class_teacher" ? sections.get(r.section_id ?? "") : groups.get(r.teaching_group_id ?? "")) ?? "",
    sectionId: r.section_id,
    leaveStaffId: r.leave_staff_id,
    leaveName: nameOf.get(r.leave_staff_id) ?? "A member of staff",
    staffId: r.staff_id,
    staffName: nameOf.get(r.staff_id) ?? "A member of staff",
    fromOn: r.from_on,
    toOn: r.to_on,
    appliedBy: r.applied_by,
    appliedByName: nameOf.get(r.applied_by) ?? "A member of staff",
    appliedAt: r.applied_at,
    endedOn: r.ended_on,
    endedAt: r.ended_at,
  }));
}

/**
 * The leaves, since a moment, whose last day was brought forward, of the
 * teachers whose substitutions the person arranges (./shortened-news.ts):
 * by the absence's own record of it, which the school's arrangers read. Never
 * her own, nor one the person shortened themselves, nor one she has since
 * come back from altogether (the Substitution page shows that).
 */
export async function readShortenedIArrange(actor: Pick<StaffActor, "supabase" | "schoolId" | "staffId">, since: string, today: string): Promise<ShortenedRow[]> {
  const { supabase, schoolId, staffId } = actor;
  // The Sections Rahat tells the person about (sectionsIAmRemindedOf()): the admin, who may
  // arrange every Section, is told only where nobody else arranges (the owner, 13 December 2026).
  const mine = await sectionsIAmRemindedOf(supabase, schoolId);
  if (mine.size === 0) return [];
  const rows = (
    readData(
      await supabase
        .from("staff_absences")
        .select("id, staff_id, starts_on, ends_on, ends_on_was, shortened_at, shortened_by")
        .eq("school_id", schoolId)
        .eq("source", "leave")
        .is("withdrawn_at", null)
        .gte("shortened_at", since)
        .neq("staff_id", staffId)
        .neq("shortened_by", staffId)
        .order("shortened_at", { ascending: false })
        .order("id")
        .limit(100),
    ) ?? []
  ).flatMap((r) => (r.ends_on_was && r.shortened_at && r.shortened_by ? [{ ...r, ends_on_was: r.ends_on_was, shortened_at: r.shortened_at, shortened_by: r.shortened_by }] : []));
  // Her lessons during the leave as it was approved: the days given up are the ones the in-charge had arranged for.
  const theirs = await ofTeachersIArrange(
    supabase,
    schoolId,
    mine,
    rows.map((r) => ({ ...r, ends_on: r.ends_on_was, now_ends_on: r.ends_on })),
    today,
  );
  if (theirs.length === 0) return [];
  const people =
    readData(
      await supabase
        .from("staff")
        .select("id, full_name")
        .eq("school_id", schoolId)
        .in("id", [...new Set(theirs.flatMap((r) => [r.staff_id, r.shortened_by]))]),
    ) ?? [];
  const nameOf = new Map(people.map((p) => [p.id, p.full_name ?? "A member of staff"] as const));
  return theirs.map((r) => ({
    absenceId: r.id,
    staffId: r.staff_id,
    name: nameOf.get(r.staff_id) ?? "A member of staff",
    endsOn: r.now_ends_on,
    endsOnWas: r.ends_on_was,
    shortenedAt: r.shortened_at,
    byName: r.shortened_by === r.staff_id ? null : (nameOf.get(r.shortened_by) ?? "A member of staff"),
  }));
}
