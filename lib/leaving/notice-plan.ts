/**
 * The plan for the notice period (docs/leaving-plan.md, Part 3; the owner's
 * answers 2 and A (a) of 29 November 2026): once Mrs Gupta's last day is
 * saved, the admin sees how her classes carry on from the day after it.
 *
 *   - Share classes: each of her teaching groups goes to a
 *     colleague who already teaches its subject and is free in all its
 *     periods, by the long-leave plan's rules with no end date
 *     (lib/leave/long-leave-plan.ts): the school's cover order, at most the
 *     school's "covers a day" of extra periods on any one day, never the
 *     principal unless the school allows it, the groups with the most
 *     periods first. A colleague with a last day of their own takes nothing.
 *   - Swaps: where nobody is free, Rahat looks for a colleague whose clash
 *     with the group is one or two of their own lessons, each of which can
 *     move to a period of the week where the colleague, that lesson's
 *     Sections and its room are free (the same day first). It is only a
 *     proposal: no lesson moves unless the admin approves that swap.
 *   - The next Class teacher of each Section she is Class teacher of on her
 *     last day, by the long-leave plan's stand-in rule.
 *   - Hire: what is left becomes a new teacher's job, in words the admin can
 *     copy into an advertisement.
 *
 * Pure: no Supabase, no React. The reads are in app/[school]/admin/staff/[staffId]/notice-plan-read.ts;
 * Apply, which the database checks again, is apply_notice_plan() (migration
 * 20261201120000).
 */

import { addDays } from "@/lib/calendar/days";
import { dayNamed } from "@/lib/recheck/copy";
import { planInputs, planLongLeave, slotKey, type ClassTeacherPlan, type GroupPlan, type PlanRules, type PlanTimetable } from "@/lib/leave/long-leave-plan";
import type { DayLesson } from "@/lib/timetable/cover-day";

/** At most this many of a colleague's own lessons move in one swap (answer A: "one or two lessons"). */
export const MOST_MOVES = 2;

/** Everything the plan is made from. */
export type NoticeTimetable = Omit<PlanTimetable, "startsOn" | "endsOn" | "away" | "staff"> & {
  /** The school's staff, past staff included, with the day each joined where it is known. */
  staff: readonly (PlanTimetable["staff"][number] & { joinedOn?: string | null })[];
  /** The first day anything is handed over (handoverDay()). */
  handoverOn: string;
  /** The last day of the session whose timetable it is. */
  sessionEndsOn: string;
  /** The session's periods, in the order of the day. */
  periods: readonly string[];
  subjectNames: Readonly<Record<string, string>>;
  /**
   * The lessons a long leave's plan gave a colleague, which no swap moves: a
   * moved one would be a lesson the plan never recorded, and stay with the
   * colleague when the teacher came back early (#1766).
   */
  lentByLeave?: ReadonlySet<string>;
  /**
   * The lessons this plan's Apply has already handed to a colleague. With
   * the ones a long leave's plan gave, they count towards the school's extra
   * periods a day (#1743).
   */
  handedOn?: ReadonlySet<string>;
};

/**
 * The first day anything is handed over, as apply_notice_plan() decides it
 * for a colleague already at the school: the day after her last day, never
 * before tomorrow.
 */
export function handoverDay(leftOn: string, today: string): string {
  const after = addDays(leftOn, 1);
  const tomorrow = addDays(today, 1);
  return after > tomorrow ? after : tomorrow;
}

/** One of the colleague's own lessons a swap moves, from its period to another. */
export type SwapMove = {
  lessonId: string;
  groupId: string;
  /** "Hindi, 8-A". */
  label: string;
  weekday: number;
  fromPeriodId: string;
  toWeekday: number;
  toPeriodId: string;
};

export type Swap = { staffId: string; name: string; moves: SwapMove[] };

export type NoticeGroupPlan = GroupPlan & {
  subjectId: string;
  sectionIds: readonly string[];
  /** When nobody is free: a colleague who could take it if the admin approves moving one or two of their lessons. */
  swap: Swap | null;
};

/** A colleague the plan gives something, and what their week would become. */
export type ColleagueWeek = { staffId: string; name: string; periodsNow: number; periodsWithPlan: number; periodsWithSwaps: number };

