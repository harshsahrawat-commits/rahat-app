/**
 * The notice period on the screens (docs/leaving-plan.md, Part 1; the owner,
 * 29 November 2026): the words for a last day that comes with less notice
 * than the school asks for, and the items that tell the admin a member of
 * staff's notice waits to be confirmed and the principal that it was.
 *
 * A short notice is only said, never refused (the owner's question 4): the
 * database keeps any last day (migration 20261130120000), and these words sit
 * beside the day on My details and on the admin's edit form.
 *
 * Pure: no Supabase, no React.
 */

import { istDayOf } from "@/lib/admissions/status-view";
import { addDays, daysBetween } from "@/lib/calendar/days";
import { dayInWords, dayWithWeekday } from "@/lib/school/dates";
import type { InfoItem } from "@/lib/waiting/information";
import type { WaitingItem } from "@/lib/waiting/items";
import { NOTICE_NOTE_MAX } from "./notice-words";

export const NOTICE_WORDS = {
  /** Beside a last day that comes with less notice than the school's setting. */
  short: (days: number) => `Less than the school's ${days} ${days === 1 ? "day's" : "days'"} notice`,
  waiting: (name: string, day: string) => `${name} gave notice: last day ${day}`,
  givenOn: (day: string) => `Given on ${day}`,
  confirm: "Confirm",
  confirming: "Confirming…",
  banner: (name: string, day: string, givenOn: string) => `${name} gave notice on ${givenOn}: last day ${day}.`,
  theirNote: (note: string) => `Their note: ${note}`,
  confirmHint: "Confirm saves this day as their last day. To save another day, press Edit.",
  confirmedSaved: (name: string, day: string) => `${name}'s last day is saved: ${day}.`,
  confirmed: (name: string, day: string) => `${name} leaves the school: last day ${day}`,
  confirmedDetail: "Their last day is saved in School set-up.",
  openDay: "Open the day in My calendar",
  /** Beside the list before Save when the kind chosen in the form asks other notice than the kind saved (#1575 review). */
  previewKind: (saved: number, chosen: number) =>
    `This list counts the ${noticeDays(saved)} notice of the kind saved now. Save counts the ${noticeDays(chosen)} notice of the kind you chose, which can change who receives their work.`,
} as const;

/** "30 days'" or "1 day's", before the word notice. */
function noticeDays(days: number): string {
  return `${days} ${days === 1 ? "day's" : "days'"}`;
}

function isDay(iso: string): boolean {
  return dayInWords(iso) !== null;
}

/**
 * Whether `lastDay` comes with less notice than the school's `noticeDays`,
 * counted from `from` (the day the notice was given, or today when the admin
 * types a day with no notice before it). Exactly the school's days is enough;
 * a school that asks for none never hears a day is short.
 */
export function shortNotice({ lastDay, from, noticeDays }: { lastDay: string; from: string; noticeDays: number }): boolean {
  if (noticeDays <= 0 || !isDay(lastDay) || !isDay(from)) return false;
  return daysBetween(from, lastDay) < noticeDays;
}

/**
 * How many days' notice a member of staff gives: her kind's own number when
 * it has one, else the school's (Harsh, 5 December 2026, audit F-153:
 * "This number can be the same for every employee of the school or even might
 * vary"). staff_notice_began() counts the same (migration 20261223180000).
 */
export function noticeDaysFor(rule: { days: number; byKind?: Readonly<Record<string, number>> }, kindId: string | null | undefined): number {
  const own = kindId ? rule.byKind?.[kindId] : undefined;
  return typeof own === "number" ? own : rule.days;
}

/**
 * The line beside the list before Save on the staff form when the admin has
 * also changed the person's kind to one asking other notice (#1575 review).
 * The list is read by the database's rules, which count the kind still saved
 * (staff_notice_began()) until Save stores the new one, and the notice period
 * can decide who receives their work; null when both kinds ask the same.
 */
export function previewKindNote(rule: { days: number; byKind?: Readonly<Record<string, number>> }, savedKindId: string | null | undefined, chosenKindId: string | null | undefined): string | null {
  const saved = noticeDaysFor(rule, savedKindId);
  const chosen = noticeDaysFor(rule, chosenKindId);
  return saved === chosen ? null : NOTICE_WORDS.previewKind(saved, chosen);
}

