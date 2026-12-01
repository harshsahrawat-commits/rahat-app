/**
 * A family telling the school their child is leaving, on the screens
 * (docs/leaving-plan.md, Part 1; docs/leaving.md, "The notice period"): the
 * words of "Tell the school Aarav is leaving" on the child's page for
 * parents, the checks made before anything is sent (the same ones
 * tell_school_child_leaving() makes, migration 20261130120000), the day the
 * office can record the leaving from, and the office's item in "Waiting for
 * you".
 *
 * The office records a leaving at most 60 days ahead (Record leaving's own
 * rule, LEAVING_DAYS_AHEAD in leavingProblem; withdraw_student() sets no limit
 * ahead), but a family's notice is never turned away (the
 * plan's reading 4): a notice for a day further off is kept, and the
 * office's item arrives once the day is within 60 days.
 *
 * Pure: no Supabase, no React.
 */

import { istDayOf } from "@/lib/admissions/status-view";
import { LEAVING_DAYS_AHEAD } from "@/lib/admissions/leaving";
import { addDays } from "@/lib/calendar/days";
import { dayInWords, dayWithWeekday } from "@/lib/school/dates";
import type { WaitingItem } from "@/lib/waiting/items";

/** The longest reason, and the longest new school's name, as tell_school_child_leaving() keeps them. */
export const FAMILY_REASON_MAX = 200;
export const NEW_SCHOOL_MAX = 200;

export const FAMILY_NOTICE_WORDS = {
  heading: "Leaving the school",
  intro: (first: string) => `If ${first} is leaving the school, tell the school here with ${first}'s last day, as early as you know it.`,
  tell: (first: string) => `Tell the school ${first} is leaving`,
  lastDay: (first: string) => `${first}'s last day`,
  reason: (first: string) => `Why ${first} is leaving`,
  reasonHint: "A few words, such as \"We are moving to Pune\".",
  newSchool: "The new school",
  newSchoolHint: "Optional. The school's name, if you know it.",
  sure: "The school office is told at once. You can take it back until the office records the leaving.",
  send: (first: string) => `Tell the school ${first} is leaving`,
  sending: "Telling the school…",
  cancel: "Cancel",
  told: (first: string, day: string) => `You told the school ${first} is leaving. Last day: ${day}.`,
  toldBy: (name: string, day: string) => `Told by ${name} on ${day}.`,
  yourReason: (reason: string) => `Reason: ${reason}`,
  theNewSchool: (name: string) => `New school: ${name}`,
  takeBack: "Take back",
  takeBackSure: (first: string) => `Take back telling the school ${first} is leaving?`,
  takeBackYes: "Yes, take it back",
  takingBack: "Taking it back…",
  keep: "Keep it",
  recorded: (first: string, day: string) => `The school has recorded ${first}'s leaving. Last day: ${day}.`,
  loading: "Loading…",
  errors: {
    day: (first: string) => `Choose ${first}'s last day, from today on.`,
    reason: `Write the reason in a few words, at most ${FAMILY_REASON_MAX} characters.`,
    newSchool: `Keep the new school's name to ${NEW_SCHOOL_MAX} characters.`,
    open: (first: string) => `The school already has your notice that ${first} is leaving.`,
    notOnRoll: (first: string) => `The school's records already show ${first} leaving before that day. Ask the office if it needs to change.`,
    settled: (first: string) => `The school has already recorded ${first}'s leaving. Ask the office to change it.`,
    notYours: "This child isn't one of yours in Rahat.",
    failed: "Rahat couldn't do that just now. Try again.",
  },
  /** The office's item in "Waiting for you". */
  item: {
    what: (child: string, day: string) => `Record leaving: ${child}, last day ${day}`,
    detail: (by: string, reason: string) => `Told by ${by}: ${reason}`,
    action: "Record leaving",
  },
  /** On the child's page for the office, above Record leaving. */
  office: {
    told: (by: string, toldOn: string, day: string) => `${by} told the school on ${toldOn}: last day ${day}.`,
    reason: (reason: string) => `Reason: ${reason}`,
    newSchool: (name: string) => `New school: ${name}`,
    fromLater: (day: string) => `The office can record it from ${day}, 60 days before the last day.`,
  },
} as const;

/** "15/12/2026" is not a day; "2026-12-15" is. */
function isDay(iso: unknown): iso is string {
  return typeof iso === "string" && dayInWords(iso) !== null;
}

/** Its length as the database counts it (char_length: characters, not UTF-16 units). */
export function charLength(text: string): number {
  return [...text].length;
}

