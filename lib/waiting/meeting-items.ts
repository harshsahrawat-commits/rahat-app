/**
 * Meetings and classes as items of a member of staff's "For your
 * information" (the My calendar plan: "A new invitation arrives in For your
 * information and the bell ('Mr Rao invited you: Staff meeting, Thu 12 Nov,
 * 4:00 pm'), and on the calendar at once", and "Everyone invited is told in
 * For your information ('Olympiad Maths class on Sat 14 Nov is
 * cancelled')"). From a colleague's meeting that invites the person
 * (staff_meetings(), migration 20261107150000):
 *   - the invitation, from when it reached them;
 *   - a change to its words or times after that;
 *   - the whole of it cancelled;
 *   - one day of it cancelled.
 * The person's own meetings make one kind, for the organiser alone: who
 * said "I can't come" to a day still ahead ("Aarav Sharma can't come to
 * Olympiad Maths class on Saturday, 14 November 2026"), one item a day,
 * new again when someone else answers (the plan's question 4, answer (a):
 * "I can't come" tells the organiser; pull request 5). Each item
 * stays 30 days from when it happened, or until cleared, and opens My
 * calendar on the meeting's day. A meeting already over when the news came
 * makes none. The parent's side (pull request 4) says the same of a child
 * of theirs: "Mrs Sharma invited Aarav Sharma: Olympiad Maths class, every
 * Saturday at 4 pm", one item however many of the family's children it
 * invites, opening the parent's calendar.
 *
 * Pure: no Supabase, no React.
 */

import { clockWords } from "@/lib/agent/schedule";
import { addDays, todayInIndia } from "@/lib/attendance/register";
import { dayCancelled, lastDay, meetingDays, weekdaysWords, type MeetingSeries } from "@/lib/my-calendar/meetings";
import { dayWithWeekday } from "@/lib/school/dates";
import type { FamilyMeeting } from "@/lib/my-calendar/family";
import { joinNames } from "@/lib/notices/parent-items";
import { INFO_DAYS, type InfoItem } from "./information";

export const MEETING_ITEM_COPY = {
  invited: (who: string, title: string, when: string) => `${who} invited you: ${title}, ${when}`,
  invitedChild: (who: string, children: string, title: string, when: string) => `${who} invited ${children}: ${title}, ${when}`,
  changed: (who: string, title: string, when: string) => `${who} changed ${title}: now ${when}`,
  cancelled: (who: string, title: string) => `${who} cancelled ${title}`,
  dayOff: (title: string, day: string) => `${title} on ${day} is cancelled`,
  cantCome: (names: readonly string[], title: string, day: string) =>
    names.length === 1 ? `${names[0]} can't come to ${title} on ${day}` : `${names.length} can't come to ${title} on ${day}: ${joinNames(names)}`,
  weekly: (days: string, clock: string) => `every ${days} at ${clock}`,
  once: (day: string, clock: string) => `${day}, ${clock}`,
  detail: "Your calendar",
  action: "See it on your calendar",
  forChildren: (names: string) => `For ${names}`,
} as const;

/** A change counts as news only when it came after the invitation, not in the same moment as it. */
const CHANGE_AFTER_MS = 60_000;

/** When it is held, in a line: "Thursday, 12 November 2026, 4 pm" or "every Saturday at 4 pm". */
function heldWords(m: MeetingSeries): string {
  const clock = clockWords(m.startsAt);
  return m.weekdays.length > 0 ? MEETING_ITEM_COPY.weekly(weekdaysWords(m.weekdays), clock) : MEETING_ITEM_COPY.once(dayWithWeekday(m.startsOn) ?? m.startsOn, clock);
}

/** The day My calendar opens on: the meeting's next day from today that is on, or its first. */
function dayToOpen(m: MeetingSeries, today: string): string {
  const next = meetingDays(m, today, addDays(today, 400)).find((d) => dayCancelled(m, d) === null);
  return next ?? (m.startsOn > today ? m.startsOn : today);
}

/** Whether a moment is within the 30 days an item stays. */
const recent = (at: string, today: string) => todayInIndia(new Date(at)) > addDays(today, -INFO_DAYS);

/**
 * The organiser's news of their own meeting: for each day from today on that
 * is still held, who can't come, in one item. The key carries the
 * newest answer's moment, so an item cleared comes back when someone else
 * answers; an answer taken back leaves the others.
 */
function cantComeItems(slug: string, m: MeetingSeries, today: string): InfoItem[] {
  const byDay = new Map<string, { names: string[]; at: string }>();
  for (const c of m.cantCome) {
    if (c.on < today || dayCancelled(m, c.on) !== null) continue;
    const day = byDay.get(c.on) ?? { names: [], at: c.at };
    day.names.push(c.name);
    if (c.at > day.at) day.at = c.at;
    byDay.set(c.on, day);
  }
  return [...byDay.entries()]
    .filter(([, d]) => recent(d.at, today))
    .map(([on, d]) => ({
      key: `meeting-cant:${m.id}:${on}:${d.at}`,
      what: MEETING_ITEM_COPY.cantCome(d.names, m.title, dayWithWeekday(on) ?? on),
      detail: MEETING_ITEM_COPY.detail,
      href: `/${slug}/calendar?on=${on}`,
      action: MEETING_ITEM_COPY.action,
      arrivedAt: d.at,
    }));
}

