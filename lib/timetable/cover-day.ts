/**
 * One day of cover as the Cover page shows it to the person who arranges
 * cover (docs/timetable.md, "The Substitution page"): each absent teacher whose
 * lessons that day are taught to a Section the person arranges for, each of
 * those lessons with its cover or Rahat's suggestion, and whom else the
 * person may choose. The same reading counts the periods still needing
 * cover for "Waiting for you" (needingCover). With `leavers`, it also reads
 * the lessons of a teacher whose last day has passed that nobody has taken
 * over, each offered a substitute (L6b); leftOnDay() reads those apart for
 * "Waiting for you" (#1106).
 *
 * The database holds the rules that may never be broken and checks them
 * again when a cover is confirmed (confirm_cover()); this only reads the day
 * as the rows stand.
 *
 * Pure: no Supabase, no React, so it is tested alone.
 */

import { schoolDayIn, type DatedCalendar } from "@/lib/calendar/days";
import { choicesFor, suggestCovers, type CoverCandidate, type CoverChoice, type CoverKind, type CoverNeed, type CoverRules, type CoverSuggestion } from "./suggest";

export type DayPeriod = { id: string; name: string; startsAt: string; endsAt: string };

export type DayLesson = {
  id: string;
  periodId: string;
  /** 1 Monday to 6 Saturday. */
  weekday: number;
  groupId: string;
  staffId: string;
  roomId: string | null;
  validFrom: string;
  validTo: string | null;
};

export type DayGroup = {
  id: string;
  subjectId: string;
  sectionIds: readonly string[];
  closedOn: string | null;
  /** The group's kind ("whole_section", an option or a split), where the reader knows it. */
  kind?: string;
};

export type DayAbsence = {
  id: string;
  staffId: string;
  startsOn: string;
  endsOn: string;
  /** Null for the whole day. */
  periodIds: readonly string[] | null;
  reason: string | null;
  /**
   * self: she said so on Rahat; in_charge: whoever arranges her cover marked
   * her absent; leave: an approved leave made it (docs/leave.md, "Leave and
   * absences"), which only she or whoever approves her leave ends.
   */
  source: "self" | "in_charge" | "leave";
  /** Who said so: the teacher herself, whoever marked her absent, or whoever approved or recorded her leave. */
  reportedBy: string;
  createdAt: string;
  /**
   * When she said she was back, "YYYY-MM-DDTHH:MM:SS.ffffff" in India
   * (momentInIndia()), or null while the absence stands. Periods that began
   * before then stay hers to cover, as confirm_cover() reads it, to the
   * microsecond.
   */
  withdrawnAt: string | null;
};

export type DayCover = { id: string; lessonId: string; kind: CoverKind; staffId: string };

export type DayStaff = {
  id: string;
  name: string;
  /** The school's admin, who covers nothing. */
  isAdmin: boolean;
  isPrincipal: boolean;
  leftOn: string | null;
};

/** One absent teacher's lesson on the day, in a Section the person arranges for. */
export type CoverRow = {
  lessonId: string;
  periodId: string;
  groupId: string;
  roomId: string | null;
  /**
   * covered: a cover is confirmed and stands; needs: nobody covers it yet (or
   * whoever did has left); over: the period has ended today.
   */
  status: "covered" | "needs" | "over";
  /** The cover that stands, or stood until its period ended. */
  cover: DayCover | null;
  /** Whoever was to cover it and has since left the school. */
  coverLeft: string | null;
  suggestion: CoverSuggestion | null;
  choices: CoverChoice[];
};

export type AbsentTeacher = {
  staffId: string;
  /**
   * Set for a teacher whose last day has passed (L6b, #1106): the rows are
   * her lessons that day nobody has taken over, which need a substitute
   * until the admin gives them to another teacher in the timetable. A
   * substitute for one has no absence behind it (confirm_cover()).
   */
  leftOn?: string;
  /** Their absences that day, the earliest reported first (usually one). */
  absences: DayAbsence[];
  /** Their lessons that day in the person's Sections; none for someone with no such lesson that day. */
  rows: CoverRow[];
};