/** Each kind's own notice days, for the kinds that have one (audit F-153): the rest follow the school's number. */
export function kindNoticeDays(kinds: readonly { id: string; noticeDays: number | null }[]): Record<string, number> {
  return Object.fromEntries(kinds.filter((k) => k.noticeDays !== null).map((k) => [k.id, k.noticeDays as number]));
}

/** "Less than the school's 30 days' notice" when the day is short; null otherwise. */
export function noticeShortWords(input: { lastDay: string; from: string; noticeDays: number }): string | null {
  return shortNotice(input) ? NOTICE_WORDS.short(input.noticeDays) : null;
}

/**
 * The short-notice words beside a last day the admin types on the staff form
 * (check 8, Mr Khan), or null. Counted from the day the person gave notice or,
 * with none, from today. Nothing is said when a last day was already saved
 * (the admin is moving it, and the notice was weighed when it was first
 * saved), nor for a day already past, which catches the records up rather
 * than gives notice.
 */
export function typedDayShortWords(input: { typed: string; saved: string | null; givenOn: string | null; today: string; days: number }): string | null {
  if (!input.typed || input.saved || input.typed < input.today) return null;
  return noticeShortWords({ lastDay: input.typed, from: input.givenOn ?? input.today, noticeDays: input.days });
}

/**
 * A member of staff's notice, checked and tidied as give_leaving_notice()
 * keeps it, or the first thing wrong: a real day from today on, and a note of
 * at most 500 characters (counted as the database counts them). The day
 * they joined is the database's to check.
 */
export function checkStaffNotice(
  input: { lastDay: unknown; note: unknown },
  today: string,
): { ok: true; lastDay: string; note: string | null } | { ok: false; problem: "day" | "note" } {
  const lastDay = typeof input.lastDay === "string" ? input.lastDay : "";
  if (!isDay(lastDay) || lastDay < today) return { ok: false, problem: "day" };
  const tidy = typeof input.note === "string" ? input.note.replace(/\s+/g, " ").trim() : "";
  const note = tidy === "" ? null : tidy;
  if (note !== null && [...note].length > NOTICE_NOTE_MAX) return { ok: false, problem: "note" };
  return { ok: true, lastDay, note };
}

/** The first last day that is not short, for a hint beside the box. */
export function fullNoticeDay(from: string, noticeDays: number): string {
  return addDays(from, Math.max(0, noticeDays));
}

/** A member of staff's open notice, as the admin reads it. */
export type OpenStaffNotice = {
  id: string;
  staffId: string;
  name: string;
  lastDay: string;
  note: string | null;
  /** When it was given, an ISO time. */
  givenAt: string;
};

/** A notice the admin's Save settled, as the principal is told it. */
export type SettledStaffNotice = OpenStaffNotice & { settledAt: string; settledLastDay: string };

/**
 * One item of the admin's "Waiting for you" for each open notice: undated,
 * counting from the day it was given, as a person's request does. It opens
 * the person's page in School set-up, where "Confirm" saves the day.
 */
export function noticeWaitingItem(slug: string, n: OpenStaffNotice): WaitingItem {
  const givenOn = istDayOf(n.givenAt);
  return {
    key: `staff-notice:${n.id}`,
    what: NOTICE_WORDS.waiting(n.name, dayWithWeekday(n.lastDay) ?? n.lastDay),
    detail: n.note ?? NOTICE_WORDS.givenOn(dayInWords(givenOn) ?? givenOn),
    dueOn: null,
    arrivedOn: givenOn,
    arrived: "Sent",
    urgent: false,
    href: `/${slug}/admin/staff/${n.staffId}`,
    action: NOTICE_WORDS.confirm,
  };
}

/**
 * The principal's "For your information" once the admin's Save settles a
 * notice: the day saved, which may be another than the one named (the
 * plan's reading 2: the principal is told once the admin confirms). It opens
 * that day in My calendar, which every member of staff can open.
 */
export function noticeConfirmedInfoItem(slug: string, n: SettledStaffNotice): InfoItem {
  return {
    key: `staff-notice-confirmed:${n.id}`,
    what: NOTICE_WORDS.confirmed(n.name, dayWithWeekday(n.settledLastDay) ?? n.settledLastDay),
    detail: NOTICE_WORDS.confirmedDetail,
    arrivedAt: n.settledAt,
    href: `/${slug}/calendar?on=${n.settledLastDay}`,
    action: NOTICE_WORDS.openDay,
  };
}
