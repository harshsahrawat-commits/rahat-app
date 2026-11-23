/**
 * The finders of the re-check for everything dated (docs/recheck.md,
 * "Everything else dated"): from a flow's own records and the calendar, the
 * cards that stand now. Each is worked out the same way when the page is
 * drawn and when its button is pressed (app/actions/recheck-dated.ts), so a
 * press acts only on what still stands.
 *
 *   - meetingCards: a meeting or class the person set up, on days still to
 *     begin that the calendar closed for the whole school after it was set
 *     up or last changed (the day a meeting's card on My calendar names as
 *     closed, lib/my-calendar/build.ts). One card for each closure, with
 *     every day of the meeting it closes; Cancel calls those days off
 *     through cancel_meeting_day(). A day cancelled cannot be put back
 *     (meeting_days_off keeps a mark for good), so a closure taken back
 *     withdraws a card nobody answered and offers nothing back.
 *   - testCards: a test of a group the person keeps the marks of, not yet
 *     held or published, on a day the calendar closed for every Class of the
 *     group after the test was added. Move puts it on the next school day of
 *     the group within a month and the test's session.
 *   - examCards: an exam week's "Marks due by", still to come, on a day the
 *     calendar closed for every Class of the week after the date was set.
 *     Move writes the week again with the next school day within a month and
 *     the 90 days its marks may be due in (set_exam_marks_due()).
 *
 *   - noticeNotes: a notice the person sent, not withdrawn, whose deadline
 *     is still to come and falls on a day the calendar closed, for every
 *     Class it reached, after it was sent. A notice is never changed, so
 *     this is a note in "For your information", not a card: the sender can
 *     withdraw it and send it again with another date.
 *
 * A card the person kept (its key in cleared_items) is left out; a note they
 * cleared is left out by "For your information" itself.
 *
 * Pure: no Supabase, no React.
 */

import { istDayOf } from "@/lib/admissions/status-view";
import { addDays, MARKS_DUE_WITHIN, type DatedCalendar } from "@/lib/calendar/days";
import { dayCancelled, dayTimes, lastDay, meetingDays, type MeetingSeries } from "@/lib/my-calendar/meetings";
import { closedAfter, datedKey, nextOpenDay, type CalendarHistory, type Closure, type HistoryDay } from "./dated";

/** How far ahead a test or a "Marks due by" may be moved: past this, the card asks for a date instead of proposing one. */
export const MOVE_WITHIN_DAYS = 30;

export type MeetingCard = {
  key: string;
  meetingId: string;
  ruleId: string;
  title: string;
  /** The days the closure closes that are still to begin, in order. */
  days: string[];
  closure: Closure;
};

/**
 * When the person last set the meeting: set up, or changed since. Any change
 * counts, its words or link included, because the form it is changed on
 * names every closed day of the meeting beside the dates
 * (app/[school]/calendar/meeting/MeetingForm.tsx), so a meeting saved with a
 * closed day in it is kept on that day knowingly.
 */
function arrangedAt(m: Pick<MeetingSeries, "invitedAt" | "changedAt">): string {
  return m.changedAt !== null && Date.parse(m.changedAt) > Date.parse(m.invitedAt) ? m.changedAt : m.invitedAt;
}

export function meetingCards(
  meetings: readonly MeetingSeries[],
  history: CalendarHistory,
  today: string,
  now: Date,
  kept: ReadonlySet<string>,
): MeetingCard[] {
  const cards: MeetingCard[] = [];
  for (const m of meetings) {
    if (!m.mine) continue;
    const since = arrangedAt(m);
    const byRule = new Map<string, MeetingCard>();
    for (const day of meetingDays(m, today, lastDay(m))) {
      if (dayTimes(m, day).start.getTime() <= now.getTime() || dayCancelled(m, day) !== null) continue;
      const closure = closedAfter(history, day, null, since, now);
      if (!closure) continue;
      // One card for each closure: its rule and the moment it closed the day.
      const key = datedKey("meeting", m.id, closure);
      const known = byRule.get(key);
      if (known) known.days.push(day);
      else byRule.set(key, { key, meetingId: m.id, ruleId: closure.ruleId, title: m.title, days: [day], closure });
    }
    for (const card of byRule.values()) if (!kept.has(card.key)) cards.push(card);
  }
  return cards;
}

