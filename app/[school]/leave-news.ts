/**
 * Who is on leave, on the staff home (docs/leave.md, "What leave changes";
 * the owner's decision 4 of 17 November 2026, that the whole staff sees who
 * is on leave, and his answer A(a), names and dates only, never the kind of
 * leave or the note):
 *
 *   - in "What's happening in school", one line for each colleague on
 *     approved leave today or in the next seven days: "Ritu Sharma is on
 *     leave today", "... until 21 November 2026", "... will be on leave, 20
 *     November to 21 November 2026". The person's own leave is on their
 *     Leave page, not here;
 *   - for the principal, the tile "On leave today" under "Your school at a
 *     glance": how many are away today, how many of them for half a day, and
 *     how many more this week. Numbers only, like the tiles beside it.
 *
 * Both come from one read of staff_on_leave() (migration 20261117060000),
 * which answers only the school's own staff and gives no kind or note. A
 * failed read leaves the lines out (nothing in the news claims that nobody is
 * away) and puts "Couldn't read" on the principal's tile.
 *
 * leaveNewsItems and leaveTileWords are pure and tested (leave-news.test.ts).
 */

import { addDays } from "@/lib/calendar/days";
import type { NewsItem } from "@/lib/notices/staff-items";
import { dayInWords, rangeInWords } from "@/lib/school/dates";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import { isAdminRole } from "@/lib/roles";
import { seesTheSchoolAtAGlance } from "./cover/month-read";

/** How many days ahead a colleague's leave shows: today and the next seven. */
export const LEAVE_AHEAD_DAYS = 7;

/** One approved leave, as staff_on_leave() gives it. */
export type OnLeaveRow = { staffId: string; name: string; startsOn: string; endsOn: string; half: boolean };

export type LeaveAhead = { rows: OnLeaveRow[] } | { failed: true };

type Actor = Pick<StaffActor, "supabase" | "schoolId" | "role">;

export const LEAVE_NEWS_WORDS = {
  today: (name: string) => `${name} is on leave today`,
  todayHalf: (name: string) => `${name} is on leave today, for half a day`,
  until: (name: string, day: string) => `${name} is on leave until ${day}`,
  ahead: (name: string, dates: string) => `${name} will be on leave, ${dates}`,
  aheadHalf: (name: string, day: string) => `${name} will be on leave for half a day, ${day}`,
  detail: "Staff leave",
  tile: {
    label: "On leave today",
    staff: (n: number) => (n === 1 ? "member of staff" : "members of staff"),
    nobody: "Nobody is on leave today.",
    half: (n: number) => (n === 1 ? "1 of them for half a day" : `${n} of them for half a day`),
    week: (n: number, nobodyToday: boolean) => `${n} ${nobodyToday ? "" : "more "}in the next 7 days`,
    failed: "Couldn't read who is on leave. Try again in a moment.",
  },
} as const;

/** The leave of today and the next seven days, for the home's news and the principal's tile. Never throws. */
export async function readLeaveAhead(actor: Actor, today: string): Promise<LeaveAhead> {
  try {
    const rows = readData(
      await actor.supabase.rpc("staff_on_leave", { p_school: actor.schoolId, p_from: today, p_to: addDays(today, LEAVE_AHEAD_DAYS) }),
    ) ?? [];
    return {
      rows: rows.map((r) => ({ staffId: r.staff_id, name: r.full_name, startsOn: r.starts_on, endsOn: r.ends_on, half: r.half })),
    };
  } catch (error) {
    console.error("[home] who is on leave could not be read:", error);
    return { failed: true };
  }
}

/**
 * One row for each unbroken stretch of one person's leave. Rows that start on
 * the same day (a sick day reported in two parts, Periods 1 to 4 and then 5
 * to 8, or half a day's leave with a sick half beside it) are that whole day
 * away, and rows that overlap or follow on the next day (casual leave that
 * ran out and a second kind taking over, or two applications back to back)
 * are one absence: staff_on_leave() gives each leave of its own, and the
 * break between two kinds is not for colleagues to see (the owner's answer
 * A(a) of 17 November 2026). A weekend or holiday between two leaves is not
 * joined: this read does not know the school's closed days.
 */
