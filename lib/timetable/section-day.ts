/**
 * One Section's day, period by period, for the Rahat bar's "Who is substituting
 * in 3-A's Period 2?" (docs/timetable.md, "From the Rahat bar"): each lesson the
 * Section has that day, with its teacher, its room and the cover that stands
 * for it. Two groups of the Section in one period (its Hindi and Sanskrit
 * groups) are both listed.
 *
 * Covers are what every member of staff reads; absences are not, so a lesson
 * with no cover is simply the timetable's: nothing here says whether its
 * teacher is away, and never why. A cover by someone whose last day has
 * passed is no cover, as on the Cover page (buildCoverDay()): it stays on
 * the record, but nobody is with the class. The reads are in
 * app/[school]/cover/read.ts (readSectionDay()); this is the pure half.
 */

import type { CoverKind } from "./suggest";
import { lessonsOn, type DayCover, type DayGroup, type DayLesson, type DayPeriod } from "./cover-day";

export type SectionLesson = {
  /** "Period 2". */
  period: string;
  /** "HH:MM". */
  startsAt: string;
  endsAt: string;
  /** "English, 3-A", or an option group with its Sections: "Hindi, 9-A, 9-B". */
  what: string;
  /** The timetable's teacher of the lesson. */
  teacher: string;
  room: string | null;
  /** Who covers it that day, and how, while a cover stands; null otherwise. */
  cover: { name: string; kind: CoverKind } | null;
};

export type SectionDayInput = {
  day: string;
  sectionId: string;
  periods: readonly DayPeriod[];
  lessons: readonly DayLesson[];
  groups: readonly DayGroup[];
  /** The Sections closed that day by the school calendar. */
  closed: ReadonlySet<string>;
  /** The covers that stand that day. */
  covers: readonly DayCover[];
  /** Each group's words ("English, 3-A"). */
  labels: Readonly<Record<string, string>>;
  rooms: Readonly<Record<string, string>>;
  /** Names by staff id, past staff included. */
  names: ReadonlyMap<string, string>;
  /** Each cover's person's last day ("YYYY-MM-DD"), null while they are on the staff. */
  leftOn: ReadonlyMap<string, string | null>;
};

/** The Section's lessons that day, in the bell times' order, then by their words. */
export function sectionDay(input: SectionDayInput): SectionLesson[] {
  if (input.closed.has(input.sectionId)) return [];
  const mine = new Map(input.groups.filter((g) => g.sectionIds.includes(input.sectionId)).map((g) => [g.id, g] as const));
  const order = new Map(input.periods.map((p, i) => [p.id, i] as const));
  const periodOf = new Map(input.periods.map((p) => [p.id, p] as const));
  const coverOf = new Map(input.covers.map((c) => [c.lessonId, c] as const));
  const name = (id: string) => input.names.get(id) || "A former member of staff";
  // Only the Section's own groups' lessons: lessonsOn() keeps a lesson whose group it was not given.
  return lessonsOn(input.day, input.lessons.filter((l) => mine.has(l.groupId)), mine, input.closed)
    .filter((l) => periodOf.has(l.periodId))
    .map((l) => ({ l, p: periodOf.get(l.periodId)! }))
    .sort((a, b) => (order.get(a.l.periodId) ?? 0) - (order.get(b.l.periodId) ?? 0) || (input.labels[a.l.groupId] ?? "").localeCompare(input.labels[b.l.groupId] ?? ""))
    .map(({ l, p }) => {
      const found = coverOf.get(l.id);
      const gone = found ? (input.leftOn.get(found.staffId) ?? null) : null;
      const cover = found && !(gone !== null && gone < input.day) ? found : null;
      return {
        period: p.name,
        startsAt: p.startsAt,
        endsAt: p.endsAt,
        what: input.labels[l.groupId] ?? "",
        teacher: name(l.staffId),
        room: l.roomId ? (input.rooms[l.roomId] ?? null) : null,
        cover: cover ? { name: name(cover.staffId), kind: cover.kind } : null,
      };
    });
}
