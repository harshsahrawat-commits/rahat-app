/**
 * A child's register as their parent sees it on the parent's side of
 * "Waiting for you" and "For your information" (the owner, 29 October 2026).
 * A child may leave home and never reach school, so the parent should know
 * each day once the register is marked:
 *
 *   - ABSENT TODAY is Urgent, at the top of "Waiting for you" and in the bell,
 *     on the day: "Riya Sharma was marked absent today." with "Marked at
 *     9:10 am in 4-A's register." Its one button, Clear, clears it;
 *     Clear all leaves it (./clear-all.ts).
 *   - FROM THE NEXT DAY the absence is under "For your information" for 30
 *     days, cleared by the parent or not. A day marked absent later than the
 *     day itself (a register changed within its seven days) goes straight
 *     there, new from the moment it was marked.
 *   - PRESENT, or on leave, is one quiet line at the top of the child's page,
 *     never a bell item: "Today: Present, marked at 9:10 am in 4-A's
 *     register". Approved and medical leave are not flagged at all: the school
 *     was told, usually by the parent.
 *   - ON A DAY THE SCHOOL IS CLOSED for the child's Class, by the school's
 *     calendar (lib/calendar/parent.ts), the line says so instead of "not
 *     marked yet": "Today: school is closed (Diwali break)" (the school
 *     calendar flow, step 5). A Sunday has no line, as before; a mark made on
 *     a closed day, because the class came in, is shown as any other.
 *
 * Both come from the register as it stands, so an absence the teacher
 * corrects while the register is open goes away by itself. Until the
 * session has a calendar, only Sundays are off (./register-item.ts).
 *
 * Pure: no Supabase, no React.
 */

import { addDays, isAttendanceStatus, type AttendanceStatus } from "@/lib/attendance/register";
import type { DayAnswer } from "@/lib/calendar/days";
import { closedWhy } from "@/lib/calendar/words";
import { formatDate } from "@/lib/dates";
import { INFO_COPY, INFO_DAYS, type InfoItem } from "./information";
import type { WaitingItem } from "./items";
import { isSunday } from "./register-item";

/** One day's mark, as the parent's register read returns it (parent_child_attendance). */
export type ChildMark = {
  day: string;
  status: string;
  /** The Section it was marked in: "4-A". */
  classLabel: string;
  /** When the mark was set, an ISO time; null when Rahat itself wrote it. */
  markedAt: string | null;
};

export type ChildToday =
  | { kind: "marked"; status: AttendanceStatus; time: string | null; classLabel: string }
  | { kind: "not_marked" }
  /** Why: "Diwali break", "Second Saturday". */
  | { kind: "closed"; why: string };

export const CHILD_ATTENDANCE_COPY = {
  absentToday: (name: string) => `${name} was marked absent today.`,
  absentOn: (name: string, day: string) => `${name} was absent on ${formatDate(day)}`,
  markedIn: (time: string | null, label: string) =>
    time ? `Marked at ${time} in ${label}'s register.` : `Marked in ${label}'s register.`,
  seeRegister: "Attendance register",
  status: {
    present: "Present",
    absent: "Absent",
    approved_leave: "On approved leave",
    medical_leave: "On medical leave",
  } satisfies Record<AttendanceStatus, string>,
  todayMarked: (status: string, time: string | null, label: string) =>
    time ? `Today: ${status}, marked at ${time} in ${label}'s register` : `Today: ${status}, marked in ${label}'s register`,
  notMarked: "Today's attendance isn't marked yet",
  closed: (why: string) => `Today: school is closed (${why})`,
} as const;

/** "9:10 am", in India's time. */
export function markTime(iso: string | null): string | null {
  if (!iso || Number.isNaN(Date.parse(iso))) return null;
  const parts = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).formatToParts(new Date(iso));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("hour")}:${get("minute")} ${get("dayPeriod").toLowerCase()}`;
}

/** The child's page, at the register: where every item about their attendance opens. */
export function registerHref(studentId: string): string {
  return `/parent/children/${encodeURIComponent(studentId)}#register`;
}

/**
 * Today's mark, for the quiet line at the top of the child's page, given
 * whether the school is open today for the child (lib/calendar/parent.ts,
 * childDay; null when the child has no place today). Null on a Sunday.
 */
export function childToday(marks: readonly ChildMark[], today: string, day: DayAnswer | null = null): ChildToday | null {
  const mark = marks.find((m) => m.day === today && isAttendanceStatus(m.status));
  if (mark) return { kind: "marked", status: mark.status as AttendanceStatus, time: markTime(mark.markedAt), classLabel: mark.classLabel };
  if (day ? day.why === "sunday" || (day.why === "no_calendar" && !day.open) : isSunday(today)) return null;
  if (day && !day.open) return { kind: "closed", why: closedWhy(day) ?? "" };
  return { kind: "not_marked" };
}

/** The quiet line's words. */
export function todayWords(today: ChildToday): string {
  if (today.kind === "not_marked") return CHILD_ATTENDANCE_COPY.notMarked;
  if (today.kind === "closed") return CHILD_ATTENDANCE_COPY.closed(today.why);
  return CHILD_ATTENDANCE_COPY.todayMarked(CHILD_ATTENDANCE_COPY.status[today.status], today.time, today.classLabel);
}

type Child = { id: string; fullName: string };

/** The day an absence item is about, from its key ("absent:<child>:<day>", "absent-on:<child>:<day>"); null for any other item. */
export function absenceDayOf(key: string): string | null {
  const match = /^absent(?:-on)?:[^:]+:(\d{4}-\d{2}-\d{2})$/.exec(key);
  return match ? match[1]! : null;
}

/** Today's absence as an Urgent waiting item, cleared on its own, never by Clear all; none when the child is not marked absent today. */
export function absenceWaiting(child: Child, marks: readonly ChildMark[], today: string): WaitingItem[] {
  const mark = marks.find((m) => m.day === today && m.status === "absent");
  if (!mark) return [];
  return [
    {
      key: `absent:${child.id}:${today}`,
      what: CHILD_ATTENDANCE_COPY.absentToday(child.fullName),
      detail: CHILD_ATTENDANCE_COPY.markedIn(markTime(mark.markedAt), mark.classLabel),
      // No deadline: the card says "Urgent", never "Due today".
      dueOn: null,
      arrivedOn: today,
      arrived: null,
      urgent: true,
      href: registerHref(child.id),
      action: INFO_COPY.clear,
      clears: true,
    },
  ];
}

/**
 * Each absence before today in the last 30 days as an item of "For your
 * information", new from when it was marked (or from the start of its day in
 * India when Rahat itself wrote it).
 */
export function absenceInformation(child: Child, marks: readonly ChildMark[], today: string): InfoItem[] {
  const first = addDays(today, -(INFO_DAYS - 1));
  return marks
    .filter((m) => m.status === "absent" && m.day < today && m.day >= first)
    .map((m) => ({
      key: `absent-on:${child.id}:${m.day}`,
      what: CHILD_ATTENDANCE_COPY.absentOn(child.fullName, m.day),
      detail: CHILD_ATTENDANCE_COPY.markedIn(markTime(m.markedAt), m.classLabel),
      arrivedAt: m.markedAt ?? new Date(Date.parse(`${m.day}T00:00:00+05:30`)).toISOString(),
      href: registerHref(child.id),
      action: CHILD_ATTENDANCE_COPY.seeRegister,
    }));
}