/** A test of the person's groups not yet held or published, as the waiting list's read gives it (app/[school]/recheck-reads.ts). */
export type UpcomingTest = {
  testId: string;
  name: string;
  /** "Maths, 4-A". */
  groupLabel: string;
  conductedOn: string;
  marksDueOn: string | null;
  /** The Classes of the group's Sections. */
  classLevelIds: readonly string[];
  /**
   * When it was added, an ISO time. A test's row keeps no time for when its
   * date was last set, and the time of its last save moves with any change
   * (its name, its maximum), which would take away a card still standing for
   * a closed day. So a test moved onto a day closed after it was added is
   * asked about too: the test's form names no closed day, so the teacher has
   * not been told.
   */
  addedAt: string;
};

export type TestCard = {
  key: string;
  testId: string;
  ruleId: string;
  name: string;
  groupLabel: string;
  on: string;
  /** The next school day of the group within MOVE_WITHIN_DAYS and the test's session; null when none comes, and the card asks for a date. */
  moveTo: string | null;
  /** Its "Marks due by" after the move: kept, or cleared when it would fall before the new day (then a week after the test, as the form reads an empty one). */
  marksDueAfter: string | null;
  closure: Closure;
};

export function testCards(
  tests: readonly UpcomingTest[],
  calendars: readonly DatedCalendar[],
  history: CalendarHistory,
  today: string,
  now: Date,
  kept: ReadonlySet<string>,
): TestCard[] {
  const cards: TestCard[] = [];
  for (const t of tests) {
    if (t.conductedOn < today) continue;
    const closure = closedAfter(history, t.conductedOn, t.classLevelIds, t.addedAt, now);
    if (!closure) continue;
    const key = datedKey("test", t.testId, closure, t.conductedOn);
    if (kept.has(key)) continue;
    // A test stays in its session (the database refuses a date outside it).
    const session = calendars.find((c) => c.startsOn <= t.conductedOn && t.conductedOn <= c.endsOn);
    const within = addDays(t.conductedOn, MOVE_WITHIN_DAYS);
    const moveTo = session ? nextOpenDay(calendars, t.conductedOn, t.classLevelIds, session.endsOn < within ? session.endsOn : within) : null;
    const marksDueAfter = moveTo !== null && t.marksDueOn !== null && t.marksDueOn < moveTo ? null : t.marksDueOn;
    cards.push({ key, testId: t.testId, ruleId: closure.ruleId, name: t.name, groupLabel: t.groupLabel, on: t.conductedOn, moveTo, marksDueAfter, closure });
  }
  return cards;
}

export type ExamCard = {
  key: string;
  /** The exam week as first saved, so a card and its Keep stay the same when the week is renamed or its dates change. */
  examId: string;
  /** Its row as it stands now, which Move writes again (set_exam_marks_due()). */
  dayId: string;
  sessionId: string;
  ruleId: string;
  name: string;
  /** Its "Marks due by": the day the calendar closed. */
  due: string;
  /** The next school day of the week's Classes within MOVE_WITHIN_DAYS and the 90 days after the week; null when none comes. */
  moveTo: string | null;
  closure: Closure;
};

/**
 * The exam weeks whose "Marks due by" is still to come and falls on a day the
 * calendar closed after the date was set, for whoever may set it (the
 * examination in-charge, the principal and the admin, as set_exam_marks_due()
 * allows). The date counts as set when the week was last saved with another
 * date, or none: a week written again with the same date (renamed, its days
 * changed) keeps the moment, as a day renamed keeps its closure. A whole-school
 * week asks the school's own calendar; a week of some Classes asks theirs, and
 * the day must be closed for all of them.
 *
 * With no school day close enough to propose, the date can be changed only on
 * the school calendar, which the admin keeps: so that card goes to the admin
 * alone (`opensCalendar`), with Change the date.
 */
