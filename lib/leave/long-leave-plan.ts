/**
 * The plan for a long leave, made by rules (docs/leave.md, "Still to
 * build"; the owner's decision 5 and his answer B(c) of 17 November 2026):
 * when a teacher is away for the school's long-leave length or more (15
 * days unless it chose another, School set-up › Leave), Rahat suggests to
 * whoever approves her leave and to whoever arranges cover for her classes
 * who takes each of her teaching groups for those weeks, who stands in as
 * Class teacher of her Section, and how many periods a week nobody is free
 * for, which the school decides (22 December 2026). Rahat only suggests: nothing here changes anything.
 *
 * The rules, the cover suggestion's (lib/timetable/suggest.ts) for a whole
 * group at a time, so a class keeps one teacher:
 *
 *   - someone free in every period of the group's week, after what this
 *     plan has already given them, who already teaches that subject or that
 *     Section; in the school's cover order (cover_order), either those who
 *     know the class best first (the subject and the Section, then the
 *     subject, then the Section) and then the fewest periods given by this
 *     plan and covers this month together, or the fewest first and then who
 *     knows it best. Unlike one period's cover, which puts the Section first,
 *     the subject comes before the Section here: for weeks on end the class
 *     needs its subject taught (the leave brief's "a teacher of English");
 *   - at most the school's "covers a day" of extra periods on any one day;
 *   - never the principal, unless the school lets Rahat suggest the
 *     principal when nobody else can;
 *   - the groups with the most periods are planned first, since they are
 *     the hardest to place;
 *   - a Class teacher stand-in is whoever teaches that Section the most
 *     periods a week, is Class teacher of no other Section and stands in for
 *     no other of hers (a Section has one Class teacher at a time and Rahat
 *     has no co-class teacher: docs/school-architecture.md).
 *
 * This is the plan where Rahat's own (./rahat-plan.ts, written by a model;
 * the owner's answer F-279) is switched off, not written yet, failed, or out
 * of date. Both choose from the same people (groupCandidates(),
 * standInCandidates()), so neither can suggest someone who is teaching then.
 *
 * Pure: no Supabase, no React, so it is tested alone.
 */

import type { CoverOrder, CoverPrincipal } from "@/lib/settings/registry";
import { daysBetween } from "@/lib/calendar/days";
import { isoWeekday, type DayGroup, type DayLesson } from "@/lib/timetable/cover-day";

/**
 * Whether a leave from `startsOn` to `endsOn` is long enough for a plan: the
 * school's long_leave_plan_days or more, every day counted (15 unless the
 * school chose another, audit F-278). apply_long_leave_plan() refuses a
 * shorter one by the same count.
 */
export function isLongLeave(startsOn: string, endsOn: string, planDays: number): boolean {
  return daysBetween(startsOn, endsOn) + 1 >= planDays;
}

/** One period of the week: Monday is 1. */
export type PlanSlot = { weekday: number; periodId: string };

export const slotKey = (s: PlanSlot) => `${s.weekday}:${s.periodId}`;

/** One of her teaching groups, with its periods in her week. */
export type HerGroup = {
  groupId: string;
  /** "English, 3-B". */
  label: string;
  subjectId: string;
  sectionIds: readonly string[];
  slots: readonly PlanSlot[];
};

/** A Section she is Class teacher of on the leave's first day. */
export type HerSection = {
  sectionId: string;
  /** "3-A". */
  label: string;
};

/** Someone who might take her work: a colleague at work through her leave. */
export type PlanColleague = {
  staffId: string;
  name: string;
  isPrincipal: boolean;
  /** The periods of the week they are not free in (slotKey): those they teach and those they are booked in as a substitute. */
  busy: ReadonlySet<string>;
  /** The Sections and subjects they teach, and how many periods a week in each Section. */
  sections: ReadonlySet<string>;
  subjects: ReadonlySet<string>;
  periodsInSection: ReadonlyMap<string, number>;
  /** The Sections they are Class teacher of on some day the plan is for: one saved to begin later counts already. */
  classTeacherOf: ReadonlySet<string>;
  /** How many periods a week they teach; `busy` also holds those they are booked in as a substitute. */
  teaches?: number;
  /** Covers confirmed for them this month. */
  coversThisMonth: number;
  /** The periods handed to them already, by the plan for this or another long leave, which count towards the day's extra periods (#1598, #1743). */
  handed?: readonly PlanSlot[];
  /** Every period of the week a handed-over lesson of theirs is ever in, on any date: none of them is a swap's to move. */
  handedEver?: ReadonlySet<string>;
};

