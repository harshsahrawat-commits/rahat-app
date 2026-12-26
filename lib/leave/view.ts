/**
 * One leave as the Leave page, "Waiting for you" and "For your information"
 * show it (docs/leave.md, "The Leave page"): its dates in words, where it
 * stands, which button it carries, and a kind of leave's days in a line.
 * The rules for the buttons follow the database's own (migration
 * 20261117060000): she takes back an application nobody has decided
 * (withdraw_leave()), cancels an approved leave not yet begun
 * (cancel_leave()), and says she is back while one runs
 * (leave_back_today()); a sick day's leave ends only with its absence, from
 * "Cancel absence" on her home page. An approved leave with a day
 * still to give up also carries "Shorten leave" (change_leave_last_day(),
 * migration 20261122020000), and one whose last day was brought forward
 * runs, with its buttons, until the day she is back. The database checks
 * every rule again, so a button shown a moment too late is refused in words.
 *
 * Pure: no Supabase, no React.
 */

import { addDays } from "@/lib/calendar/days";
import { istToday } from "@/lib/dates";
import { daysInWords } from "./words";

export type LeaveState = "applied" | "approved" | "declined" | "withdrawn" | "cancelled";
export type LeaveSource = "applied" | "emergency" | "recorded";
export type LeaveHalf = "first" | "second" | "periods";

const STATES: readonly string[] = ["applied", "approved", "declined", "withdrawn", "cancelled"];
const SOURCES: readonly string[] = ["applied", "emergency", "recorded"];
const HALVES: readonly string[] = ["first", "second", "periods"];

export const isLeaveState = (v: unknown): v is LeaveState => typeof v === "string" && STATES.includes(v);
export const isLeaveSource = (v: unknown): v is LeaveSource => typeof v === "string" && SOURCES.includes(v);
export const isLeaveHalf = (v: unknown): v is LeaveHalf => typeof v === "string" && HALVES.includes(v);

/** One leave, as the screens read it. */
export type LeaveView = {
  id: string;
  staffId: string;
  typeName: string;
  startsOn: string;
  endsOn: string;
  half: LeaveHalf | null;
  source: LeaveSource;
  state: LeaveState;
  /** She is back from this day: the days from it no longer count. */
  backOn: string | null;
  note: string | null;
  declineReason: string | null;
  /** Who decided it, by name; null for a sick day's leave and one nobody has decided. */
  decidedBy: string | null;
  appliedAt: string;
  decidedAt: string | null;
  /** A training she chose herself, whose approver decides whether it is paid (audit F-178). */
  training?: boolean;
  /**
   * She said "Back today" once the school day had begun: today still
   * counts (leave_back_today()), so the leave runs to the end of today, on
   * its last day unchanged and otherwise back tomorrow, and only its absence
   * has ended, so nothing is left to end. Read only for her own leave
   * (app/[school]/leave/read.ts, readLeavePage).
   */
  saidBackToday?: boolean;
};

const DAY = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const DAY_MONTH = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
const DAY_ONLY = new Intl.DateTimeFormat("en-GB", { day: "numeric", timeZone: "UTC" });
const at = (iso: string) => new Date(`${iso}T00:00:00Z`);

/** "Friday 20 November". */
export function dayInWords(iso: string): string {
  return DAY.format(at(iso)).replace(",", "");
}

/** "20 November". */
export function dayMonthInWords(iso: string): string {
  return DAY_MONTH.format(at(iso));
}

/**
 * "Friday 20 November", "Friday 20 November, first half", "20 to 21 November",
 * "30 November to 2 December", "29 December 2026 to 2 January 2027".
 */
export function datesInWords(startsOn: string, endsOn: string, half: LeaveHalf | null = null): string {
  if (startsOn === endsOn) {
    const day = dayInWords(startsOn);
    if (half === "first") return `${day}, first half`;
    if (half === "second") return `${day}, second half`;
    if (half === "periods") return `${day}, some periods`;
    return day;
  }
  const [sy, sm] = startsOn.split("-");
  const [ey, em] = endsOn.split("-");
  if (sy !== ey) return `${DAY_MONTH.format(at(startsOn))} ${sy} to ${DAY_MONTH.format(at(endsOn))} ${ey}`;
  if (sm !== em) return `${DAY_MONTH.format(at(startsOn))} to ${DAY_MONTH.format(at(endsOn))}`;
  return `${DAY_ONLY.format(at(startsOn))} to ${DAY_MONTH.format(at(endsOn))}`;
}

/** The button a leave of her own carries today, if any. */
export type LeaveAction = "withdraw" | "cancel" | "back";

export function leaveAction(
  l: Pick<LeaveView, "state" | "source" | "startsOn" | "endsOn" | "backOn" | "saidBackToday">,
  today: string,
): LeaveAction | null {
  if (l.state === "applied") return "withdraw";
  // Back already: a day she is back that is still to come leaves it running until then.
  if (l.state !== "approved" || l.source === "emergency" || (l.backOn !== null && l.backOn <= today) || l.saidBackToday) return null;
  if (l.startsOn > today) return "cancel";
  if (lastDayOf(l) >= today) return "back";
  return null;
}

/** The day in India a moment falls on, as YYYY-MM-DD. */
function dayOf(at: string): string {
  const t = istToday(new Date(at));
  return `${t.year}-${String(t.month).padStart(2, "0")}-${String(t.day).padStart(2, "0")}`;
}

/**
 * Whether a leave's earlier last day was named ahead of time
 * (change_leave_last_day()) and not by her being back that day
 * (leave_back_today()): its last day falls after the day it was said on.
 * Named on the last day itself, the two leave the same row and both read as
 * being back that day.
 */
