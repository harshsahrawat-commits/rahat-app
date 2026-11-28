/**
 * The rules of the attendance register, kept pure so the page, its actions
 * and the tests share one copy (docs/school-architecture.md, part 9).
 *
 * WHO (the owner's decision, 1 October 2026): attendance is not private and
 * needs no authority over it, so any teacher marks any Section's attendance;
 * when 8-B's Class teacher is away, the teacher who has 8-B in the first
 * period marks it. Rahat records who marked each child. The office and the
 * counsellor do not; the admin may, in any Section (#1051), and so may the
 * principal, a teacher with more responsibilities (20261128000000, the owner,
 * 27 November 2026), an in-charge in her own Classes.
 *
 * WHEN: today and the six days before it, by the date in India. A day before
 * that is never changed, and a day still to come is not marked yet.
 *
 * The database holds both rules as well (migration 20261001150000), so these
 * are what the screens check first, in words, not the boundary.
 *
 * Pure: no Supabase, no React.
 */

import { istToday } from "@/lib/dates";
import { can, type Actor } from "@/lib/permissions/check";

export const ATTENDANCE_STATUSES = ["present", "absent", "approved_leave", "medical_leave"] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export function isAttendanceStatus(value: string): value is AttendanceStatus {
  return (ATTENDANCE_STATUSES as readonly string[]).includes(value);
}

/**
 * Whether the person takes attendance anywhere in the school: the Teacher
 * kind's tick by default (the owner, 1 October 2026), or an ability the admin
 * gave them for some Classes or a Section (#64). Which Sections, the database
 * decides (codes_for_section; its attendance rules refuse any other).
 */
export function takesAttendance(actor: Actor): boolean {
  return can(actor, "attendance.mark");
}

/** How many days can still be changed, counting today. */
export const CHANGEABLE_DAYS = 7;

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Today in India, as YYYY-MM-DD. */
export function todayInIndia(now: Date = new Date()): string {
  const t = istToday(now);
  return `${t.year}-${String(t.month).padStart(2, "0")}-${String(t.day).padStart(2, "0")}`;
}

/**
 * Today in India by the server's clock, worked out on a device whose own
 * clock may be wrong: `drawnAt` is the server's moment when the page was
 * drawn, `seenAt` the device's moment when the page first ran there, and
 * `now` the device's moment now. Only the time that passed on the device
 * counts, so a page left open past midnight still moves to the next day
 * (#909), and a laptop set to the wrong date does not move it (#919).
 */
export function todayByServerClock(drawnAt: number, seenAt: number, now: number): string {
  return todayInIndia(new Date(drawnAt + Math.max(0, now - seenAt)));
}

/** The device's moment each drawing of a page first ran here, by its `drawnAt`, for as long as the tab keeps Rahat loaded. */
const firstSeen = new Map<number, number>();

/**
 * The `seenAt` for todayByServerClock(): the device's moment the page drawn
 * at `drawnAt` first ran here. On Back or Forward, Next.js brings the page
 * back as it was first drawn, with the same `drawnAt` (its router cache
 * reuses pages for those, until the page is reloaded), and the form starts
 * afresh; taking the moment again then would lose the hours since, so a page
 * from last night would still count as last night (#930's review). Called on
 * the device only, from an effect.
 */
export function firstSeenAt(drawnAt: number, now: number): number {
  const seen = firstSeen.get(drawnAt);
  if (seen !== undefined) return seen;
  firstSeen.set(drawnAt, now);
  return now;
}

/** A YYYY-MM-DD date moved by `n` days. Calendar arithmetic in UTC, so no
 * clock or time zone can shift it. */
export function addDays(iso: string, n: number): string {
  const m = ISO.exec(iso);
  if (!m) throw new Error(`not a date: ${iso}`);
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + n));
  return d.toISOString().slice(0, 10);
}

/** Whether a day's attendance can still be marked or changed. */
export function isChangeable(day: string, today: string): boolean {
  return ISO.test(day) && day <= today && day >= addDays(today, -(CHANGEABLE_DAYS - 1));
}

/**
 * The days a teacher can mark or change, newest first: today and the six
 * days before it, but only those inside the session (a day before it began,
 * or after it ended, has no register).
 */
export function changeableDays(today: string, session: { startsOn: string; endsOn: string }): string[] {
  const days: string[] = [];
  for (let i = 0; i < CHANGEABLE_DAYS; i++) {
    const day = addDays(today, -i);
    if (day >= session.startsOn && day <= session.endsOn) days.push(day);
  }
  return days;
}

export type DayCounts = {
  present: number;
  absent: number;
  /** Approved leave and medical leave together. */
  onLeave: number;
  notMarked: number;
  total: number;
};

/** One day's totals, from each child's mark (null: not marked yet). */
export function countDay(marks: readonly (AttendanceStatus | null)[]): DayCounts {
  const counts: DayCounts = { present: 0, absent: 0, onLeave: 0, notMarked: 0, total: marks.length };
  for (const mark of marks) {
    if (mark === "present") counts.present++;
    else if (mark === "absent") counts.absent++;
    else if (mark === "approved_leave" || mark === "medical_leave") counts.onLeave++;
    else counts.notMarked++;
  }
  return counts;
}

/**
 * The order a register is called in: by roll number, read as a number where
 * it is one ("2" before "10"), then by name. A child with no roll number yet
 * comes after those with one.
 */
export function compareRoll(
  a: { rollNo: string | null; name: string },
  b: { rollNo: string | null; name: string },
): number {
  if (a.rollNo !== null && b.rollNo === null) return -1;
  if (a.rollNo === null && b.rollNo !== null) return 1;
  if (a.rollNo !== null && b.rollNo !== null) {
    const byRoll = a.rollNo.localeCompare(b.rollNo, "en", { numeric: true, sensitivity: "base" });
    if (byRoll !== 0) return byRoll;
  }
  return a.name.localeCompare(b.name, "en", { sensitivity: "base" });
}

/** A day as the register names it: "Today", "Yesterday", or "Mon 29 Sep". */
export function dayLabel(day: string, today: string): string {
  if (day === today) return "Today";
  if (day === addDays(today, -1)) return "Yesterday";
  const m = ISO.exec(day);
  if (!m) return day;
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))));
}

/** A day in full, for the page's heading: "Wednesday 1 October 2026". */
export function longDay(day: string): string {
  const m = ISO.exec(day);
  if (!m) return day;
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))));
}

/** "A", "A and B", "A, B and C": the people who marked a day, in the order given. */
export function namesList(names: readonly string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