export type PlanRules = { maxADay: number; principal: CoverPrincipal; order: CoverOrder };

/** How a colleague knows a group: the subject and one of its Sections, the subject, or one of its Sections. */
export type Knows = "subject_and_section" | "subject" | "section";

export type GroupPlan = {
  groupId: string;
  label: string;
  periodsAWeek: number;
  /** Who Rahat suggests takes it, or null when nobody can within the rules. */
  takenBy: { staffId: string; name: string; knows: Knows } | null;
  /** Rahat's own one-line reason, when its model wrote the plan; the rules' plan words its reason from `knows`. */
  reason?: string;
};

export type ClassTeacherPlan = {
  sectionId: string;
  label: string;
  /** Who Rahat suggests stands in, with the periods a week they teach the Section, or null when nobody can. */
  standIn: { staffId: string; name: string; periodsAWeek: number } | null;
  /** As on GroupPlan. */
  reason?: string;
};

export type LongLeavePlan = {
  groups: GroupPlan[];
  classTeacher: ClassTeacherPlan[];
  /** Her periods a week that nobody is suggested for: the school decides. */
  periodsLeft: number;
};

export function knows(c: PlanColleague, g: HerGroup): Knows | null {
  const subject = c.subjects.has(g.subjectId);
  const section = g.sectionIds.some((s) => c.sections.has(s));
  if (subject && section) return "subject_and_section";
  if (subject) return "subject";
  return section ? "section" : null;
}

const KNOWS_RANK: Record<Knows, number> = { subject_and_section: 3, subject: 2, section: 1 };

const byName = (a: { name: string; staffId: string }, b: { name: string; staffId: string }) => a.name.localeCompare(b.name, "en") || a.staffId.localeCompare(b.staffId);

/** How many of a group's periods fall on each weekday. */
export function periodsPerDay(slots: readonly PlanSlot[]): Map<number, number> {
  const days = new Map<number, number>();
  for (const s of slots) days.set(s.weekday, (days.get(s.weekday) ?? 0) + 1);
  return days;
}

/**
 * Everyone who could take one group by itself: free in every one of its
 * periods, within the school's extra periods a day, and already teaching its
 * subject or one of its Sections. The principal is listed last and only when
 * the school allows it, for a group nobody else is left for once the other
 * groups are given out, which is the caller's to check. Taking two groups may
 * still clash. `subjectOnly` keeps to those who teach the subject, as
 * planLongLeave()'s.
 */
export function groupCandidates(
  g: HerGroup,
  colleagues: readonly PlanColleague[],
  rules: PlanRules,
  options: { subjectOnly?: boolean } = {},
): { colleague: PlanColleague; knows: Knows }[] {
  const pool = colleagues.flatMap((colleague) => {
    const k = knows(colleague, g);
    const already = periodsPerDay(colleague.handed ?? []);
    const free = !g.slots.some((s) => colleague.busy.has(slotKey(s))) && [...periodsPerDay(g.slots)].every(([day, n]) => (already.get(day) ?? 0) + n <= rules.maxADay);
    return k && (!options.subjectOnly || k !== "section") && free ? [{ colleague, knows: k }] : [];
  });
  return [...pool.filter((p) => !p.colleague.isPrincipal), ...(rules.principal === "last" ? pool.filter((p) => p.colleague.isPrincipal) : [])];
}

/** Everyone who could stand in as Class teacher of a Section: teaches it, isn't the principal, and is Class teacher of none. */
export function standInCandidates(sectionId: string, colleagues: readonly PlanColleague[]): PlanColleague[] {
  return colleagues.filter((c) => !c.isPrincipal && c.classTeacherOf.size === 0 && (c.periodsInSection.get(sectionId) ?? 0) > 0);
}