/** Spaces tidied; null for nothing. */
function tidy(text: unknown): string | null {
  if (typeof text !== "string") return null;
  const t = text.replace(/\s+/g, " ").trim();
  return t === "" ? null : t;
}

export type FamilyTelling = { lastDay: string; reason: string; newSchool: string | null };
export type FamilyProblem = "day" | "reason" | "newSchool";

/** The parents' telling, checked and tidied, or the first thing wrong with it. */
export function checkFamilyTelling(
  input: { lastDay: unknown; reason: unknown; newSchool: unknown },
  today: string,
): { ok: true; telling: FamilyTelling } | { ok: false; problem: FamilyProblem } {
  if (!isDay(input.lastDay) || input.lastDay < today) return { ok: false, problem: "day" };
  const reason = tidy(input.reason);
  if (reason === null || charLength(reason) > FAMILY_REASON_MAX) return { ok: false, problem: "reason" };
  const newSchool = tidy(input.newSchool);
  if (newSchool !== null && charLength(newSchool) > NEW_SCHOOL_MAX) return { ok: false, problem: "newSchool" };
  return { ok: true, telling: { lastDay: input.lastDay, reason, newSchool } };
}

/**
 * The first day the office can record the leaving: the day the family told
 * the school, or 60 days before the last day when that is later, since
 * Record leaving takes a day at most 60 days ahead (leavingProblem,
 * LEAVING_DAYS_AHEAD; withdraw_student() sets no limit ahead).
 */
export function recordLeavingFrom({ toldOn, lastDay }: { toldOn: string; lastDay: string }): string {
  const earliest = addDays(lastDay, -LEAVING_DAYS_AHEAD);
  return earliest > toldOn ? earliest : toldOn;
}

/**
 * What the office's Record leaving is filled in with from a family's open
 * notice: the last day once it can be recorded (null before, with the day it
 * can be from), and the family's reason either way.
 */
export function recordLeavingPrefill(
  told: { toldOn: string; lastDay: string; reason: string },
  today: string,
): { lastDay: string | null; reason: string; from: string | null } {
  const from = recordLeavingFrom(told);
  return from > today ? { lastDay: null, reason: told.reason, from } : { lastDay: told.lastDay, reason: told.reason, from: null };
}

/** A family's open notice, as the office reads it. */
/** One of a child's admissions, as the office reads it. */
export type RollAdmission = { studentId: string; leftOn: string | null; enteredInErrorAt: string | null; admittedOn: string };

/**
 * Whether a family's notice for this last day can still be recorded: the
 * child is not archived, and has an admission with no last day saved, not
 * entered in error, that began on or before the day. This is the rule
 * tell_school_child_leaving() and withdraw_student()'s lock apply (migration
 * 20261130120000); the tenant-isolation case "the office's list keeps a
 * family's notice exactly while tell_school_child_leaving would take one for
 * that day" compares the two. A child the office cannot read is not on the
 * roll.
 */
export function onTheRollFor(
  admissions: readonly RollAdmission[],
  child: { id: string; archivedAt: string | null } | undefined,
  lastDay: string,
): boolean {
  if (!child || child.archivedAt !== null) return false;
  return admissions.some((a) => a.studentId === child.id && a.leftOn === null && a.enteredInErrorAt === null && a.admittedOn <= lastDay);
}

export type OpenFamilyNotice = {
  id: string;
  studentId: string;
  childName: string;
  lastDay: string;
  reason: string;
  newSchool: string | null;
  toldByName: string;
  /** When it was told, an ISO time. */
  toldAt: string;
};

/**
 * The office's item to record a family's notice, from the day it can be
 * recorded, due on the last day; null before that day. It opens the child's
 * page, where Record leaving is filled in from the notice.
 */
export function familyNoticeItem(slug: string, n: OpenFamilyNotice, today: string): WaitingItem | null {
  const from = recordLeavingFrom({ toldOn: istDayOf(n.toldAt), lastDay: n.lastDay });
  if (from > today) return null;
  const w = FAMILY_NOTICE_WORDS.item;
  return {
    key: `family-notice:${n.id}`,
    what: w.what(n.childName, dayWithWeekday(n.lastDay) ?? n.lastDay),
    detail: w.detail(n.toldByName, n.reason),
    dueOn: n.lastDay,
    arrivedOn: from,
    arrived: null,
    urgent: false,
    href: `/${slug}/students/${n.studentId}#child-leaving`,
    action: w.action,
  };
}