export function saidAhead(backOn: string | null, endedAt: string | null): boolean {
  return backOn !== null && endedAt !== null && addDays(backOn, -1) > dayOf(endedAt);
}

/** The last day a leave counts: its own, or the day before she is back. */
export function lastDayOf(l: Pick<LeaveView, "endsOn" | "backOn">): string {
  return l.backOn !== null && addDays(l.backOn, -1) < l.endsOn ? addDays(l.backOn, -1) : l.endsOn;
}

/**
 * The days "Shorten leave" may name for an approved leave, or null when
 * it has none to give up: from today or its first day, whichever is later,
 * to the day before its last (change_leave_last_day()).
 */
export function lastDayChoices(
  l: Pick<LeaveView, "state" | "source" | "startsOn" | "endsOn" | "backOn" | "saidBackToday">,
  today: string,
): { from: string; to: string } | null {
  if (l.state !== "approved" || l.source === "emergency" || l.saidBackToday) return null;
  const from = l.startsOn > today ? l.startsOn : today;
  const to = addDays(lastDayOf(l), -1);
  return from <= to ? { from, to } : null;
}

/** Where a leave stands, in a line under its dates. */
export function leaveStatus(l: LeaveView, today: string): string {
  switch (l.state) {
    case "applied":
      return "Waiting for a decision";
    case "withdrawn":
      return "Taken back";
    case "cancelled":
      return "Cancelled";
    case "declined":
      return l.decidedBy ? `Declined by ${l.decidedBy}` : "Declined";
    case "approved": {
      if (l.source === "emergency") {
        return l.backOn ? `Away at short notice, counted by itself. Back on ${dayInWords(l.backOn)}` : "Away at short notice, counted by itself";
      }
      if (l.saidBackToday) return "Back today, after the school day began, so today still counts";
      // Named ahead: the day after may be one the school is closed, so it says the last day of leave.
      if (l.backOn && l.backOn > today) return `Ends early: last day ${dayInWords(lastDayOf(l))}`;
      if (l.backOn) return `Back on ${dayInWords(l.backOn)}`;
      const by = l.source === "recorded" && l.decidedBy ? `Recorded by ${l.decidedBy}` : l.decidedBy ? `Approved by ${l.decidedBy}` : "Approved";
      return l.endsOn < today ? `${by}, taken` : by;
    }
  }
}

/** The leave the page lists as hers: what is waiting or still to come first, then the rest, the latest first. */
export function inPageOrder(leaves: readonly LeaveView[], today: string): LeaveView[] {
  const open = (l: LeaveView) => (l.state === "applied" || l.state === "approved") && l.endsOn >= today;
  return [...leaves].sort((a, b) => {
    if (open(a) !== open(b)) return open(a) ? -1 : 1;
    if (open(a)) return a.startsOn.localeCompare(b.startsOn) || a.id.localeCompare(b.id);
    return b.startsOn.localeCompare(a.startsOn) || a.id.localeCompare(b.id);
  });
}

/** One kind of leave and her days in its leave year (leave_balances()). */
export type LeaveBalance = {
  typeId: string;
  name: string;
  allowance: "year" | "each_time" | "none";
  allowed: number | null;
  taken: number;
  waiting: number;
  left: number | null;
};

/** "7 of 12 days left", "182 days each time", "2 days taken this year", "Nothing taken this year". */
export function balanceInWords(b: LeaveBalance): string {
  if (b.allowance === "year" && b.allowed !== null && b.left !== null) {
    if (b.left < 0) return `${daysInWords(-b.left)} over: those days are without pay`;
    return `${b.left} of ${b.allowed} ${b.allowed === 1 ? "day" : "days"} left`;
  }
  if (b.allowance === "each_time" && b.allowed !== null) return `${daysInWords(b.allowed)} each time`;
  return b.taken > 0 ? `${daysInWords(b.taken)} taken this year` : "Nothing taken this year";
}

/** "1 day waiting for a decision", or null. */
export function waitingInWords(b: Pick<LeaveBalance, "waiting">): string | null {
  return b.waiting > 0 ? `${daysInWords(b.waiting)} waiting for a decision` : null;
}

/** The latest day a leave may be applied for (a year ahead) and the earliest an approver records one (a month back), as apply_leave() allows. */
export function applyWindow(today: string, recording: boolean): { from: string; to: string } {
  return { from: recording ? addDays(today, -31) : today, to: addDays(today, 366) };
}

/**
 * A kind of leave that uses her paid days (paid, with an allowance): only
 * such a kind carries a training she chose, so that her approver's "Paid
 * leave" means just that. apply_leave() decides the same (leave_training);
 * supabase/rls.integration.test.ts compares the two (audit F-178).
 */
export function usesPaidDays(type: { paid: boolean; allowance: string }): boolean {
  return type.paid && type.allowance !== "none";
}

/**
 * The kinds of leave an Apply form offers, from the school's leave_types
 * rows: those not retired, in the rows' order, each marked when it uses her
 * paid days. The Leave page and readLeaveTypeChoices() both build their list
 * with it, so the Training box always has kinds to offer.
 */
export function leaveTypeChoices(
  rows: readonly { id: string; name: string; retired_at: string | null; paid: boolean; allowance: string }[],
): { id: string; name: string; paidDays: boolean }[] {
  return rows.filter((t) => t.retired_at === null).map((t) => ({ id: t.id, name: t.name, paidDays: usesPaidDays(t) }));
}