/**
 * The plan for her teaching groups and her Sections, as the rules above make
 * it. `subjectOnly` keeps to colleagues who already teach the group's
 * subject: a teacher who leaves the school hands her classes over for good
 * (docs/leaving-plan.md, Part 3), so a colleague who knows only the Section
 * is no answer there.
 */
export function planLongLeave(
  groups: readonly HerGroup[],
  sections: readonly HerSection[],
  colleagues: readonly PlanColleague[],
  rules: PlanRules,
  options: { subjectOnly?: boolean } = {},
): LongLeavePlan {
  // What this plan has given each colleague so far: the periods of the week, and how many on each weekday.
  const given = new Map<string, Set<string>>();
  const perDay = new Map<string, Map<number, number>>();
  const give = (staffId: string, slots: readonly PlanSlot[]) => {
    const taken = given.get(staffId) ?? new Set<string>();
    const days = perDay.get(staffId) ?? new Map<number, number>();
    for (const s of slots) {
      taken.add(slotKey(s));
      days.set(s.weekday, (days.get(s.weekday) ?? 0) + 1);
    }
    given.set(staffId, taken);
    perDay.set(staffId, days);
  };
  for (const c of colleagues) give(c.staffId, c.handed ?? []);
  const givenCount = (c: PlanColleague) => given.get(c.staffId)?.size ?? 0;

  const fits = (c: PlanColleague, g: HerGroup) => {
    const taken = given.get(c.staffId);
    if (g.slots.some((s) => c.busy.has(slotKey(s)) || taken?.has(slotKey(s)))) return false;
    const days = new Map<number, number>();
    for (const s of g.slots) days.set(s.weekday, (days.get(s.weekday) ?? 0) + 1);
    return [...days].every(([day, n]) => (perDay.get(c.staffId)?.get(day) ?? 0) + n <= rules.maxADay);
  };

  const order = [...groups].sort((a, b) => b.slots.length - a.slots.length || a.label.localeCompare(b.label, "en", { numeric: true }));
  const planned = new Map<string, GroupPlan>();
  for (const g of order) {
    const pool = colleagues.flatMap((c) => {
      const k = knows(c, g);
      return k && (!options.subjectOnly || k !== "section") && fits(c, g) ? [{ c, k }] : [];
    });
    const others = pool.filter((p) => !p.c.isPrincipal);
    const from = others.length > 0 ? others : rules.principal === "last" ? pool : [];
    const load = (p: { c: PlanColleague }) => givenCount(p.c) + p.c.coversThisMonth;
    const best = [...from].sort((a, b) => {
      const knowsMore = KNOWS_RANK[b.k] - KNOWS_RANK[a.k];
      const fewer = load(a) - load(b);
      return (rules.order === "knows_the_class" ? knowsMore || fewer : fewer || knowsMore) || byName(a.c, b.c);
    })[0];
    planned.set(g.groupId, { groupId: g.groupId, label: g.label, periodsAWeek: g.slots.length, takenBy: best ? { staffId: best.c.staffId, name: best.c.name, knows: best.k } : null });
    if (best) give(best.c.staffId, g.slots);
  }

  const standing = new Set<string>();
  const classTeacher = [...sections]
    .sort((a, b) => a.label.localeCompare(b.label, "en", { numeric: true }))
    .map((sec): ClassTeacherPlan => {
      const pick = standInCandidates(sec.sectionId, colleagues)
        .filter((c) => !standing.has(c.staffId))
        .sort((a, b) => (b.periodsInSection.get(sec.sectionId) ?? 0) - (a.periodsInSection.get(sec.sectionId) ?? 0) || byName(a, b))[0];
      if (pick) standing.add(pick.staffId);
      return {
        sectionId: sec.sectionId,
        label: sec.label,
        standIn: pick ? { staffId: pick.staffId, name: pick.name, periodsAWeek: pick.periodsInSection.get(sec.sectionId) ?? 0 } : null,
      };
    });

  const inOrder = [...groups].sort((a, b) => a.label.localeCompare(b.label, "en", { numeric: true })).map((g) => planned.get(g.groupId)!);
  return { groups: inOrder, classTeacher, periodsLeft: inOrder.filter((g) => g.takenBy === null).reduce((n, g) => n + g.periodsAWeek, 0) };
}

