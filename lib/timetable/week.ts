/**
 * The week of lessons as School set-up shows it (docs/timetable.md): which
 * day a change takes effect, which lessons stand from then, and how a
 * Section's or a teacher's week fills the grid of periods and weekdays. The
 * database keeps every lesson dated, so a change ends one lesson and starts
 * another and last term's week stays on record. Pure, so it is tested alone.
 */

import { addDays } from "@/lib/calendar/days";

/** 1 Monday to 6 Saturday, as lessons.weekday holds them. */
export const WEEKDAYS = [1, 2, 3, 4, 5, 6] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export function isWeekday(value: unknown): value is Weekday {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 6;
}

export type LessonRow = {
  id: string;
  period_id: string;
  weekday: number;
  teaching_group_id: string;
  staff_id: string;
  room_id: string | null;
  valid_from: string;
  valid_to: string | null;
};

/**
 * The first day a change to a session's week can take: today while the
 * session runs, its first day before it starts, and none once it has ended
 * (days already taught stay as they were, as the guard says).
 */
export function changeDay(today: string, session: { startsOn: string; endsOn: string }): string | null {
  if (today > session.endsOn) return null;
  return today < session.startsOn ? session.startsOn : today;
}

/** The day before, for ending a lesson the day a change starts. */
export function dayBefore(day: string): string {
  return addDays(day, -1);
}

/**
 * The lessons that stand on `day` or start after it: the week a change made
 * that day would alter. A lesson that ended before then is history.
 */
export function standingFrom<L extends Pick<LessonRow, "valid_to">>(lessons: readonly L[], day: string): L[] {
  return lessons.filter((l) => l.valid_to === null || l.valid_to >= day);
}

/** "periodId:weekday", one box of the grid. */
export function slotKey(periodId: string, weekday: number): string {
  return `${periodId}:${weekday}`;
}

/** The lessons of each box of the grid, in the order given. */
export function bySlot<L extends Pick<LessonRow, "period_id" | "weekday">>(lessons: readonly L[]): Map<string, L[]> {
  const out = new Map<string, L[]>();
  for (const l of lessons) {
    const key = slotKey(l.period_id, l.weekday);
    const list = out.get(key);
    if (list) list.push(l);
    else out.set(key, [l]);
  }
  return out;
}

/** How many boxes of the week hold at least one lesson: a Section's filled periods, or a teacher's load. */
export function filledSlots(lessons: readonly Pick<LessonRow, "period_id" | "weekday">[]): number {
  return new Set(lessons.map((l) => slotKey(l.period_id, l.weekday))).size;
}

/**
 * Whether the week shows Saturday: unless the school's calendar for the
 * session closes every Saturday, and no lesson is set on one anyway. With no
 * calendar yet it shows, since most schools open on some Saturdays.
 */
export function showsSaturday(saturdays: string | null, lessons: readonly Pick<LessonRow, "weekday">[]): boolean {
  return saturdays !== "none" || lessons.some((l) => l.weekday === 6);
}

/**
 * The teachers of a group on `day`, from Who teaches what: an assignment
 * holds from its first day through its last.
 */
export function teachersOn(
  assignments: readonly { staff_id: string; teaching_group_id: string; valid_from: string; valid_to: string | null }[],
  groupId: string,
  day: string,
): string[] {
  return [
    ...new Set(
      assignments
        .filter((a) => a.teaching_group_id === groupId && a.valid_from <= day && (a.valid_to === null || a.valid_to >= day))
        .map((a) => a.staff_id),
    ),
  ];
}