export type CoverDayInput = {
  day: string;
  /** The time in India now, "HH:MM", when the day is today; null for a later day. */
  now: string | null;
  periods: readonly DayPeriod[];
  /** The session's lessons that have not ended before the day (any weekday). */
  lessons: readonly DayLesson[];
  groups: readonly DayGroup[];
  /** Absences on the day: those that stand, and those taken back that day (withdrawnAt). */
  absences: readonly DayAbsence[];
  /** Covers on the day that have not been called off. */
  covers: readonly DayCover[];
  /** Covers confirmed for each member of staff in the day's month, of lessons taught on their days (lib/timetable/cover-count.ts). */
  coversThisMonth: ReadonlyMap<string, number>;
  staff: readonly DayStaff[];
  /** The Sections the person arranges cover for. */
  mySections: ReadonlySet<string>;
  /** Sections whose Class the school's calendar closes on the day: their lessons are not taught. */
  closedSections: ReadonlySet<string>;
  rules: CoverRules;
};

/**
 * "The principal" whom the Substitution page offers never or last, and whom
 * confirm_cover() refuses while the school's cover_principal says never
 * (audit F-259, #1238): someone on the Principal kind of account who is not
 * in charge of only some Classes that day, as schools_i_principal() reads it.
 * The tenant suite compares the two on a real database.
 */
export function isThePrincipal(role: string | null, inChargeOfSomeClasses: boolean): boolean {
  return role === "principal" && !inChargeOfSomeClasses;
}