/**
 * The groups a plan leaves with nobody though a colleague could take some of
 * their periods: free then, after what the plan gives them, and within the
 * school's extra periods a day. "Nobody is free" would send the school away
 * without looking, so the page says that nobody is free for all of it.
 * A class someone could take whole is not among them: someone came back from
 * leave since the plan was written. It names no colleague and suggests no sharing: the school decides (the
 * owner, 22 December 2026). `options` as groupCandidates().
 */
export function partlyFreeGroups(
  plan: Pick<LongLeavePlan, "groups">,
  groups: readonly HerGroup[],
  colleagues: readonly PlanColleague[],
  rules: PlanRules,
  options: { subjectOnly?: boolean } = {},
): string[] {
  const takenBy = new Map(plan.groups.map((g) => [g.groupId, g.takenBy?.staffId ?? null] as const));
  return groups
    .filter((g) => takenBy.get(g.groupId) === null)
    .filter((g) => {
      const canTake = colleagues.map((c) => {
        const k = knows(c, g);
        if (!k || (options.subjectOnly && k === "section") || (c.isPrincipal && rules.principal !== "last")) return "none";
        const theirs = groups.filter((x) => takenBy.get(x.groupId) === c.staffId).flatMap((x) => x.slots);
        const given = new Set(theirs.map(slotKey));
        const perDay = periodsPerDay([...(c.handed ?? []), ...theirs]);
        const extra = (day: number) => perDay.get(day) ?? 0;
        const free = g.slots.filter((s) => !c.busy.has(slotKey(s)) && !given.has(slotKey(s)) && extra(s.weekday) + 1 <= rules.maxADay);
        const all = free.length === g.slots.length && [...periodsPerDay(g.slots)].every(([day, n]) => extra(day) + n <= rules.maxADay);
        return all ? "all" : free.length > 0 ? "some" : "none";
      });
      return canTake.includes("some") && !canTake.includes("all");
    })
    .map((g) => g.groupId);
}

/**
 * The periods of the week colleagues are booked in as substitutes. One for a
 * class of hers is called off as Apply hands that class over, so it books nobody.
 * A booking counts whichever of the days it falls on: where a lesson of hers
 * ends part way through her leave, the plan may pass over a colleague Apply
 * would have taken, never suggest one it refuses.
 */
export function bookedFor(
  herStaffId: string,
  arranged: readonly { lessonId: string; onDate: string; staffId: string }[],
  lessons: readonly Pick<DayLesson, "id" | "staffId" | "periodId">[],
): (PlanSlot & { staffId: string })[] {
  const lessonOf = new Map(lessons.map((l) => [l.id, l] as const));
  return arranged.flatMap((c) => {
    const l = lessonOf.get(c.lessonId);
    return l && l.staffId !== herStaffId ? [{ staffId: c.staffId, weekday: isoWeekday(c.onDate), periodId: l.periodId }] : [];
  });
}

/** Everything the plan is made from, as the reads find it (app/[school]/leave/plan-read.ts). */
export type PlanTimetable = {
  /** Her staff row, and the days of her leave. */
  staffId: string;
  startsOn: string;
  endsOn: string;
  /** The lessons of the session her leave is planned by, everyone's, not ended before it begins. */
  lessons: readonly DayLesson[];
  groups: readonly DayGroup[];
  /** "English, 3-A" by teaching group, and "3-A" by Section. */
  groupLabels: Readonly<Record<string, string>>;
  sectionLabels: Readonly<Record<string, string>>;
  /** The school's staff, past staff included. */
  staff: readonly { id: string; name: string; isAdmin: boolean; isPrincipal: boolean; leftOn: string | null }[];
  /** Who is Class teacher of which Section: she on the plan's first day, a colleague on any day of it. */
  classTeachers: readonly { staffId: string; sectionId: string }[];
  /** Colleagues themselves on approved leave during hers, who can take nothing. */
  away: ReadonlySet<string>;
  coversThisMonth: ReadonlyMap<string, number>;
  /**
   * The periods of the week in which a colleague is already booked as a
   * substitute on some day the plan is for: the timetable's guard counts them
   * busy then, so Apply would refuse the class (#1136).
   */
  booked?: readonly (PlanSlot & { staffId: string })[];
  /**
   * What an Apply has already handed over, for these days: whose class it was,
   * the group, the days (`to` null: for good), and the lessons it gave.
   */
  handed?: readonly { fromStaffId: string; groupId: string; from: string; to: string | null; lessonIds: readonly string[] }[];
  /** The lessons Apply recorded, for their weekday and period: one may have ended before the plan's first day, and so not be in `lessons`. */
  recorded?: readonly Pick<DayLesson, "id" | "weekday" | "periodId">[];
};

