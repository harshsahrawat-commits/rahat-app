/**
 * A teacher's own lessons and covers, day by day, for My calendar
 * (docs/timetable.md, "A teacher's own week"; "Still to build", item 1:
 * each teacher's own week). On each day the school is open for the
 * lesson's Sections, by the bell times of the session that day falls in:
 *   - the person's own lessons, each marked when they are away that
 *     period, with who covers it once someone does (a cover by someone
 *     whose last day has passed is no cover, as on the Cover page);
 *   - the lessons of others they cover, substitute or supervision, with
 *     whose lesson it is.
 * A cover called off is not one, so the reads hand in only the covers that
 * stand. A lesson on a day the calendar closes its Classes, or after its
 * group closed, is not taught (lessonsOn()), so it is left out.
 *
 * Pure: no Supabase, no React, so it is tested alone; the reads are
 * readMyLessons() in app/[school]/cover/read.ts.
 */

import { addDays, type DatedCalendar } from "@/lib/calendar/days";
import { closedSectionsOn, lessonsOn, takesOut, type DayAbsence, type DayGroup, type DayLesson, type DayPeriod } from "./cover-day";
import type { CoverKind } from "./suggest";

/** A session touching the days, with its bell times. */
export type TeachingSession = { id: string; startsOn: string; endsOn: string; periods: readonly DayPeriod[] };

/** A cover that stands, on one date. */
export type TeachingCover = { id: string; lessonId: string; onDate: string; kind: CoverKind; staffId: string };

export type TeachingInput = {
  /** The person whose days these are. */
  staffId: string;
  /** The first and last day, both included. */
  from: string;
  to: string;
  /** The sessions touching the days, the latest start first. */
  sessions: readonly TeachingSession[];
  /** The person's own lessons, and those of others they cover, each with its session. */
  lessons: readonly (DayLesson & { sessionId: string })[];
  groups: ReadonlyMap<string, DayGroup>;
  /** Each Section's Class, for the days the calendar closes it. */
  classOf: ReadonlyMap<string, string>;
  calendars: readonly DatedCalendar[];
  /** The covers that stand on the days: those the person takes, and those of their own lessons. */
  covers: readonly TeachingCover[];
  /** The person's own absences touching the days, those taken back included (takesOut() reads when). */
  absences: readonly DayAbsence[];
  /** "English, 3-A" by teaching group. */
  lessonWords: Readonly<Record<string, string>>;
  rooms: Readonly<Record<string, string>>;
  /** Every member of staff's name, past staff included. */
  names: Readonly<Record<string, string>>;
  /** Each cover's person's last day ("YYYY-MM-DD"), null while they are on the staff. */
  leftOn: Readonly<Record<string, string | null>>;
};

/** One period of the person's day: their own lesson, or one they cover. */
export type TeachingSlot = {
  /** Unique on the calendar: the lesson on its day, or the cover. */
  key: string;
  day: string;
  lessonId: string;
  /** "Period 2". */
  period: string;
  /** "HH:MM". */
  startsAt: string;
  endsAt: string;
  /** "English, 3-A". */
  what: string;
  room: string | null;
  /** teach: the person's own lesson; cover: someone else's they cover. */
  role: "teach" | "cover";
  /** For a cover: how they cover it, and whose lesson it is. */
  coverKind: CoverKind | null;
  teacher: string | null;
  /** For their own lesson: they are away that period. */
  away: boolean;
  /** For their own lesson: who covers it, and how; null while nobody does. */
  coveredBy: { name: string; kind: CoverKind } | null;
};

/** The session a day falls in: the latest to start, should two overlap. */
function sessionOn(sessions: readonly TeachingSession[], day: string): TeachingSession | null {
  return sessions.find((s) => s.startsOn <= day && day <= s.endsOn) ?? null;
}

/** The person's lessons and covers on each day from `from` to `to`, by day, then time, then words. */
export function teachingSlots(input: TeachingInput): TeachingSlot[] {
  const out: TeachingSlot[] = [];
  const lessonById = new Map(input.lessons.map((l) => [l.id, l] as const));
  const room = (id: string | null) => (id === null ? null : (input.rooms[id] ?? null));
  for (let day = input.from; day <= input.to; day = addDays(day, 1)) {
    const session = sessionOn(input.sessions, day);
    if (!session) continue;
    const periods = new Map(session.periods.map((p) => [p.id, p] as const));
    const covers = input.covers.filter((c) => c.onDate === day);
    const own = input.lessons.filter((l) => l.sessionId === session.id && l.staffId === input.staffId);
    const closed = closedSectionsOn(input.calendars, day, input.classOf);
    for (const l of lessonsOn(day, own, input.groups, closed)) {
      const period = periods.get(l.periodId);
      if (!period) continue;
      const found = covers.find((c) => c.lessonId === l.id && c.staffId !== input.staffId);
      const gone = found ? (input.leftOn[found.staffId] ?? null) : null;
      const cover = found && !(gone !== null && gone < day) ? found : null;
      out.push({
        key: `lesson:${l.id}:${day}`,
        day,
        lessonId: l.id,
        period: period.name,
        startsAt: period.startsAt,
        endsAt: period.endsAt,
        what: input.lessonWords[l.groupId] ?? "",
        room: room(l.roomId),
        role: "teach",
        coverKind: null,
        teacher: null,
        away: input.absences.some((a) => a.staffId === input.staffId && takesOut(a, day, period)),
        coveredBy: cover ? { name: input.names[cover.staffId] ?? "", kind: cover.kind } : null,
      });
    }
    for (const c of covers) {
      if (c.staffId !== input.staffId) continue;
      const l = lessonById.get(c.lessonId);
      // The lesson is the session's own, read with it; one of the person's own is never theirs to cover.
      const period = l && l.sessionId === session.id && l.staffId !== input.staffId ? periods.get(l.periodId) : undefined;
      if (!l || !period) continue;
      // A cover stands until someone calls it off, but a holiday added after it was confirmed calls off nothing:
      // a lesson the school does not teach that day is no duty, as for the person's own lessons above.
      if (lessonsOn(day, [l], input.groups, closed).length === 0) continue;
      out.push({
        key: `cover:${c.id}`,
        day,
        lessonId: l.id,
        period: period.name,
        startsAt: period.startsAt,
        endsAt: period.endsAt,
        what: input.lessonWords[l.groupId] ?? "",
        room: room(l.roomId),
        role: "cover",
        coverKind: c.kind,
        teacher: input.names[l.staffId] ?? "",
        away: false,
        coveredBy: null,
      });
    }
  }
  return out.sort((a, b) => a.day.localeCompare(b.day) || a.startsAt.localeCompare(b.startsAt) || a.what.localeCompare(b.what, "en", { numeric: true }));
}
