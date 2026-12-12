/**
 * Telling people about each cover (docs/timetable.md, "Telling people"; the
 * brief's question 5: the substitute on the home page and the bell, the
 * absent teacher and the Section's Class teacher; never parents). From the
 * school's covers of today and the next 14 days, those standing and those
 * called off, each with its lesson in words:
 *   - whoever covers, on the day, in "Waiting for you" and the bell, from
 *     when the day begins until the period ends, as today's meetings are
 *     (lib/my-calendar/soon.ts): "Cover Period 2, English, 3-A", opening My
 *     calendar on the day, or the register when it is open to them today
 *     (registers_i_cover(): the first lesson of the day while nobody has
 *     taken it, audit F-266; docs/timetable.md). Before the day,
 *     in "For your information": "You cover Period 2, English, 3-A on
 *     Thursday 19 November", and "… is called off" with why, until the day
 *     has passed;
 *   - the teacher who is away, in "For your information": "Ms Rao covers
 *     your Period 2, English, 3-A tomorrow", and "… no longer covers …" when
 *     the one covering is away too or whoever arranges cover called it off,
 *     until the day has passed. A cover changed to someone else is the new
 *     cover's news; one called off because she is back is no news to her;
 *   - the Class teacher of the Section, in "For your information": "Ms Rao
 *     covers Period 2 in 3-A on Thursday 19 November", opening Your Class,
 *     until the day has passed, and gone once called off;
 *   - whoever confirmed it, once it is called off because the teacher is
 *     back by someone else's press (she may say so herself at any time,
 *     audit F-177): "Mrs Sharma is back tomorrow", opening the Substitution
 *     page on that day, until the day has passed.
 * Nobody is told what they did themselves: a cover they confirmed, or one
 * they called off; nor that a cover was called off once it was given to the
 * same person again. A cover's news arrives when it was confirmed or called
 * off. Each item's key names its cover, so clearing one clears that news only.
 *
 * Pure: no Supabase, no React; read by readCoverNews() in ./read.ts.
 */

import type { InfoItem } from "@/lib/waiting/information";
import type { WaitingItem } from "@/lib/waiting/items";
import type { Terms } from "@/lib/terms";
import { clockWords } from "@/lib/agent/schedule";
import type { CoverKind } from "@/lib/timetable/suggest";
import { coverCopy, whenSaid } from "./copy";

/** Why a cover was called off (substitutions_cancelled_why_check). */
export type CalledOffWhy = "changed" | "absence_withdrawn" | "substitute_away" | "lesson_ended" | "cancelled" | "school_closed" | "plan_applied" | "plan_ended" | "notice_plan" | "timetable_replaced";

/** One cover of today or the next 14 days, with its lesson in words. */
export type CoverNewsRow = {
  id: string;
  lessonId: string;
  onDate: string;
  kind: CoverKind;
  /** Whoever covers it, and who confirmed it. */
  staffId: string;
  confirmedAt: string;
  confirmedBy: string;
  cancelledAt: string | null;
  cancelledBy: string | null;
  cancelledWhy: CalledOffWhy | null;
  /** The lesson's own teacher, who is away, or has left the school by that day (teacherLeft). */
  teacherId: string;
  period: string;
  /** "HH:MM". */
  startsAt: string;
  endsAt: string;
  /** "English, 3-A". */
  lesson: string;
  /** The lesson's Sections, each with its name: "3-A". */
  sections: readonly { id: string; label: string }[];
  room: string | null;
  substitute: string;
  teacher: string;
  /**
   * Whether the school teaches the lesson that day (lessonsOn(), as on My
   * calendar). A cover still standing on a day it does not is no duty, as on
   * a day the calendar closed after the cover was confirmed (#868), so it
   * makes no item.
   */
  taught: boolean;
  /**
   * Whether the school calendar closes that day for all of the lesson's
   * Sections. A cover called off on such a day is no news either: there was
   * nothing to cover. One called off for a lesson its group's closing or a
   * timetable change ended still tells why.
   */
  dayClosed: boolean;
  /**
   * Whether the cover stands in for a teacher who has left the school by that
   * day rather than one who is away: it has no absence behind it
   * (substitutions.absence_id is empty, confirm_cover(), L6b).
   */
  teacherLeft: boolean;
};