/**
 * Whether a lesson of someone's was handed to them: one Apply gave, or what
 * the admin made of one since (a new room ends it and begins another in the
 * same period inside the same days, as leave_plan_end() and the timetable
 * upload read it), with whoever has it now: the admin may have given it to
 * another teacher, and it is an extra period for them (#1743). Their own
 * lesson of the group, or an extra one in another period, was never handed
 * over, and a class back with the teacher it was taken from is theirs again.
 */
export function handedLessons(t: Pick<PlanTimetable, "handed" | "recorded" | "lessons">): (l: DayLesson) => boolean {
  const recordedOf = new Map([...(t.recorded ?? []), ...t.lessons].map((l) => [l.id, slotKey(l)] as const));
  return (l) =>
    (t.handed ?? []).some(
      (h) =>
        h.fromStaffId !== l.staffId &&
        h.groupId === l.groupId &&
        (h.lessonIds.includes(l.id) ||
          (l.validFrom >= h.from &&
            (h.to === null || (l.validTo !== null && l.validTo <= h.to)) &&
            h.lessonIds.some((id) => recordedOf.get(id) === slotKey(l)))),
    );
}

/**
 * Her teaching groups, her Sections and the colleagues who might take her
 * work, from the timetable: a lesson counts when it runs on some day of her
 * leave and its group has not closed by her first day. Colleagues are the
 * staff at work through all of it: not her, not the admin's account, not
 * leaving before her last day, not on leave themselves.
 */