export function examCards(
  history: CalendarHistory,
  calendars: readonly DatedCalendar[],
  today: string,
  now: Date,
  kept: ReadonlySet<string>,
  opensCalendar: boolean,
): ExamCard[] {
  const byId = new Map<string, HistoryDay>(history.days.map((d) => [d.id, d] as const));
  const cards: ExamCard[] = [];
  for (const week of history.days) {
    const due = week.marksDueOn;
    if (week.kind !== "exam" || week.removedAt !== null || due === null || due < today) continue;
    // Back along the rows it wrote again: the first saved, and when the date was last set.
    let first = week;
    let setAt = week.createdAt;
    let sameDate = true;
    const seen = new Set<string>([week.id]);
    while (first.replacesId !== null) {
      const before = byId.get(first.replacesId);
      if (!before || seen.has(before.id)) break;
      seen.add(before.id);
      sameDate = sameDate && before.kind === "exam" && before.marksDueOn === due;
      if (sameDate) setAt = before.createdAt;
      first = before;
    }
    const classes = week.wholeSchool ? null : week.classLevelIds;
    const closure = closedAfter(history, due, classes, setAt, now);
    if (!closure) continue;
    const key = datedKey("exam", first.id, closure, due);
    if (kept.has(key)) continue;
    // Marks are due on or after the week's last day and within 90 days of it (calendar_marks_due).
    const within = addDays(due, MOVE_WITHIN_DAYS);
    const latest = addDays(week.endsOn, MARKS_DUE_WITHIN);
    const moveTo = nextOpenDay(calendars, due, classes, latest < within ? latest : within);
    if (moveTo === null && !opensCalendar) continue;
    cards.push({ key, examId: first.id, dayId: week.id, sessionId: week.sessionId, ruleId: closure.ruleId, name: week.name, due, moveTo, closure });
  }
  return cards;
}

/** A notice the person sent, not withdrawn, with a deadline still to come, as app/[school]/recheck-reads.ts reads it. */
export type SentDeadline = {
  noticeId: string;
  title: string;
  /** Who it went to, in the words they saw: "Parents of 8-B". */
  audienceLabel: string;
  dueOn: string;
  sentAt: string;
  /** The Classes it reached; null for the school as a whole (every family, or staff). */
  classLevelIds: readonly string[] | null;
};

export type NoticeNote = {
  /** recheck:notice:<notice>:<rule>:<moment>, so clearing it holds only for this closure. */
  key: string;
  noticeId: string;
  title: string;
  audienceLabel: string;
  due: string;
  closure: Closure;
};

/**
 * The notes for a sender's notices. The Classes a notice reached hold while
 * its deadline is in the session it was sent in; a deadline in the next
 * session finds its children promoted to other Classes and Sections, so that
 * deadline asks the school's own calendar.
 */
export function noticeNotes(notices: readonly SentDeadline[], history: CalendarHistory, today: string, now: Date): NoticeNote[] {
  const sessionOf = (day: string) => history.sessions.find((s) => s.startsOn <= day && day <= s.endsOn)?.id ?? null;
  const notes: NoticeNote[] = [];
  for (const n of notices) {
    if (n.dueOn < today) continue;
    const sameSession = sessionOf(n.dueOn) !== null && sessionOf(n.dueOn) === sessionOf(istDayOf(n.sentAt));
    const closure = closedAfter(history, n.dueOn, sameSession ? n.classLevelIds : null, n.sentAt, now);
    if (!closure) continue;
    notes.push({
      key: `recheck:notice:${n.noticeId}:${closure.ruleId}:${Date.parse(closure.since)}`,
      noticeId: n.noticeId,
      title: n.title,
      audienceLabel: n.audienceLabel,
      due: n.dueOn,
      closure,
    });
  }
  return notes;
}