export type CoverNewsFacts = {
  /** The person's staff id. */
  me: string;
  today: string;
  /** The time in India now, "HH:MM". */
  now: string;
  /** The Sections the person is Class teacher of. */
  classSections: ReadonlySet<string>;
  /** The Sections whose register is open to the person today only (registers_i_cover()). */
  registers: ReadonlySet<string>;
};

const calendarDay = (slug: string, day: string) => `/${slug}/calendar?on=${day}`;

export function coverNews(slug: string, rows: readonly CoverNewsRow[], f: CoverNewsFacts, terms: Terms): { waiting: WaitingItem[]; information: InfoItem[] } {
  const w = coverCopy(terms).news;
  const times = (r: CoverNewsRow) => w.times(clockWords(r.startsAt), clockWords(r.endsAt), r.room);
  const waiting: WaitingItem[] = [];
  const information: InfoItem[] = [];
  const live = rows.filter((r) => r.cancelledAt === null && r.onDate >= f.today && r.taught);

  // Whoever covers, today: the period not yet over. The earliest of their covers in a Section whose register a cover opens to them takes them to it.
  const todays = live.filter((r) => r.staffId === f.me && r.onDate === f.today && r.endsAt > f.now).sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.id.localeCompare(b.id));
  const registerOf = new Map<string, string>();
  for (const section of f.registers) {
    const first = todays.find((r) => r.sections.some((s) => s.id === section));
    if (first && !registerOf.has(first.id)) registerOf.set(first.id, section);
  }
  for (const r of todays) {
    const register = registerOf.get(r.id);
    waiting.push({
      key: `cover-today:${r.id}`,
      what: w.today(r.period, r.lesson),
      detail: w.todayDetail(times(r), w.kind[r.kind], r.teacher),
      dueOn: r.onDate,
      arrivedOn: r.onDate,
      // A class the person is in, as a meeting is, not something sent to them.
      arrived: null,
      urgent: false,
      startsBefore: 0,
      href: register ? `/${slug}/sections/${register}/attendance` : calendarDay(slug, r.onDate),
      action: register ? w.takeRegister : w.seeIt,
    });
  }

  for (const r of live) {
    if (r.confirmedBy === f.me) continue;
    const when = whenSaid(r.onDate, f.today);
    if (r.staffId === f.me) {
      // On the day itself it is waiting for them instead.
      if (r.onDate === f.today) continue;
      information.push({
        key: `cover-yours:${r.id}`,
        what: w.yours(r.period, r.lesson, when),
        detail: w.yoursDetail(times(r), w.kind[r.kind], r.teacher),
        arrivedAt: r.confirmedAt,
        href: calendarDay(slug, r.onDate),
        action: w.seeIt,
      });
    } else if (r.teacherId === f.me) {
      information.push({
        key: `cover-for-you:${r.id}`,
        what: w.forYou(r.substitute, r.period, r.lesson, when),
        detail: w.forYouDetail(w.kind[r.kind], times(r)),
        arrivedAt: r.confirmedAt,
        href: calendarDay(slug, r.onDate),
        action: w.seeIt,
      });
    } else {
      const mine = r.sections.find((s) => f.classSections.has(s.id));
      if (!mine) continue;
      information.push({
        key: `cover-class:${r.id}`,
        what: w.inClass(r.substitute, r.period, mine.label, when),
        detail: w.inClassDetail(r.lesson, r.teacher, times(r), r.teacherLeft),
        arrivedAt: r.confirmedAt,
        href: `/${slug}/your-class?section=${mine.id}`,
        action: w.openClass,
      });
    }
  }

  /** Whoever confirmed them: the substitutions one press called off because the teacher is back, by that press. */
  const arrangedOff = new Map<string, CoverNewsRow[]>();
  for (const r of rows) {
    // Whoever called it off knows, except when it went as a side effect of saying a colleague is back from a long leave
    // (plan_ended, leave_plan_end()): the approver who pressed "Back today" may be the substitute of a class that came back.
    // So may the admin who pressed Apply on the plan for a leaver's notice period (notice_plan, apply_notice_plan()).
    if (r.cancelledAt === null || r.cancelledWhy === null || r.onDate < f.today || (r.cancelledBy === f.me && r.cancelledWhy !== "plan_ended" && r.cancelledWhy !== "notice_plan")) continue;
    // On a day the calendar closes for the lesson's Sections there was nothing to cover, so a cover called off then is no
    // news, unless whoever arranges it called it off because of the closure (docs/recheck.md): then it is the news.
    if (r.dayClosed && r.cancelledWhy !== "school_closed") continue;
    // Called off and then given to the same person again: the latest cover speaks for them, standing or called off in its
    // turn, so "Someone else covers it now" is never said of a cover they kept. One cover stands per lesson and day
    // (substitutions_live_uq), so a newer one for them was confirmed at or after this one was called off, taught or not.
    const offAt = Date.parse(r.cancelledAt);
    if (rows.some((l) => l !== r && l.lessonId === r.lessonId && l.onDate === r.onDate && l.staffId === r.staffId && Date.parse(l.confirmedAt) >= offAt)) continue;
    const when = whenSaid(r.onDate, f.today);
    // Called off because the school closed, and the closure taken back since: the cover stays off on a school day.
    const reopened = r.cancelledWhy === "school_closed" && !r.dayClosed;
    if (r.staffId === f.me) {
      const why = w.offWhy[r.cancelledWhy];
      information.push({
        key: `cover-off:${r.id}`,
        what: w.off(r.period, r.lesson, when),
        detail: reopened ? w.offReopened : why(r.teacher),
        arrivedAt: r.cancelledAt,
        href: calendarDay(slug, r.onDate),
        action: w.seeCalendar,
      });
    } else if (r.teacherId === f.me && (r.cancelledWhy === "substitute_away" || r.cancelledWhy === "cancelled" || r.cancelledWhy === "school_closed")) {
      information.push({
        key: `cover-for-you-off:${r.id}`,
        what: w.forYouOff(r.substitute, r.period, r.lesson, when),
        detail: reopened ? w.offReopened : w.forYouOffWhy[r.cancelledWhy](r.substitute),
        arrivedAt: r.cancelledAt,
        href: calendarDay(slug, r.onDate),
        action: w.seeCalendar,
      });
    } else if (r.confirmedBy === f.me && r.cancelledWhy === "absence_withdrawn" && r.teacherId !== f.me) {
      // She said she is back herself, or someone ended her leave early, since a teacher may at any time (audit F-177):
      // whoever arranged the substitution is told, so they are not left planning around it (F-281). Not once anyone was
      // confirmed for that lesson and day again since: she is away again, and the newer substitution speaks for it.
      if (rows.some((l) => l !== r && l.lessonId === r.lessonId && l.onDate === r.onDate && Date.parse(l.confirmedAt) >= offAt)) continue;
      const key = `${r.teacherId}|${r.onDate}|${r.cancelledAt}`;
      arrangedOff.set(key, [...(arrangedOff.get(key) ?? []), r]);
    }
  }
  // One item for each press that called them off, however many periods it freed: the earliest period first.
  for (const group of arrangedOff.values()) {
    const sorted = [...group].sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.id.localeCompare(b.id));
    const first = sorted[0]!;
    information.push({
      key: `cover-arranged-off:${[...group].map((r) => r.id).sort()[0]}`,
      what: w.arrangedOff(first.teacher, whenSaid(first.onDate, f.today)),
      detail: w.arrangedOffDetail(sorted.map((r) => ({ substitute: r.substitute, period: r.period, lesson: r.lesson }))),
      arrivedAt: first.cancelledAt!,
      href: first.onDate === f.today ? `/${slug}/cover` : `/${slug}/cover?on=${first.onDate}`,
      action: w.openSubstitution,
    });
  }
  return { waiting, information };
}