export type NoticePlan = {
  handoverOn: string;
  groups: NoticeGroupPlan[];
  nextClassTeacher: ClassTeacherPlan[];
  weeks: ColleagueWeek[];
  /** Her periods a week nobody is free for, before any swap: the new teacher's, unless a swap is approved. */
  periodsLeft: number;
  /** "Hindi" by subject, and "6-B" by Section: the words of the hire line. */
  subjectNames: Readonly<Record<string, string>>;
  sectionLabels: Readonly<Record<string, string>>;
};

const byLabel = (a: { label: string }, b: { label: string }) => a.label.localeCompare(b.label, "en", { numeric: true });

/** The lessons that run on or after the handover day, in groups not closed by then. */
function lessonsFrom(t: NoticeTimetable): DayLesson[] {
  const closed = new Map(t.groups.map((g) => [g.id, g.closedOn] as const));
  return t.lessons.filter((l) => {
    if (!closed.has(l.groupId)) return false;
    const closedOn = closed.get(l.groupId) ?? null;
    return l.validFrom <= t.sessionEndsOn && (l.validTo === null || l.validTo >= t.handoverOn) && (closedOn === null || closedOn > t.handoverOn);
  });
}

/** The plan for her classes from the day after her last day. */
export function noticePlan(t: NoticeTimetable, rules: PlanRules): NoticePlan {
  // A colleague who is leaving too, or who joins after the handover day (whose own handover
  // would begin later than the plan says), takes nothing; she herself stays, so her lessons are found.
  const staff = t.staff.filter((s) => s.id === t.staffId || (s.leftOn === null && !(s.joinedOn && s.joinedOn > t.handoverOn)));
  const inputs = planInputs({ ...t, staff, startsOn: t.handoverOn, endsOn: t.sessionEndsOn, away: new Set() });
  const during = lessonsFrom(t);
  const colleagues = inputs.colleagues.map((c) => ({
    ...c,
    handed: during.filter((l) => l.staffId === c.staffId && (t.handedOn?.has(l.id) || t.lentByLeave?.has(l.id))),
  }));
  // Their busy periods include the ones they are booked in as a substitute.
  const base = planLongLeave(inputs.groups, inputs.sections, colleagues, rules, { subjectOnly: true });

  const groupOf = new Map(t.groups.map((g) => [g.id, g] as const));
  const herGroup = new Map(inputs.groups.map((g) => [g.groupId, g] as const));
  const colleagueOf = new Map(inputs.colleagues.map((c) => [c.staffId, c] as const));

  // The week as the plan leaves it: who is busy when, which Sections and rooms are in use when.
  const busy = new Map(colleagues.map((c) => [c.staffId, new Set(c.busy)] as const));
  const given = new Map<string, Set<string>>();
  const perDay = new Map<string, Map<number, number>>();
  const give = (staffId: string, slots: readonly { weekday: number; periodId: string }[]) => {
    const taken = given.get(staffId) ?? new Set<string>();
    const days = perDay.get(staffId) ?? new Map<number, number>();
    for (const s of slots) {
      taken.add(slotKey(s));
      days.set(s.weekday, (days.get(s.weekday) ?? 0) + 1);
    }
    given.set(staffId, taken);
    perDay.set(staffId, days);
  };
  // Only the day's count: `given` is what this plan proposes, which decides the load and what a swap may move.
  for (const c of colleagues) {
    const days = new Map<number, number>();
    for (const l of new Map(c.handed.map((h) => [slotKey(h), h] as const)).values()) days.set(l.weekday, (days.get(l.weekday) ?? 0) + 1);
    perDay.set(c.staffId, days);
  }
  for (const g of base.groups) if (g.takenBy) give(g.takenBy.staffId, herGroup.get(g.groupId)!.slots);

  const sectionsAt = new Map<string, Set<string>>();
  const roomsAt = new Map<string, Set<string>>();
  const add = (m: Map<string, Set<string>>, key: string, values: readonly string[]) => {
    const set = m.get(key) ?? new Set<string>();
    for (const v of values) set.add(v);
    m.set(key, set);
  };
  for (const l of during) {
    add(sectionsAt, slotKey(l), groupOf.get(l.groupId)!.sectionIds);
    if (l.roomId) add(roomsAt, slotKey(l), [l.roomId]);
  }

  const weekdays = [...new Set(during.map((l) => l.weekday))].sort((a, b) => a - b);
  const swaps = new Map<string, Swap>();
  const swapGiven = new Map<string, number>();

  const fitsADay = (staffId: string, slots: readonly { weekday: number }[]) => {
    const days = new Map<number, number>();
    for (const s of slots) days.set(s.weekday, (days.get(s.weekday) ?? 0) + 1);
    return [...days].every(([day, k]) => (perDay.get(staffId)?.get(day) ?? 0) + k <= rules.maxADay);
  };

  /** Where one of the colleague's lessons could go: the same day first, then the rest of the week, in the order of the day. */
  const placeFor = (staffId: string, l: DayLesson, avoid: ReadonlySet<string>): { weekday: number; periodId: string } | null => {
    const sections = groupOf.get(l.groupId)!.sectionIds;
    const days = [l.weekday, ...weekdays.filter((w) => w !== l.weekday)];
    for (const weekday of days) {
      for (const periodId of t.periods) {
        const key = slotKey({ weekday, periodId });
        if (avoid.has(key) || busy.get(staffId)!.has(key) || given.get(staffId)?.has(key)) continue;
        if (sections.some((sec) => sectionsAt.get(key)?.has(sec))) continue;
        if (l.roomId && roomsAt.get(key)?.has(l.roomId)) continue;
        return { weekday, periodId };
      }
    }
    return null;
  };

  const open = [...base.groups].filter((g) => g.takenBy === null).sort((a, b) => b.periodsAWeek - a.periodsAWeek || byLabel(a, b));
  for (const g of open) {
    const her = herGroup.get(g.groupId)!;
    const herSlots = new Set(her.slots.map(slotKey));
    const found: { swap: Swap; knows: number; load: number; principal: boolean }[] = [];
    for (const c of colleagues) {
      if (!c.subjects.has(her.subjectId)) continue;
      if (c.isPrincipal && rules.principal !== "last") continue;
      const clashes = her.slots.filter((s) => busy.get(c.staffId)!.has(slotKey(s)) || given.get(c.staffId)?.has(slotKey(s)));
      if (clashes.length === 0 || clashes.length > MOST_MOVES) continue;
      // A period the plan already gives them is not theirs to move.
      if (clashes.some((s) => given.get(c.staffId)?.has(slotKey(s)))) continue;
      if (!fitsADay(c.staffId, her.slots)) continue;
      const moves: SwapMove[] = [];
      const avoid = new Set(herSlots);
      for (const s of clashes) {
        const theirs = during.filter((l) => l.staffId === c.staffId && slotKey(l) === slotKey(s));
        // One lesson of theirs in that period, which nobody else teaches beside them.
        if (theirs.length !== 1) break;
        const l = theirs[0]!;
        // apply_notice_plan() moves only a lesson that has begun by the handover day; one that begins later is the timetable's to change.
        if (l.validFrom >= t.handoverOn) break;
        if (t.lentByLeave?.has(l.id)) break;
        if (during.some((o) => o.groupId === l.groupId && o.staffId !== c.staffId && slotKey(o) === slotKey(l))) break;
        const to = placeFor(c.staffId, l, avoid);
        if (!to) break;
        avoid.add(slotKey(to));
        moves.push({ lessonId: l.id, groupId: l.groupId, label: t.groupLabels[l.groupId] ?? "", weekday: l.weekday, fromPeriodId: l.periodId, toWeekday: to.weekday, toPeriodId: to.periodId });
      }
      if (moves.length !== clashes.length) continue;
      const sec = her.sectionIds.some((id) => c.sections.has(id)) ? 1 : 0;
      found.push({ swap: { staffId: c.staffId, name: c.name, moves }, knows: sec, load: (given.get(c.staffId)?.size ?? 0) + c.coversThisMonth, principal: c.isPrincipal });
    }
    // As the long-leave plan does: the principal only when no other colleague's swap fits, then the fewest moves,
    // then the school's substitution order (who knows the class first, or the fewest given and covered first).
    const others = found.filter((f) => !f.principal);
    const best = (others.length > 0 ? others : found).sort((a, b) => {
      const knowsMore = b.knows - a.knows;
      const fewer = a.load - b.load;
      return (
        a.swap.moves.length - b.swap.moves.length ||
        (rules.order === "knows_the_class" ? knowsMore || fewer : fewer || knowsMore) ||
        a.swap.name.localeCompare(b.swap.name, "en") ||
        a.swap.staffId.localeCompare(b.swap.staffId)
      );
    })[0];
    if (!best) continue;
    swaps.set(g.groupId, best.swap);
    // Planned as if approved, so two swaps never count on the same free period.
    const staffId = best.swap.staffId;
    for (const m of best.swap.moves) {
      const from = slotKey({ weekday: m.weekday, periodId: m.fromPeriodId });
      const to = slotKey({ weekday: m.toWeekday, periodId: m.toPeriodId });
      const l = during.find((x) => x.id === m.lessonId)!;
      // The period it leaves stays marked in use for its Sections and room: another swap never counts on it.
      busy.get(staffId)!.delete(from);
      busy.get(staffId)!.add(to);
      add(sectionsAt, to, groupOf.get(l.groupId)!.sectionIds);
      if (l.roomId) add(roomsAt, to, [l.roomId]);
    }
    give(staffId, her.slots);
    swapGiven.set(staffId, (swapGiven.get(staffId) ?? 0) + her.slots.length);
  }

  const groups: NoticeGroupPlan[] = base.groups.map((g) => {
    const her = herGroup.get(g.groupId)!;
    return { ...g, subjectId: her.subjectId, sectionIds: her.sectionIds, swap: swaps.get(g.groupId) ?? null };
  });

  const planGiven = new Map<string, number>();
  for (const g of groups) if (g.takenBy) planGiven.set(g.takenBy.staffId, (planGiven.get(g.takenBy.staffId) ?? 0) + g.periodsAWeek);
  const weeks: ColleagueWeek[] = [...new Set([...planGiven.keys(), ...swapGiven.keys()])]
    .map((staffId) => {
      const c = colleagueOf.get(staffId)!;
      // The periods they teach: `busy` also holds the ones they are booked in as a substitute.
      const now = new Set(during.filter((l) => l.staffId === staffId).map(slotKey)).size;
      const withPlan = now + (planGiven.get(staffId) ?? 0);
      return { staffId, name: c.name, periodsNow: now, periodsWithPlan: withPlan, periodsWithSwaps: withPlan + (swapGiven.get(staffId) ?? 0) };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "en") || a.staffId.localeCompare(b.staffId));

  return {
    handoverOn: t.handoverOn,
    groups,
    nextClassTeacher: base.classTeacher,
    weeks,
    periodsLeft: base.periodsLeft,
    subjectNames: t.subjectNames,
    sectionLabels: t.sectionLabels,
  };
}

