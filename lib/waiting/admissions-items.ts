/**
 * The admissions work as items in "Waiting for you", for whoever holds "admit
 * children" (pupils.admit), who acts on each (docs/build-plan.md, step 1; the
 * owner, 26 and 27 October 2026: routine work belongs in the list):
 *
 *   - New applications: those from the QR form that have not had a first
 *     look yet (status "submitted"), one card for them all. Entry-level
 *     applications are left out: their lists decide them, and their work is
 *     checking claims. A parent sent each one and it has no deadline, so the
 *     card counts in the bell from the day the oldest came in and says how
 *     long it has waited.
 *   - Questions from parents: families' questions about their child's points,
 *     asked in the scheme's window after a list (docs/admissions.md, step 18),
 *     due by the window's last day (the owner, 27 October 2026: admission
 *     questions use their real window dates). One card per window.
 *   - Checking claims: one card per entry Class with claims still to check,
 *     due on the day of the next list it has to put up, since a list can't be
 *     built while a claim is unchecked (build_entry_list, migration
 *     20261007120000).
 *
 * Each card opens the page where the work is done, and says how many wait
 * there. Pure: no Supabase, no React.
 */

import type { StepCode, StepDate } from "@/lib/admissions/entry-scheme-rules";
import type { WaitingItem } from "./items";

/** A scheme's lists, in the order they go up. */
export const LIST_ROUNDS = ["first", "second", "later"] as const;
export type ListRound = (typeof LIST_ROUNDS)[number];

/** The windows for questions: after the first list, and after the second. */
export type QueryRound = "first" | "second";

const LIST_STEP: Record<ListRound, StepCode> = { first: "first_list", second: "second_list", later: "later_list" };
const QUERY_STEP: Record<QueryRound, StepCode> = { first: "first_queries", second: "second_queries" };

const dayOf = (steps: readonly StepDate[], step: StepCode) => steps.find((s) => s.step === step) ?? null;

/**
 * The last day of a window for questions: its end, or its one day when the
 * scheme gave it no end (as admission_query_round reads it, migration
 * 20261008140000). Null when the scheme has no such window.
 */
export function queryWindowEnd(steps: readonly StepDate[], round: QueryRound): string | null {
  const w = dayOf(steps, QUERY_STEP[round]);
  return w ? (w.endsOn ?? w.startsOn) : null;
}

/**
 * The next list an entry Class has to put up, and its day: the first round
 * the scheme has a day for that is not yet published, as entry_list_next_round
 * decides (migration 20261008180000). Null once every one is published, or
 * after the closing day, when no list is built or published any more.
 */
export function nextList(
  steps: readonly StepDate[],
  published: readonly ListRound[],
  today: string,
): { round: ListRound; day: string } | null {
  const closing = dayOf(steps, "closing");
  if (closing && today > closing.startsOn) return null;
  for (const round of LIST_ROUNDS) {
    const day = dayOf(steps, LIST_STEP[round]);
    if (day && !published.includes(round)) return { round, day: day.startsOn };
  }
  return null;
}

const listName: Record<ListRound, string> = { first: "the first list", second: "the second list", later: "the later list" };

export const ADMISSIONS_ITEM_COPY = {
  applications: {
    what: "New applications",
    detail: (n: number) => `${n} waiting for a first look`,
    action: "Open applications",
  },
  questions: {
    what: "Questions from parents",
    detail: (n: number, round: QueryRound) => `${n === 1 ? "1 question" : `${n} questions`} to answer, asked after ${listName[round]}`,
    action: "Answer questions",
  },
  claims: {
    what: (klass: string) => `Checking claims: ${klass}`,
    detail: (n: number, round: ListRound) => `${n === 1 ? "1 claim" : `${n} claims`} to check before ${listName[round]}`,
    action: "Check claims",
  },
} as const;

/** The applications still to look at: how many, and the day in India the oldest came in. */
export type NewApplications = { count: number; oldestOn: string | null };

export function newApplicationsItem(slug: string, a: NewApplications): WaitingItem | null {
  if (a.count === 0 || !a.oldestOn) return null;
  return {
    key: "admissions:new-applications",
    what: ADMISSIONS_ITEM_COPY.applications.what,
    detail: ADMISSIONS_ITEM_COPY.applications.detail(a.count),
    dueOn: null,
    arrivedOn: a.oldestOn,
    arrived: a.count === 1 ? "Applied" : "The oldest came in",
    urgent: false,
    href: `/${slug}/admissions?status=submitted`,
    action: ADMISSIONS_ITEM_COPY.applications.action,
  };
}

/** One window's questions still to answer. */
export type OpenQuestions = {
  schemeId: string;
  round: QueryRound;
  count: number;
  /** The day in India the oldest was asked. */
  oldestOn: string;
  /** The window's last day (queryWindowEnd), or null when the scheme has lost it. */
  dueOn: string | null;
};

export function questionsItem(slug: string, q: OpenQuestions): WaitingItem | null {
  if (q.count === 0) return null;
  return {
    key: `admissions:questions:${q.schemeId}:${q.round}`,
    what: ADMISSIONS_ITEM_COPY.questions.what,
    detail: ADMISSIONS_ITEM_COPY.questions.detail(q.count, q.round),
    dueOn: q.dueOn,
    arrivedOn: q.oldestOn,
    // With no window to go by, a parent's question still counts from the day it was asked.
    arrived: q.dueOn ? null : q.count === 1 ? "Asked" : "The oldest came in",
    urgent: false,
    href: `/${slug}/admissions/entry-level/questions`,
    action: ADMISSIONS_ITEM_COPY.questions.action,
  };
}

/** An entry Class's claims still to check, and the list they hold up. */
export type ClaimsToCheck = {
  schemeId: string;
  sessionId: string;
  classLevelId: string;
  /** "Nursery". */
  className: string;
  count: number;
  list: { round: ListRound; day: string };
};

export function claimsItem(slug: string, c: ClaimsToCheck, today: string): WaitingItem | null {
  if (c.count === 0) return null;
  const q = new URLSearchParams({ session: c.sessionId, class: c.classLevelId, show: "to_check" });
  return {
    key: `admissions:claims:${c.schemeId}:${c.classLevelId}`,
    what: ADMISSIONS_ITEM_COPY.claims.what(c.className),
    detail: ADMISSIONS_ITEM_COPY.claims.detail(c.count, c.list.round),
    dueOn: c.list.day,
    arrivedOn: today,
    arrived: null,
    urgent: false,
    href: `/${slug}/admissions/entry-level/claims?${q}`,
    action: ADMISSIONS_ITEM_COPY.claims.action,
  };
}