export function planInputs(t: PlanTimetable): { groups: HerGroup[]; sections: HerSection[]; colleagues: PlanColleague[] } {
  const groupOf = new Map(t.groups.map((g) => [g.id, g] as const));
  const during = t.lessons.filter((l) => {
    const g = groupOf.get(l.groupId);
    return g !== undefined && l.validFrom <= t.endsOn && (l.validTo === null || l.validTo >= t.startsOn) && (g.closedOn === null || g.closedOn > t.startsOn);
  });

  const slotsOf = (ls: readonly DayLesson[]) => [...new Map(ls.map((l) => [slotKey(l), { weekday: l.weekday, periodId: l.periodId }] as const)).values()];
  const hers = new Map<string, DayLesson[]>();
  for (const l of during) if (l.staffId === t.staffId) hers.set(l.groupId, [...(hers.get(l.groupId) ?? []), l]);
  const groups: HerGroup[] = [...hers].map(([groupId, ls]) => {
    const g = groupOf.get(groupId)!;
    return { groupId, label: t.groupLabels[groupId] ?? "", subjectId: g.subjectId, sectionIds: g.sectionIds, slots: slotsOf(ls) };
  });

  const sections: HerSection[] = [
    ...new Set(t.classTeachers.filter((c) => c.staffId === t.staffId && t.sectionLabels[c.sectionId] !== undefined).map((c) => c.sectionId)),
  ].map((sectionId) => ({ sectionId, label: t.sectionLabels[sectionId]! }));

  const bookedOf = new Map<string, string[]>();
  for (const b of t.booked ?? []) bookedOf.set(b.staffId, [...(bookedOf.get(b.staffId) ?? []), slotKey(b)]);

  const wasHanded = handedLessons(t);
  // Only for a colleague's leave: a class given for good, by a teacher who leaves the school, is theirs like any other.
  const onlyForALeave = handedLessons({ ...t, handed: t.handed?.filter((h) => h.to !== null) });

  // Extra periods that never meet on one day are not added up: for each weekday, those of its fullest date.
  const fullestDays = (ls: readonly DayLesson[]) =>
    [...new Set(ls.map((l) => l.weekday))].flatMap((weekday) => {
      const sameDay = ls.filter((l) => l.weekday === weekday);
      return sameDay
        .map(({ validFrom }) => slotsOf(sameDay.filter((l) => l.validFrom <= validFrom && (l.validTo === null || l.validTo >= validFrom))))
        .reduce((most, slots) => (slots.length > most.length ? slots : most), []);
    });

  const colleagues: PlanColleague[] = t.staff
    .filter((s) => s.id !== t.staffId && !s.isAdmin && (s.leftOn === null || s.leftOn >= t.endsOn) && !t.away.has(s.id))
    .map((s) => {
      const theirs = during.filter((l) => l.staffId === s.id);
      const inSection = new Map<string, Set<string>>();
      for (const l of theirs) {
        for (const sec of groupOf.get(l.groupId)!.sectionIds) inSection.set(sec, (inSection.get(sec) ?? new Set()).add(slotKey(l)));
      }
      const handed = theirs.filter(wasHanded);
      return {
        staffId: s.id,
        name: s.name,
        isPrincipal: s.isPrincipal,
        busy: new Set([...theirs.map((l) => slotKey(l)), ...(bookedOf.get(s.id) ?? [])]),
        sections: new Set(inSection.keys()),
        // Mr Verma, who has an English class while its teacher is on leave, still teaches Maths: he gets no other for it.
        subjects: new Set(theirs.filter((l) => !onlyForALeave(l)).map((l) => groupOf.get(l.groupId)!.subjectId)),
        periodsInSection: new Map([...inSection].map(([sec, slots]) => [sec, slots.size] as const)),
        classTeacherOf: new Set(t.classTeachers.filter((c) => c.staffId === s.id).map((c) => c.sectionId)),
        teaches: new Set(theirs.map((l) => slotKey(l))).size,
        coversThisMonth: t.coversThisMonth.get(s.id) ?? 0,
        handed: fullestDays(handed),
        handedEver: new Set(handed.map((l) => slotKey(l))),
      };
    });
  return { groups, sections, colleagues };
}

/** What one press of Apply hands over: each group to its colleague, each Class teacher post to its stand-in. */
export type PlanItems = {
  groups: { group: string; staff: string }[];
  posts: { section: string; staff: string }[];
};

/**
 * The part of a plan the person may apply (docs/leave.md, "The plan for a
 * long leave"; apply_long_leave_plan()): the groups Rahat found someone for
 * that are taught to a Section whose cover the person arranges, and the
 * Class teacher posts of such Sections with a stand-in. Groups and posts
 * with nobody, and those of Sections someone else arranges, are left out;
 * `othersLeft` says whether any of the latter had someone.
 */
export function itemsToApply(
  plan: Pick<LongLeavePlan, "groups" | "classTeacher">,
  groupSections: Readonly<Record<string, readonly string[]>>,
  mine: ReadonlySet<string>,
): PlanItems & { othersLeft: boolean } {
  const ours = (sectionIds: readonly string[]) => sectionIds.some((id) => mine.has(id));
  const groups = plan.groups.flatMap((g) => (g.takenBy && ours(groupSections[g.groupId] ?? []) ? [{ group: g.groupId, staff: g.takenBy.staffId }] : []));
  const posts = plan.classTeacher.flatMap((c) => (c.standIn && mine.has(c.sectionId) ? [{ section: c.sectionId, staff: c.standIn.staffId }] : []));
  const othersLeft =
    plan.groups.some((g) => g.takenBy && !ours(groupSections[g.groupId] ?? [])) || plan.classTeacher.some((c) => c.standIn && !mine.has(c.sectionId));
  return { groups, posts, othersLeft };
}

/** Whether two sets of items hand over the same things to the same people, in any order. */
export function sameItems(a: PlanItems, b: PlanItems): boolean {
  const key = (x: PlanItems) =>
    [...x.groups.map((g) => `g:${g.group}:${g.staff}`), ...x.posts.map((p) => `p:${p.section}:${p.staff}`)].sort().join("|");
  return key(a) === key(b);
}
