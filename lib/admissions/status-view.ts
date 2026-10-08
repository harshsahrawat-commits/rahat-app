/**
 * A family's own view of its application (docs/admissions.md, step 18): what
 * admission_status gives Rahat's server once the reference and the private
 * code match (migration 20261008140000), read as plain types, and the little
 * the page works out itself. The database decides what the family may see;
 * nothing here adds to it.
 */

import type { ListGroup, Round } from "./entry-lists";

export type ApplicationStatus = "submitted" | "under_review" | "waiting_list" | "offered" | "declined" | "withdrawn" | "accepted";

export type StatusClaim = {
  kind: string;
  status: "unchecked" | "accepted" | "refused";
  reason: string | null;
  points: number;
};

export type StatusQuestion = { asked_at: string; question: string; answered_at: string | null; answer: string | null };

export type StatusView = {
  school: { name: string; slug: string };
  settings: { key: string; value: unknown }[];
  today: string;
  application: {
    reference: string;
    first_name: string;
    last_name: string | null;
    class_name: string;
    session_name: string;
    status: ApplicationStatus;
    submitted_at: string;
    note: string | null;
  };
  /** For Nursery, KG and Class I under a published scheme; null otherwise. */
  entry: {
    group: ListGroup;
    criteria: string[];
    claims: StatusClaim[];
    steps: { step: string; starts_on: string; ends_on: string | null }[];
    /** The child's latest list that is up (the first, second or later one), once one is. */
    list: { round: Round; seat_group: ListGroup; outcome: "offered" | "waiting" | "draw"; place: number | null; points: number } | null;
    /** The offer on that list (steps 21a and 21b): its deadline and how it ended; null when not on a list. */
    offer: {
      round: Round;
      up: boolean;
      outcome: "offered" | "waiting" | "draw";
      place: number | null;
      seat_group: ListGroup;
      deadline: string | null;
      ended: "turned_down" | "lapsed" | "original_mismatch" | null;
      ended_at: string | null;
      claim_kind: string | null;
      open: boolean;
    } | null;
    /** The query window open today, if any. */
    query_round: "first" | "second" | null;
    questions: StatusQuestion[];
  } | null;
};

/** The points that stand today: accepted claims only. */
export const standingPoints = (claims: readonly StatusClaim[]) => claims.reduce((n, c) => n + (c.status === "accepted" ? c.points : 0), 0);

/** A step's day, or its window, from the scheme. */
export function stepOf(view: StatusView, step: string): { starts_on: string; ends_on: string | null } | null {
  return view.entry?.steps.find((s) => s.step === step) ?? null;
}

/** Whether the scheme has a list after this one (step 21b): the second after the first, the later one after either. */
export function laterList(view: StatusView, round: Round): boolean {
  const after = round === "first" ? ["second_list", "later_list"] : round === "second" ? ["later_list"] : [];
  return after.some((step) => stepOf(view, step) !== null);
}

/** The next window for questions still ahead (or open today), if the scheme set one. */
export function nextQueryWindow(view: StatusView): { starts_on: string; ends_on: string | null } | null {
  const ahead = ["first_queries", "second_queries"]
    .map((s) => stepOf(view, s))
    .filter((w): w is { starts_on: string; ends_on: string | null } => w !== null && (w.ends_on ?? w.starts_on) >= view.today)
    .sort((a, b) => a.starts_on.localeCompare(b.starts_on));
  return ahead[0] ?? null;
}

/** Questions still waiting for an answer: the page and the database allow three. */
export const waitingQuestions = (questions: readonly StatusQuestion[]) => questions.filter((q) => q.answered_at === null).length;

/** A moment's day in India, as "2026-10-08", for formatDate. */
export function istDayOf(iso: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(iso));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}