/** A real day written "YYYY-MM-DD": not 2026-11-31, which Date would roll over to 1 December. */
export function isIsoDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** 1 Monday to 7 Sunday, as Postgres' isodow. */
export function isoWeekday(day: string): number {
  const d = new Date(`${day}T00:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

/**
 * The lessons taught on a day: its weekday, within their dates, their group
 * not closed by then, and some Section of the group at school that day (a
 * Class the calendar closes, such as on a second Saturday, has no lessons).
 */
export function lessonsOn(
  day: string,
  lessons: readonly DayLesson[],
  groups: ReadonlyMap<string, DayGroup>,
  closedSections: ReadonlySet<string> = new Set(),
): DayLesson[] {
  const weekday = isoWeekday(day);
  return lessons.filter((l) => {
    if (l.weekday !== weekday || l.validFrom > day || (l.validTo !== null && l.validTo < day)) return false;
    const group = groups.get(l.groupId);
    const closed = group?.closedOn ?? null;
    if (closed !== null && day >= closed) return false;
    const sections = group?.sectionIds ?? [];
    return sections.length === 0 || sections.some((s) => !closedSections.has(s));
  });
}

/** The Sections whose Class the school's calendar closes on a day. */
export function closedSectionsOn(calendars: readonly DatedCalendar[], day: string, classOf: ReadonlyMap<string, string>): Set<string> {
  const closed = new Set<string>();
  const byClass = new Map<string, boolean>();
  for (const [section, klass] of classOf) {
    if (!byClass.has(klass)) byClass.set(klass, schoolDayIn(calendars, day, klass).open);
    if (!byClass.get(klass)) closed.add(section);
  }
  return closed;
}

/** When a period begins, written as withdrawnAt is, to compare the two (bell times are whole minutes). */
function periodBegins(day: string, startsAt: string): string {
  return `${day}T${startsAt.slice(0, 5)}:00.000000`;
}

/**
 * Whether an absence takes its teacher out of a period on the day: its days,
 * its periods, and not taken back before the period began. Back at 9:00:40
 * for a 9:00 period is too late for it, as confirm_cover() compares
 * (withdrawn_at > on_date + starts_at).
 */
export function takesOut(a: DayAbsence, day: string, period: Pick<DayPeriod, "id" | "startsAt">): boolean {
  return (
    a.startsOn <= day &&
    day <= a.endsOn &&
    (a.periodIds === null || a.periodIds.includes(period.id)) &&
    (a.withdrawnAt === null || a.withdrawnAt > periodBegins(day, period.startsAt))
  );
}

/**
 * Whether an absence keeps its teacher away for some of the day: one that
 * stands, or one taken back after one of the day's periods began. Someone
 * marked back before her first period is not away that day at all.
 */
export function awayOn(a: DayAbsence, day: string, periods: readonly Pick<DayPeriod, "id" | "startsAt">[]): boolean {
  if (a.startsOn > day || day > a.endsOn) return false;
  return a.withdrawnAt === null || periods.some((p) => takesOut(a, day, p));
}

/** The lessons taught on the day in the given Sections, by the day's bell times, as buildCoverDay() takes them. */
export function taughtIn(
  day: string,
  lessons: readonly DayLesson[],
  groups: readonly DayGroup[],
  closedSections: ReadonlySet<string>,
  sections: ReadonlySet<string>,
  periods: readonly Pick<DayPeriod, "id">[],
): DayLesson[] {
  const byId = new Map(groups.map((g) => [g.id, g] as const));
  const rung = new Set(periods.map((p) => p.id));
  return lessonsOn(day, lessons, byId, closedSections).filter(
    (l) => rung.has(l.periodId) && (byId.get(l.groupId)?.sectionIds ?? []).some((s) => sections.has(s)),
  );
}

/**
 * Whether the day's list shows an absence's teacher to whoever arranges cover
 * where `taughtHere` is taught (taughtIn()): one that stands always does, with
 * her lessons there or as anyone else away who teaches there; one taken back
 * only when it took her out of one of her lessons there that day, as
 * buildCoverDay() lists her. The strip of days counts by this, so it never
 * counts someone the list leaves out: back at 8:50 with her only lesson
 * there in Period 3 is not away for that person.
 */
export function listedFor(
  a: DayAbsence,
  day: string,
  taughtHere: readonly DayLesson[],
  periods: readonly Pick<DayPeriod, "id" | "startsAt">[],
): boolean {
  if (a.startsOn > day || day > a.endsOn) return false;
  if (a.withdrawnAt === null) return true;
  const period = new Map(periods.map((p) => [p.id, p] as const));
  return taughtHere.some((l) => {
    const p = l.staffId === a.staffId ? period.get(l.periodId) : undefined;
    return p !== undefined && takesOut(a, day, p);
  });
}

/** The absence that takes someone out of a period on the day, the earliest reported first, as confirm_cover() reads it. */
export function absenceIn(
  absences: readonly DayAbsence[],
  staffId: string,
  day: string,
  period: Pick<DayPeriod, "id" | "startsAt">,
): DayAbsence | null {
  return [...absences].filter((a) => a.staffId === staffId && takesOut(a, day, period)).sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0] ?? null;
}

/**
 * Whoever may cover on the day: on the staff, not the admin, not left, and on
 * the week's timetable or the principal. Busy is every lesson of theirs that
 * day as confirm_cover() counts it, a lesson of a Class the calendar closes
 * included, so Rahat never puts forward someone the save would refuse. Their
 * covers that day are those of lessons taught (`taught`): a cover of a lesson
 * the calendar closed after it was confirmed still makes them busy in its
 * period, as confirm_cover() counts it, but is no duty that day (#868).
 */
function candidatesOn(input: CoverDayInput, scheduled: readonly DayLesson[], taught: ReadonlySet<string>, groups: ReadonlyMap<string, DayGroup>): CoverCandidate[] {
  const { day, lessons, absences, covers, staff, coversThisMonth, periods } = input;
  const periodOf = new Map(lessons.map((l) => [l.id, l.periodId] as const));
  const teaches = new Set(lessons.map((l) => l.staffId));
  return staff
    .filter((s) => !s.isAdmin && (s.leftOn === null || s.leftOn >= day) && (teaches.has(s.id) || s.isPrincipal))
    .map((s) => {
      const own = lessons.filter((l) => l.staffId === s.id);
      const mine = absences.filter((a) => a.staffId === s.id);
      const out = new Set(periods.filter((p) => mine.some((a) => takesOut(a, day, p))).map((p) => p.id));
      const away: "all" | Set<string> = periods.length > 0 && out.size === periods.length ? "all" : out;
      const covering = covers.filter((c) => c.staffId === s.id);
      return {
        staffId: s.id,
        name: s.name,
        isPrincipal: s.isPrincipal,
        busy: new Set([
          ...scheduled.filter((l) => l.staffId === s.id).map((l) => l.periodId),
          ...covering.flatMap((c) => periodOf.get(c.lessonId) ?? []),
        ]),
        away,
        sections: new Set(own.flatMap((l) => groups.get(l.groupId)?.sectionIds ?? [])),
        subjects: new Set(own.flatMap((l) => groups.get(l.groupId)?.subjectId ?? [])),
        coversThisMonth: coversThisMonth.get(s.id) ?? 0,
        // As coversTaught() counts: only a lesson known not to be taught that day leaves the count.
        coversThatDay: covering.filter((c) => taught.has(c.lessonId) || !periodOf.has(c.lessonId)).length,
      };
    });
}

/**
 * The day for the person who arranges cover: each absent teacher with a
 * lesson that day in one of their Sections, in the order the absences were
 * reported, each lesson in the order the day runs; then anyone else away
 * that day who teaches in those Sections in the week, with no rows, so a
 * teacher just marked absent on a day she has no lesson there is still seen.
 */
export function buildCoverDay(input: CoverDayInput, options: { leavers?: boolean } = {}): AbsentTeacher[] {
  const { day, now, periods, absences, covers, staff, mySections, rules } = input;
  const groups = new Map(input.groups.map((g) => [g.id, g] as const));
  const period = new Map(periods.map((p) => [p.id, p] as const));
  const leftOn = new Map(staff.map((s) => [s.id, s.leftOn] as const));
  const scheduled = lessonsOn(day, input.lessons, groups).filter((l) => period.has(l.periodId));
  const taught = lessonsOn(day, input.lessons, groups, input.closedSections).filter((l) => period.has(l.periodId));
  const coverOf = new Map(covers.map((c) => [c.lessonId, c] as const));
  const candidates = candidatesOn(input, scheduled, new Set(taught.map((l) => l.id)), groups);

  // A lesson of a teacher whose last day has passed and no absence takes out is hers in the timetable still: with
  // `leavers`, it needs a substitute too (leftOnDay() finds the same lessons for "Waiting for you").
  type Draft = { lesson: DayLesson; absence: DayAbsence | null; leftOn: string | null; status: CoverRow["status"]; cover: DayCover | null; coverLeft: string | null };
  const drafts: Draft[] = [];
  for (const lesson of taught) {
    const absence = absenceIn(absences, lesson.staffId, day, period.get(lesson.periodId)!);
    const herLastDay = leftOn.get(lesson.staffId) ?? null;
    const gone = !absence && options.leavers === true && herLastDay !== null && herLastDay < day ? herLastDay : null;
    if (!absence && !gone) continue;
    if (!(groups.get(lesson.groupId)?.sectionIds ?? []).some((s) => mySections.has(s))) continue;
    const cover = coverOf.get(lesson.id) ?? null;
    const left = cover ? (leftOn.get(cover.staffId) ?? null) : null;
    const coverLeft = cover && left !== null && left < day ? cover.staffId : null;
    const over = now !== null && period.get(lesson.periodId)!.endsAt <= now;
    drafts.push({ lesson, absence, leftOn: gone, cover, coverLeft, status: over ? "over" : cover && !coverLeft ? "covered" : "needs" });
  }

  const needOf = (d: Draft): CoverNeed => {
    const g = groups.get(d.lesson.groupId);
    return {
      lessonId: d.lesson.id,
      periodId: d.lesson.periodId,
      startsAt: period.get(d.lesson.periodId)!.startsAt,
      teacherId: d.lesson.staffId,
      sectionIds: g?.sectionIds ?? [],
      subjectId: g?.subjectId ?? "",
    };
  };
  // Those away first: a leaver's lesson is suggested for only after them, from whoever is still free within the rules,
  // so her lessons never take a colleague the Rahat bar would put forward for someone away.
  const first = suggestCovers(drafts.filter((d) => d.status === "needs" && d.absence).map(needOf), candidates, rules);
  const periodOfLesson = new Map(drafts.map((d) => [d.lesson.id, d.lesson.periodId] as const));
  const given = [...first].flatMap(([lessonId, g]) => (g ? [{ staffId: g.staffId, periodId: periodOfLesson.get(lessonId)! }] : []));
  const afterFirst = candidates.map((c) => {
    const mine = given.filter((g) => g.staffId === c.staffId).map((g) => g.periodId);
    return mine.length === 0
      ? c
      : { ...c, busy: new Set([...c.busy, ...mine]), coversThisMonth: c.coversThisMonth + mine.length, coversThatDay: c.coversThatDay + mine.length };
  });
  const second = suggestCovers(drafts.filter((d) => d.status === "needs" && !d.absence).map(needOf), afterFirst, rules);
  const suggestions = new Map([...first, ...second]);

  const byTeacher = new Map<string, AbsentTeacher>();
  // Those away first, by when each was reported; then those who have left, whoever left first first.
  const order = [...drafts].sort(
    (a, b) =>
      Number(a.absence === null) - Number(b.absence === null) ||
      (a.absence?.createdAt ?? a.leftOn ?? "").localeCompare(b.absence?.createdAt ?? b.leftOn ?? "") ||
      period.get(a.lesson.periodId)!.startsAt.localeCompare(period.get(b.lesson.periodId)!.startsAt) ||
      a.lesson.id.localeCompare(b.lesson.id),
  );
  const leavers = new Map<string, AbsentTeacher>();
  for (const d of order) {
    const into = d.absence ? byTeacher : leavers;
    const teacher = into.get(d.lesson.staffId) ?? { staffId: d.lesson.staffId, absences: [], rows: [], ...(d.leftOn ? { leftOn: d.leftOn } : {}) };
    into.set(d.lesson.staffId, teacher);
    if (d.absence && !teacher.absences.some((a) => a.id === d.absence!.id)) teacher.absences.push(d.absence);
    teacher.rows.push({
      lessonId: d.lesson.id,
      periodId: d.lesson.periodId,
      groupId: d.lesson.groupId,
      roomId: d.lesson.roomId,
      status: d.status,
      cover: d.cover,
      coverLeft: d.coverLeft,
      suggestion: d.status === "needs" ? (suggestions.get(d.lesson.id) ?? null) : null,
      choices: d.status === "over" ? [] : choicesFor(needOf(d), candidates, rules, d.status === "covered" ? d.cover!.staffId : null),
    });
  }
  // Every absence of a teacher listed belongs with them, a later one for other periods too.
  const onDay = [...absences].filter((a) => awayOn(a, day, periods)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  for (const a of onDay) {
    const teacher = byTeacher.get(a.staffId);
    if (teacher && !teacher.absences.some((x) => x.id === a.id)) teacher.absences.push(a);
  }
  const teachesHere = new Set(
    input.lessons.filter((l) => (groups.get(l.groupId)?.sectionIds ?? []).some((s) => mySections.has(s))).map((l) => l.staffId),
  );
  const others = new Map<string, AbsentTeacher>();
  for (const a of onDay) {
    if (byTeacher.has(a.staffId) || !teachesHere.has(a.staffId) || a.withdrawnAt !== null) continue;
    const teacher = others.get(a.staffId) ?? { staffId: a.staffId, absences: [], rows: [] };
    others.set(a.staffId, teacher);
    teacher.absences.push(a);
  }
  return [...byTeacher.values(), ...others.values(), ...leavers.values()];
}

/** One lesson of a teacher whose last day has passed, on the day, in a Section the person arranges for. */
export type LeftRow = {
  lessonId: string;
  periodId: string;
  groupId: string;
  roomId: string | null;
  /** nobody: nobody teaches it; over: its period has ended today. */
  status: "nobody" | "over";
};

/** A teacher whose last day has passed, with her lessons on the day that nobody has taken over (#1106). */
export type LeftTeacher = { staffId: string; leftOn: string; rows: LeftRow[] };

/**
 * The safety net for a teacher who leaves (#1106): her lessons on a day after
 * her last day that are still hers in the timetable, in the person's
 * Sections, so they never go untaught unnoticed. A lesson the admin gave to
 * someone else has ended and is another teacher's lesson now, so it is not
 * here. "Waiting for you" lists these (readLeftNeeds()); the Substitution
 * page offers a substitute for each through buildCoverDay() with `leavers`
 * (L6b). A lesson an absence of hers still takes her out of stays on her card
 * among those away and is not listed twice, and one with a substitute
 * confirmed for the day (`covers`, that day's) is seen to and left out.
 * Whoever left first comes first,
 * each lesson in the order the day runs.
 */
export function leftOnDay(
  input: Pick<CoverDayInput, "day" | "now" | "periods" | "lessons" | "groups" | "absences" | "covers" | "staff" | "mySections" | "closedSections">,
): LeftTeacher[] {
  const { day, now, periods, absences, mySections } = input;
  const left = new Map(input.staff.flatMap((s) => (s.leftOn !== null && s.leftOn < day ? [[s.id, s.leftOn] as const] : [])));
  if (left.size === 0) return [];
  // A lesson with a substitute confirmed for the day is seen to (L6b), unless
  // that substitute has left by then herself: buildCoverDay() shows it as
  // needing someone (coverLeft), so Waiting for you keeps asking too.
  const covered = new Set(input.covers.filter((c) => !left.has(c.staffId)).map((c) => c.lessonId));
  const groups = new Map(input.groups.map((g) => [g.id, g] as const));
  const period = new Map(periods.map((p) => [p.id, p] as const));
  const theirs = lessonsOn(day, input.lessons, groups, input.closedSections)
    .filter((l) => {
      const p = period.get(l.periodId);
      return (
        p !== undefined &&
        left.has(l.staffId) &&
        !covered.has(l.id) &&
        (groups.get(l.groupId)?.sectionIds ?? []).some((s) => mySections.has(s)) &&
        absenceIn(absences, l.staffId, day, p) === null
      );
    })
    .sort((a, b) => period.get(a.periodId)!.startsAt.localeCompare(period.get(b.periodId)!.startsAt) || a.id.localeCompare(b.id));
  const byTeacher = new Map<string, LeftTeacher>();
  for (const l of theirs) {
    const teacher = byTeacher.get(l.staffId) ?? { staffId: l.staffId, leftOn: left.get(l.staffId)!, rows: [] };
    byTeacher.set(l.staffId, teacher);
    const over = now !== null && period.get(l.periodId)!.endsAt <= now;
    teacher.rows.push({ lessonId: l.id, periodId: l.periodId, groupId: l.groupId, roomId: l.roomId, status: over ? "over" : "nobody" });
  }
  return [...byTeacher.values()].sort((a, b) => a.leftOn.localeCompare(b.leftOn) || a.staffId.localeCompare(b.staffId));
}

/** A teacher the person may mark away, with her last day at the school, if one is set. */
export type MarkableTeacher = { id: string; name: string; leftOn: string | null };

/**
 * Whom the person may mark away on the Substitution page, by name: the
 * teachers in their Sections (`here`), never the admin or themselves, and no
 * one whose last day has passed by today. The form narrows the list to the day
 * its absence starts (offeredFrom()) and stops its last day at hers
 * (lastDayTo()).
 */
export function markableOn(staff: readonly DayStaff[], here: ReadonlySet<string>, self: string | null, today: string): MarkableTeacher[] {
  return staff
    .filter((s) => here.has(s.id) && !s.isAdmin && s.id !== self && (s.leftOn === null || s.leftOn >= today))
    .map((s) => ({ id: s.id, name: s.name, leftOn: s.leftOn }))
    .sort((a, b) => a.name.localeCompare(b.name, "en"));
}

/**
 * The teachers "Mark a teacher absent" offers for an absence starting on
 * `from`: report_absence() refuses an absence that runs past a last day
 * (absence_after_leaving), so a teacher whose last day is before `from` is
 * not offered. Offering her led only to that refusal (#1121).
 */
export function offeredFrom<T extends { leftOn?: string | null }>(teachers: readonly T[], from: string): T[] {
  return teachers.filter((t) => t.leftOn == null || t.leftOn >= from);
}

/**
 * The last day a form lets an absence or a leave reach: the person's last day
 * at the school, or `latest` (the form's own limit), whichever is sooner.
 * report_absence() and apply_leave() refuse a day past a last day
 * (absence_after_leaving, leave_after_leaving), so the absence form, her own
 * "I can't come today" and the Leave page's form stop there (#1121, #1124).
 */
export function lastDayTo(leftOn: string | null, latest: string): string {
  return leftOn !== null && leftOn < latest ? leftOn : latest;
}

/** How many of the day's periods still need cover, and whose they are. */
export function needingCover(day: AbsentTeacher[]): { periods: number; teacherIds: string[] } {
  // A leaver's lessons are listed apart in "Waiting for you" (readLeftNeeds()).
  const teachers = day.filter((t) => !t.leftOn && t.rows.some((r) => r.status === "needs"));
  return { periods: teachers.reduce((n, t) => n + t.rows.filter((r) => r.status === "needs").length, 0), teacherIds: teachers.map((t) => t.staffId) };
}
