/**
 * Today's meetings and classes as the "starting soon" bar and "Waiting for
 * you" show them (the My calendar plan, pull request 5: "Ten minutes before
 * a meeting, the top bar on any open Rahat page says 'Staff meeting starts
 * in 8 minutes' with Join, for staff and, new on their side, for parents.
 * Today's meetings also sit in Waiting for you until they end.").
 *
 * A slot is one day's meeting still to end today: not cancelled, and not one
 * the person (or, for a family, every child invited) said they can't come
 * to. The bar shows a slot from ten minutes before it starts until it ends;
 * which words it says is worked out against a moment the caller passes, so
 * the browser's own clock never decides it (components/app/MeetingSoonBar.tsx
 * counts from the server's clock at the read).
 *
 * Pure: no Supabase, no React.
 */

import { clockWords } from "@/lib/agent/schedule";
import { joinNames } from "@/lib/notices/parent-items";
import type { WaitingItem } from "@/lib/waiting/items";
import type { FamilyMeeting } from "./family";
import { dayCancelled, dayTimes, endClock, joinWords, meetingDays, timesWords, type MeetingSeries } from "./meetings";
import { FAMILY_CALENDAR_WORDS as F, SOON_WORDS as S } from "./words";

/** How long before a meeting the bar shows it. */
export const SOON_MINUTES = 10;

/** One day's meeting still to end, as the bar and the list need it. */
export type MeetingSlot = {
  /** Stable for this meeting on this day: the bar's "Hide" and the list's key name it. */
  key: string;
  meetingId: string;
  day: string;
  title: string;
  /** When it starts and ends, as ISO moments. */
  startsAt: string;
  endsAt: string;
  /** "4 pm to 5 pm". */
  times: string;
  /** "5 pm", for "has started, until 5 pm". */
  until: string;
  link: string | null;
  /** "Join on Google Meet"; null with no link. */
  join: string | null;
  place: string | null;
  /** For a family: "For Aarav Sharma"; null on the staff side. */
  whose: string | null;
};

function slotOf(m: MeetingSeries, day: string, whose: string | null): MeetingSlot {
  const { start, end } = dayTimes(m, day);
  return {
    key: `meeting-today:${m.id}:${day}`,
    meetingId: m.id,
    day,
    title: m.title,
    startsAt: start.toISOString(),
    endsAt: end.toISOString(),
    times: timesWords(m.startsAt, m.minutes),
    until: clockWords(endClock(m.startsAt, m.minutes).at),
    link: m.link,
    join: m.link ? joinWords(m.link) : null,
    place: m.place,
    whose,
  };
}

/** Today's slots of a member of staff's meetings, theirs and those that invite them, the earliest first. */
export function staffSlots(meetings: readonly MeetingSeries[], today: string, now: Date): MeetingSlot[] {
  return slots(meetings, today, now, (m, day) => (m.myCantCome.includes(day) ? null : { whose: null }));
}

/** A family's slot, with the school and the children still coming, so each child's page can show it. */
export type FamilySlot = MeetingSlot & { schoolId: string; studentId: string; studentIds: string[] };

/** Today's slots of the meetings that invite a family's children, unless every child invited can't come. */
export function familySlots(meetings: readonly FamilyMeeting[], today: string, now: Date): FamilySlot[] {
  const byId = new Map(meetings.map((m) => [m.id, m]));
  const coming = (m: FamilyMeeting, day: string) => m.children.filter((c) => !c.cantCome.includes(day));
  return slots(meetings, today, now, (m, day) => {
    const kids = coming(m, day);
    return kids.length === 0 ? null : { whose: F.whose(joinNames(kids.map((c) => c.name))) };
  }).map((slot) => {
    const m = byId.get(slot.meetingId)!;
    const ids = coming(m, slot.day).map((c) => c.studentId);
    return { ...slot, schoolId: m.schoolId, studentId: ids[0]!, studentIds: ids };
  });
}

function slots<M extends MeetingSeries>(meetings: readonly M[], today: string, now: Date, keep: (m: M, day: string) => { whose: string | null } | null): MeetingSlot[] {
  const out: MeetingSlot[] = [];
  for (const m of meetings) {
    for (const day of meetingDays(m, today, today)) {
      if (dayCancelled(m, day) !== null || dayTimes(m, day).end.getTime() <= now.getTime()) continue;
      const kept = keep(m, day);
      if (kept) out.push(slotOf(m, day, kept.whose));
    }
  }
  return out.sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.title.localeCompare(b.title));
}

/** Where a slot stands at a moment: not yet near, within ten minutes of its start, under way, or ended. */
export function slotState(slot: Pick<MeetingSlot, "startsAt" | "endsAt">, nowMs: number): "later" | "soon" | "on" | "over" {
  const start = Date.parse(slot.startsAt);
  if (nowMs >= Date.parse(slot.endsAt)) return "over";
  if (nowMs >= start) return "on";
  return start - nowMs <= SOON_MINUTES * 60_000 ? "soon" : "later";
}

/** The bar's line: "Staff meeting starts in 8 minutes", "… starts now", or "… has started, until 5 pm". */
export function slotWords(slot: Pick<MeetingSlot, "title" | "startsAt" | "until">, nowMs: number): string {
  const left = Date.parse(slot.startsAt) - nowMs;
  if (left <= 0) return S.started(slot.title, slot.until);
  return S.startsIn(slot.title, Math.ceil(left / 60_000));
}

/**
 * A slot as an item of "Waiting for you": due today and in the bell from its
 * day, as a reminder is, until it ends; its button opens the calendar on the
 * day, where Join and the card are.
 */
export function slotItem(slot: MeetingSlot, href: string): WaitingItem {
  return {
    key: slot.key,
    what: slot.title,
    detail: [S.itemDetail(slot.times, slot.place), slot.whose].filter((w): w is string => Boolean(w)).join(" · "),
    dueOn: slot.day,
    arrivedOn: slot.day,
    // A meeting the person is in, not something sent to them to do.
    arrived: null,
    urgent: false,
    startsBefore: 0,
    href,
    action: S.action,
  };
}