export function joinHalves(rows: readonly OnLeaveRow[]): OnLeaveRow[] {
  // People in the order they first appear, each one's leave by first day.
  const byPerson = new Map<string, OnLeaveRow[]>();
  for (const r of rows) byPerson.set(r.staffId, [...(byPerson.get(r.staffId) ?? []), r]);
  const out: OnLeaveRow[] = [];
  for (const mine of byPerson.values()) {
    const joined: OnLeaveRow[] = [];
    for (const r of [...mine].sort((a, b) => a.startsOn.localeCompare(b.startsOn))) {
      const was = joined[joined.length - 1];
      // A half day beside another day stays its own row, so "half a day" is still said of it.
      if (was && r.startsOn <= addDays(was.endsOn, 1) && (r.startsOn === was.startsOn || (!was.half && !r.half))) {
        joined[joined.length - 1] = { ...was, endsOn: was.endsOn > r.endsOn ? was.endsOn : r.endsOn, half: false };
      } else {
        joined.push(r);
      }
    }
    out.push(...joined);
  }
  return out;
}

/**
 * Colleagues' leave in "What's happening in school", one line for each
 * person and first day. Never the person's own. The news puts every item in
 * the order it arrived (lib/notices/staff-items.ts, schoolNewsItems).
 */
export function leaveNewsItems(ahead: LeaveAhead, me: string, today: string): NewsItem[] {
  if ("failed" in ahead) return [];
  const w = LEAVE_NEWS_WORDS;
  const last = addDays(today, LEAVE_AHEAD_DAYS);
  return joinHalves(ahead.rows)
    .filter((r) => r.staffId !== me && r.endsOn >= today && r.startsOn <= last)
    .map((r): NewsItem => {
      const first = dayInWords(r.startsOn) ?? r.startsOn;
      const what =
        r.startsOn <= today
          ? r.endsOn === today
            ? (r.half ? w.todayHalf : w.today)(r.name)
            : w.until(r.name, dayInWords(r.endsOn) ?? r.endsOn)
          : r.half
            ? w.aheadHalf(r.name, first)
            : w.ahead(r.name, r.startsOn === r.endsOn ? first : rangeInWords(r.startsOn, r.endsOn));
      // It arrives the day it starts to show, a week before its first day, so
      // a leave running for days is not "New" again each morning.
      const shows = addDays(r.startsOn, -LEAVE_AHEAD_DAYS);
      return {
        key: `staff-on-leave:${r.staffId}:${r.startsOn}`,
        what,
        detail: w.detail,
        arrivedAt: new Date(`${shows}T00:00:00+05:30`).toISOString(),
        href: null,
      };
    });
}

/** The tile of the principal and the admin: who is away today, of them for half a day, and how many more in the next seven days. */
export type LeaveTile = { today: number; half: number; later: number } | { failed: true };

/** The tile for the principal and the admin (Harsh, 13 December 2026), or null for anyone else. */
export async function readLeaveTile(actor: Actor, ahead: LeaveAhead, today: string): Promise<LeaveTile | null> {
  if (!isAdminRole(actor.role) && actor.role !== "principal") return null;
  try {
    if (!(await seesTheSchoolAtAGlance(actor))) return null;
  } catch (error) {
    console.error("[leave tile] couldn't tell whether this is the principal:", error);
    return { failed: true };
  }
  return leaveTileOf(ahead, today);
}

export function leaveTileOf(ahead: LeaveAhead, today: string): LeaveTile {
  if ("failed" in ahead) return { failed: true };
  const away = joinHalves(ahead.rows).filter((r) => r.startsOn <= today && today <= r.endsOn);
  const awayToday = new Set(away.map((r) => r.staffId));
  // Half a day only when every leave of theirs today is a half.
  const half = [...awayToday].filter((id) => away.every((r) => r.staffId !== id || r.half)).length;
  const last = addDays(today, LEAVE_AHEAD_DAYS);
  const later = new Set(ahead.rows.filter((r) => r.startsOn > today && r.startsOn <= last && !awayToday.has(r.staffId)).map((r) => r.staffId));
  return { today: awayToday.size, half, later: later.size };
}

export type LeaveTileWords = { label: string; count: string | null; line: string; detail: string | null; failed: boolean };

export function leaveTileWords(tile: LeaveTile): LeaveTileWords {
  const w = LEAVE_NEWS_WORDS.tile;
  if ("failed" in tile) return { label: w.label, count: null, line: w.failed, detail: null, failed: true };
  const week = tile.later > 0 ? w.week(tile.later, tile.today === 0) : null;
  if (tile.today === 0) return { label: w.label, count: null, line: w.nobody, detail: week, failed: false };
  const detail = [tile.half > 0 ? w.half(tile.half) : null, week].filter((s): s is string => s !== null).join(" · ");
  return { label: w.label, count: String(tile.today), line: w.staff(tile.today), detail: detail || null, failed: false };
}
