/**
 * The worked-out re-check cards (./dated-cards.ts) as items of "Waiting for
 * you" and the bell, tagged "From Rahat": "Cancel Olympiad Maths class on
 * Saturday 14 November?" for the meeting's organiser, "Move Unit test 2,
 * Maths, 4-A, to Monday 30 November?" for the test's teachers, "Make the marks
 * of Half-yearly exams due by Monday 30 November?" for whoever sets an exam
 * week's "Marks due by". Each is due on the arrangement's day, and is answered in place (WaitingItem.datedRecheck):
 * the step, or Keep, which keeps the card's key in cleared_items.
 *
 * Pure: no Supabase, no React.
 */

import { istDayOf } from "@/lib/admissions/status-view";
import type { WaitingItem } from "@/lib/waiting/items";
import { DATED_COPY } from "./copy";
import type { ExamCard, MeetingCard, TestCard } from "./dated-cards";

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
