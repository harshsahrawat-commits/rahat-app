/**
 * The public lists (docs/admissions.md, steps 17 and 21b): what
 * entry_public_lists gives Rahat's server for a school's public page, read as
 * plain types, and the little the page works out itself: a list as the
 * entries the Lists page already orders and places
 * (lib/admissions/entry-lists.ts), and finding a child by name or reference.
 * The database decides what is up on which day (migrations 20261008120000
 * and 20261008180000); nothing here releases more.
 */

import type { ClaimPoints, ListEntry, ListGroup, Outcome, Round } from "./entry-lists";

export type PublicStage = "none" | "applicants" | "points" | "list";

export type PublicPoints = { kind: string; points: number; checking?: boolean };

/** A child as the public page shows them; points and the list's place only once those are up. */
export type PublicChild = {
  reference: string;
  first_name: string;
  last_name: string | null;
  applied_group: ListGroup;
  seat_group?: ListGroup;
  points?: number;
  breakdown?: PublicPoints[];
  twin_set?: string | null;
  outcome?: Outcome;
  place?: number | null;
};

export type PublicClass = {
  id: string;
  name: string;
  seats: number;
  general_fill: "points" | "lottery";
  groups: { kind: ListGroup | "management"; seats: number; fill: "points" | "lottery" | "discretion" }[];
  stage: PublicStage;
  /** The first list's day has come but the office has not published it yet. */
  list_due: boolean;
  published_at: string | null;
  children: PublicChild[];
  /** The second and later lists that are up, in order (step 21b): the children still waiting when each was built. */
  later: { round: Exclude<Round, "first">; on: string; published_at: string; children: PublicChild[] }[];
};

export type PublicDraw = {
  class: string;
  seat_group: ListGroup;
  kind: "lottery" | "tie";
  points: number | null;
  held_at: string;
  place: string;
  /** With paper slips, or on screen (step 20). */
  method?: "physical" | "on_screen";
};

/** A draw held on screen, each result newest first with its number and order, for anyone to repeat (step 20). */
export type PublicHeldDraw = {
  class: string;
  seat_group: ListGroup;
  kind: "lottery" | "tie";
  points: number | null;
  results: {
    held_at: string;
    seed: string;
    /** Why it was drawn again; null for the first. */
    reason: string | null;
    order: { position: number; children: { reference: string; first_name: string; last_name: string | null }[] }[];
  }[];
};

export type PublicScheme = {
  session: string;
  forms_close: string | null;
  applicants_on: string | null;
  points_on: string | null;
  first_list_on: string | null;
  second_list_on: string | null;
  later_list_on: string | null;
  queries_from: string | null;
  queries_until: string | null;
  closing: string;
  criteria: string[];
  classes: PublicClass[];
  draws: PublicDraw[];
  held?: PublicHeldDraw[];
};

export type PublicLists = {
  school: { name: string; slug: string };
  settings: { key: string; value: unknown }[];
  /** Today in India, as the database counts the days. */
  today: string;
  schemes: PublicScheme[];
};

export const childName = (c: Pick<PublicChild, "first_name" | "last_name">) => [c.first_name, c.last_name].filter(Boolean).join(" ");

/** A list's children as the entries the Lists page orders and places; the reference stands in for the application. */
export function listEntries(children: readonly PublicChild[]): ListEntry[] {
  return children.map((c) => ({
    applicationId: c.reference,
    childName: childName(c),
    reference: c.reference,
    seatGroup: c.seat_group ?? "general",
    appliedGroup: c.applied_group,
    points: c.points ?? 0,
    breakdown: (c.breakdown ?? []).map((b): ClaimPoints => ({ kind: b.kind, status: "accepted", points: b.points })),
    twinSet: c.twin_set ?? null,
    outcome: c.outcome ?? "waiting",
    place: c.place ?? null,
  }));
}

/** Letters and digits only, in lower case: "ADM-7F3A 91c2" finds ADM-7F3A-91C2. */
const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/** Whether a child is the one asked for: every word of the search in the name, or the reference. */
export function matchesSearch(c: Pick<PublicChild, "first_name" | "last_name" | "reference">, search: string): boolean {
  const asked = search.trim();
  if (!asked) return true;
  if (plain(c.reference).includes(plain(asked)) && plain(asked).length >= 3) return true;
  const name = childName(c).toLowerCase();
  return asked
    .toLowerCase()
    .split(/\s+/)
    .every((word) => name.includes(word));
}

/** The points of each criterion the scheme has, in its order: 0 when the child made no such claim. */
export function pointsByCriterion(criteria: readonly string[], breakdown: readonly PublicPoints[] | undefined): { kind: string; points: number | null; checking: boolean }[] {
  return criteria.map((kind) => {
    const claim = (breakdown ?? []).find((b) => b.kind === kind);
    return { kind, points: claim ? claim.points : null, checking: claim?.checking ?? false };
  });
}