/** The news of the colleagues' meetings that invite the person, as items, and who can't come to the person's own. */
export function meetingInfoItems(slug: string, meetings: readonly MeetingSeries[], today: string): InfoItem[] {
  const items: InfoItem[] = [];
  for (const m of meetings) {
    if (lastDay(m) < today) continue;
    if (m.mine) {
      items.push(...cantComeItems(slug, m, today));
      continue;
    }
    const base = { detail: MEETING_ITEM_COPY.detail, href: `/${slug}/calendar?on=${dayToOpen(m, today)}`, action: MEETING_ITEM_COPY.action };
    if (recent(m.invitedAt, today)) {
      items.push({ ...base, key: `meeting-invite:${m.id}`, what: MEETING_ITEM_COPY.invited(m.organiserName, m.title, heldWords(m)), arrivedAt: m.invitedAt });
    }
    if (m.changedAt && Date.parse(m.changedAt) - Date.parse(m.invitedAt) > CHANGE_AFTER_MS && recent(m.changedAt, today) && m.cancelledAt === null) {
      items.push({ ...base, key: `meeting-changed:${m.id}:${m.changedAt}`, what: MEETING_ITEM_COPY.changed(m.organiserName, m.title, heldWords(m)), arrivedAt: m.changedAt });
    }
    if (m.cancelledAt && recent(m.cancelledAt, today)) {
      items.push({ ...base, href: `/${slug}/calendar`, key: `meeting-cancelled:${m.id}`, what: MEETING_ITEM_COPY.cancelled(m.organiserName, m.title), arrivedAt: m.cancelledAt });
    }
    for (const off of m.daysOff) {
      if (off.on < today || !recent(off.at, today) || Date.parse(off.at) < Date.parse(m.invitedAt)) continue;
      items.push({
        ...base,
        href: `/${slug}/calendar?on=${off.on}`,
        key: `meeting-day-off:${m.id}:${off.on}`,
        what: MEETING_ITEM_COPY.dayOff(m.title, dayWithWeekday(off.on) ?? off.on),
        arrivedAt: off.at,
      });
    }
  }
  return items;
}

/**
 * The news of the meetings and classes that invite a child of the family, as
 * the parent's items: the same four as a member of staff's, one item however
 * many of the children a meeting invites, each opening the parent's calendar
 * on the meeting's day. An invitation counts from when it first reached one
 * of the children.
 */
export function familyMeetingInfoItems(meetings: readonly FamilyMeeting[], today: string): (InfoItem & { studentId: string; studentIds: string[]; schoolId: string })[] {
  const items: (InfoItem & { studentId: string; studentIds: string[]; schoolId: string })[] = [];
  for (const m of meetings) {
    if (m.children.length === 0 || lastDay(m) < today) continue;
    const names = joinNames(m.children.map((c) => c.name));
    const base = {
      detail: MEETING_ITEM_COPY.forChildren(names),
      href: `/parent/calendar?on=${dayToOpen(m, today)}`,
      action: MEETING_ITEM_COPY.action,
      studentId: m.children[0]!.studentId,
      studentIds: m.children.map((c) => c.studentId),
      schoolId: m.schoolId,
    };
    if (recent(m.invitedAt, today)) {
      items.push({ ...base, key: `meeting-invite:${m.id}`, what: MEETING_ITEM_COPY.invitedChild(m.organiserName, names, m.title, heldWords(m)), arrivedAt: m.invitedAt });
    }
    if (m.changedAt && Date.parse(m.changedAt) - Date.parse(m.invitedAt) > CHANGE_AFTER_MS && recent(m.changedAt, today) && m.cancelledAt === null) {
      items.push({ ...base, key: `meeting-changed:${m.id}:${m.changedAt}`, what: MEETING_ITEM_COPY.changed(m.organiserName, m.title, heldWords(m)), arrivedAt: m.changedAt });
    }
    if (m.cancelledAt && recent(m.cancelledAt, today)) {
      items.push({ ...base, href: "/parent/calendar", key: `meeting-cancelled:${m.id}`, what: MEETING_ITEM_COPY.cancelled(m.organiserName, m.title), arrivedAt: m.cancelledAt });
    }
    for (const off of m.daysOff) {
      if (off.on < today || !recent(off.at, today) || Date.parse(off.at) < Date.parse(m.invitedAt)) continue;
      items.push({
        ...base,
        href: `/parent/calendar?on=${off.on}`,
        key: `meeting-day-off:${m.id}:${off.on}`,
        what: MEETING_ITEM_COPY.dayOff(m.title, dayWithWeekday(off.on) ?? off.on),
        arrivedAt: off.at,
      });
    }
  }
  return items;
}
