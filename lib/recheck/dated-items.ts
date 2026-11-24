/**
 * The worked-out re-check cards (./dated-cards.ts) as items of "Waiting for
 * you" and the bell, tagged "From Rahat": "Cancel Olympiad Maths class on
 * Saturday 14 November?" for the meeting's organiser, "Move Unit test 2,
 * Maths, 4-A, to Monday 30 November?" for the test's teachers, "Make the marks
 * of Half-yearly exams due by Monday 30 November?" for whoever sets an exam
 * week's "Marks due by". Each is due on the arrangement's day, and is answered in place (WaitingItem.datedRecheck):
 * the step, or Keep, which keeps the card's key in cleared_items.
 *
 * A notice's deadline closed is a note in "For your information" for its
 * sender instead (noticeNoteItem): nothing to answer, since a notice is
 * never changed. So is a teaching group closed under a meeting that invites
 * it, for the meeting's organiser (reachNoteItem, ./reach-notes.ts).
 *
 * Pure: no Supabase, no React.
 */

import { istDayOf } from "@/lib/admissions/status-view";
import type { InfoItem } from "@/lib/waiting/information";
import type { WaitingItem } from "@/lib/waiting/items";
import { DATED_COPY } from "./copy";
import type { ExamCard, MeetingCard, NoticeNote, TestCard } from "./dated-cards";
import type { ReachNote } from "./reach-notes";

export function meetingRecheckItem(slug: string, card: MeetingCard, today: string): WaitingItem {
  const first = card.days[0]!;
  const many = card.days.length > 1;
  return {
    key: card.key,
    what: DATED_COPY.meeting.what(card.title, card.days, today),
    detail: DATED_COPY.meeting.detail(card.closure.why, many),
    dueOn: first,
    arrivedOn: istDayOf(card.closure.since),
    arrived: null,
    urgent: false,
    href: `/${slug}/calendar?on=${first}`,
    action: many ? DATED_COPY.action.cancel_days.many : DATED_COPY.action.cancel_days.one,
    datedRecheck: { flow: "meeting", ref: card.meetingId, key: card.key, step: "cancel_days", many },
    fromRahat: true,
  };
}

export function testRecheckItem(slug: string, card: TestCard): WaitingItem {
  return {
    key: card.key,
    what: card.moveTo !== null ? DATED_COPY.test.what(card.name, card.groupLabel, card.moveTo) : DATED_COPY.test.whatNoDay(card.name, card.groupLabel),
    detail: DATED_COPY.test.detail(card.on, card.closure.why),
    dueOn: card.on,
    arrivedOn: istDayOf(card.closure.since),
    arrived: null,
    urgent: false,
    href: `/${slug}/marks/tests/${card.testId}`,
    action: card.moveTo !== null ? DATED_COPY.action.move : DATED_COPY.action.open,
    datedRecheck: { flow: "test", ref: card.testId, key: card.key, step: card.moveTo !== null ? "move" : "open", many: false },
    fromRahat: true,
  };
}

/**
 * `admin`: the admin's card opens the exam week in School set-up, where its
 * date can be changed (and Change the date goes there); anyone else's opens
 * the School calendar, which shows the week and its date.
 */
export function examRecheckItem(slug: string, card: ExamCard, admin: boolean): WaitingItem {
  return {
    key: card.key,
    what: card.moveTo !== null ? DATED_COPY.exam.what(card.name, card.moveTo) : DATED_COPY.exam.whatNoDay(card.name),
    detail: DATED_COPY.exam.detail(card.due, card.closure.why),
    dueOn: card.due,
    arrivedOn: istDayOf(card.closure.since),
    arrived: null,
    urgent: false,
    href: admin ? `/${slug}/admin/calendar?session=${card.sessionId}` : `/${slug}/calendar?session=${card.sessionId}`,
    action: card.moveTo !== null ? DATED_COPY.action.move : DATED_COPY.action.open,
    datedRecheck: { flow: "exam", ref: card.examId, key: card.key, step: card.moveTo !== null ? "move" : "open", many: false },
    fromRahat: true,
  };
}

/** The note to a notice's sender, in "For your information", tagged "From Rahat": it arrived when the calendar closed the day. */
export function noticeNoteItem(slug: string, note: NoticeNote): InfoItem {
  return {
    key: note.key,
    what: DATED_COPY.notice.what(note.title, note.due),
    detail: DATED_COPY.notice.detail(note.audienceLabel, note.closure.why),
    arrivedAt: note.closure.since,
    href: `/${slug}/notices/${note.noticeId}`,
    action: DATED_COPY.notice.action,
    fromRahat: true,
  };
}

/** The note to a meeting's organiser, in "For your information", tagged "From Rahat": it arrived when the group was closed. */
export function reachNoteItem(slug: string, note: ReachNote, today: string): InfoItem {
  return {
    key: note.key,
    what: DATED_COPY.reach.what(note.group, note.closedOn, note.title, today),
    detail: DATED_COPY.reach.detail(note.next),
    arrivedAt: note.arrivedAt,
    href: `/${slug}/calendar?on=${note.next}`,
    action: DATED_COPY.reach.action,
    fromRahat: true,
  };
}