/** What is left for a new teacher once the admin has chosen: her groups nobody takes, and the Class teacher posts nobody takes. */
export type WhatIsLeft = { groupIds: string[]; sectionIds: string[]; periods: number };

/**
 * What is left, with the swaps the admin approved and the Class teacher
 * posts the admin gives someone (by default, each post Rahat found someone
 * for).
 */
export function whatIsLeft(
  plan: Pick<NoticePlan, "groups" | "nextClassTeacher">,
  approvedSwaps: ReadonlySet<string>,
  postsTaken: ReadonlySet<string> = new Set(plan.nextClassTeacher.flatMap((c) => (c.standIn ? [c.sectionId] : []))),
): WhatIsLeft {
  const left = plan.groups.filter((g) => g.takenBy === null && !(g.swap && approvedSwaps.has(g.groupId)));
  return {
    groupIds: left.map((g) => g.groupId),
    sectionIds: plan.nextClassTeacher.filter((c) => !postsTaken.has(c.sectionId)).map((c) => c.sectionId),
    periods: left.reduce((n, g) => n + g.periodsAWeek, 0),
  };
}

const listed = (words: readonly string[]) => (words.length <= 1 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`);

/**
 * The new teacher's job in a line the admin can copy into an advertisement:
 * "A Hindi teacher for 6-B and 7-B, 12 periods a week, Class teacher of 6-B,
 * from Friday 1 January." Null when nothing is left.
 */
export function hireWords(plan: Pick<NoticePlan, "groups" | "handoverOn" | "subjectNames" | "sectionLabels">, left: WhatIsLeft): string | null {
  const groups = plan.groups.filter((g) => left.groupIds.includes(g.groupId));
  if (groups.length === 0 && left.sectionIds.length === 0) return null;
  const order = (ids: readonly string[]) =>
    [...new Set(ids)].map((id) => plan.sectionLabels[id] ?? "").filter(Boolean).sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  const subjects = [...new Set(groups.map((g) => plan.subjectNames[g.subjectId] ?? ""))].filter(Boolean).sort((a, b) => a.localeCompare(b, "en"));
  const parts: string[] = [];
  if (groups.length > 0) {
    const who = subjects.length === 1 ? `A ${subjects[0]} teacher` : `A teacher of ${listed(subjects)}`;
    parts.push(`${who} for ${listed(order(groups.flatMap((g) => g.sectionIds)))}`, `${left.periods} periods a week`);
    if (left.sectionIds.length > 0) parts.push(`Class teacher of ${listed(order(left.sectionIds))}`);
  } else {
    parts.push(`A Class teacher for ${listed(order(left.sectionIds))}`);
  }
  return `${parts.join(", ")}, from ${dayNamed(plan.handoverOn)}.`;
}

/** What Apply hands over (apply_notice_plan()): each class with its colleague and the lessons a swap moves, and each Class teacher post. */
export type NoticeItems = {
  groups: { group: string; staff: string; moves: { lesson: string; weekday: number; period: string }[] }[];
  posts: { section: string; staff: string }[];
};

/**
 * What Apply hands over from a plan: each class Rahat found a colleague for;
 * a class nobody is free for only when the admin approved its swap, with the
 * swap's lessons; and each Class teacher post Rahat found someone for.
 */
export function noticeItems(plan: Pick<NoticePlan, "groups" | "nextClassTeacher">, approvedSwaps: ReadonlySet<string>): NoticeItems {
  const groups = plan.groups.flatMap((g) => {
    if (g.takenBy) return [{ group: g.groupId, staff: g.takenBy.staffId, moves: [] }];
    if (g.swap && approvedSwaps.has(g.groupId)) {
      return [{ group: g.groupId, staff: g.swap.staffId, moves: g.swap.moves.map((m) => ({ lesson: m.lessonId, weekday: m.toWeekday, period: m.toPeriodId })) }];
    }
    return [];
  });
  const posts = plan.nextClassTeacher.flatMap((c) => (c.standIn ? [{ section: c.sectionId, staff: c.standIn.staffId }] : []));
  return { groups, posts };
}

/** Whether two sets of items hand over the same classes, with the same swaps, and the same posts to the same people, in any order. */
export function sameNoticeItems(a: NoticeItems, b: NoticeItems): boolean {
  const key = (x: NoticeItems) =>
    [
      ...x.groups.map((g) => `g:${g.group}:${g.staff}:${g.moves.map((m) => `${m.lesson}@${m.weekday}/${m.period}`).sort().join(",")}`),
      ...x.posts.map((p) => `p:${p.section}:${p.staff}`),
    ]
      .sort()
      .join("|");
  return key(a) === key(b);
}

/** A Class teacher post as the database keeps it (responsibility_assignments, code class_teacher). */
export type ClassTeacherPost = { staffId: string; sectionId: string; validFrom: string; validTo: string | null };

/**
 * The Class teacher posts the plan is made from. Hers are those she holds on
 * her last day, the posts apply_notice_plan() hands on, less any already
 * handed over and any whose Section someone else holds on or after the
 * handover day: the admin has named the next Class teacher in School set-up,
 * perhaps from a later day, and Apply's post with no end would run into it
 * (class_teacher_taken). Everyone else's are every post not ended by the
 * handover day, whatever day it begins, so a colleague who becomes Class
 * teacher elsewhere later is not proposed for a second Section, and one
 * whose post ends with her last day is free to take hers.
 */
export function classTeachersForPlan(
  staffId: string,
  leftOn: string,
  handoverOn: string,
  posts: readonly ClassTeacherPost[],
  handed: ReadonlySet<string>,
): { staffId: string; sectionId: string }[] {
  const others = posts.filter((c) => c.staffId !== staffId && (c.validTo === null || c.validTo >= handoverOn));
  const takenThen = new Set(others.map((c) => c.sectionId));
  const hers = posts.filter(
    (c) =>
      c.staffId === staffId &&
      c.validFrom <= leftOn &&
      (c.validTo === null || c.validTo >= leftOn) &&
      !handed.has(c.sectionId) &&
      !takenThen.has(c.sectionId),
  );
  const pair = (c: ClassTeacherPost) => ({ staffId: c.staffId, sectionId: c.sectionId });
  return [...new Map([...hers, ...others].map((c) => [`${c.staffId}:${c.sectionId}`, pair(c)] as const)).values()];
}

/** The lessons the plan is made from: everyone's, less hers of a class Apply has handed over already. */
export function lessonsLeftToPlan<L extends { staffId: string; groupId: string }>(lessons: readonly L[], staffId: string, handedGroups: ReadonlySet<string>): L[] {
  return lessons.filter((l) => !(l.staffId === staffId && handedGroups.has(l.groupId)));
}
