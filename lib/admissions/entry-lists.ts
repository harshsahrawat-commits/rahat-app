/**
 * The entry-level lists, the pure part (docs/admissions.md, steps 16 and
 * 21b): the rounds a scheme has (the first list, then the second and a later
 * one on their days), an entry Class's seats as a list fills them, the order
 * a group's children are shown in, what each child's place on the list says,
 * which draws a list still needs, and the likely twins Rahat suggests for the
 * office to confirm.
 *
 * The database builds the lists and has the last word (entry_list_compute and
 * build_entry_list, migrations 20261007120000 and 20261008180000). The owner
 * decided (7 October 2026): a list is published only once every draw it needs
 * is held; every tie whose order matters goes to the draw; twins go together,
 * one seat over when they take the last one. And (8 October 2026): only the
 * dated lists, and nobody offered a seat loses it, so a later list fills only
 * the seats that children did not keep.
 */

import { lotterySeats, openSeats, type ClassSeats, type Fill } from "./entry-scheme-rules";

export type ListGroup = "general" | "sibling" | "alumni" | "staff_child";
export type Outcome = "offered" | "waiting" | "draw";

export const LIST_GROUPS: readonly ListGroup[] = ["sibling", "alumni", "staff_child", "general"];

/** Which list: the first, the second, or the later one, each on its own day in the scheme. */
export type Round = "first" | "second" | "later";
export const ROUNDS: readonly Round[] = ["first", "second", "later"];
/** The scheme's step that gives each round its day. */
export const ROUND_STEP: Record<Round, "first_list" | "second_list" | "later_list"> = {
  first: "first_list",
  second: "second_list",
  later: "later_list",
};

/** The rounds a scheme has a day for, in order, each with its day. */
export function roundsOf(steps: readonly { step: string; startsOn: string }[]): { round: Round; on: string }[] {
  return ROUNDS.flatMap((round) => {
    const on = steps.find((s) => s.step === ROUND_STEP[round])?.startsOn;
    return on ? [{ round, on }] : [];
  });
}

/** The list to build next: the first round with a day that is not published yet; none once all are (entry_list_next_round). */
export function nextRound(rounds: readonly Round[], published: ReadonlySet<Round>): Round | null {
  return rounds.find((r) => !published.has(r)) ?? null;
}

/** A claim as the list was built: its criterion, its decision and the points it added. */
export type ClaimPoints = { kind: string; status: string; points: number };

/** A child on a list, as the page reads it. */
export type ListEntry = {
  applicationId: string;
  childName: string;
  reference: string;
  seatGroup: ListGroup;
  appliedGroup: ListGroup;
  points: number;
  breakdown: ClaimPoints[];
  twinSet: string | null;
  outcome: Outcome;
  place: number | null;
  /** On a published list (step 21a): admitted, or how the offer ended. */
  after?: "admitted" | "turned_down" | "lapsed" | "original_mismatch" | null;
};

/** One group of seats in a Class, as a list fills it. */
export type GroupSeats = {
  kind: ListGroup;
  fill: Fill;
  /** The seats the scheme keeps for it (for the general seats: what the groups leave of the open seats). */
  declared: number;
  /** The seats the list fills: for the general seats, with what other groups left empty; less the seats children hold. */
  seats: number;
  /** On a later list: the seats children admitted from, or still holding an offer on, an earlier list keep. */
  held: number;
  /** For the general seats: the seats other groups passed to it. */
  passed: number;
  children: number;
};

export type SeatPlan = {
  declared: number;
  /** The quarter that goes to the Directorate's own lottery. */
  directorate: number;
  open: number;
  /** Kept for the management quota, which no list fills. */
  management: number;
  /** The set-aside groups, then the general seats. */
  groups: GroupSeats[];
};

/**
 * A Class's seats as the list fills them, from the scheme, how many children
 * each group holds on the list, and, for a later list, the seats children
 * already keep in each group (admitted, or holding an offer). A group's seats
 * nobody keeps or waits for pass to the general seats.
 */
export function seatPlan(
  klass: Pick<ClassSeats, "seats" | "generalFill" | "groups">,
  children: (g: ListGroup) => number,
  held: (g: ListGroup) => number = () => 0,
): SeatPlan {
  const directorate = lotterySeats(klass.seats);
  const open = openSeats(klass.seats);
  const management = klass.groups.filter((g) => g.kind === "management").reduce((n, g) => n + g.seats, 0);
  const setAside = klass.groups
    .filter((g): g is typeof g & { kind: ListGroup; fill: Fill } => g.kind !== "management")
    .map((g) => ({ kind: g.kind, fill: g.fill, declared: g.seats, held: held(g.kind), seats: Math.max(g.seats - held(g.kind), 0), passed: 0, children: children(g.kind) }));
  const keptByGroups = klass.groups.reduce((n, g) => n + g.seats, 0);
  const passed = setAside.reduce((n, g) => n + Math.max(g.declared - g.held - g.children, 0), 0);
  const generalDeclared = Math.max(open - keptByGroups, 0);
  const generalHeld = held("general");
  return {
    declared: klass.seats,
    directorate,
    open,
    management,
    groups: [
      ...setAside,
      {
        kind: "general",
        fill: klass.generalFill,
        declared: generalDeclared,
        held: generalHeld,
        seats: Math.max(generalDeclared + passed - generalHeld, 0),
        passed,
        children: children("general"),
      },
    ],
  };
}

/** The child, or the set of twins they belong to: what a list places together. */
export const unitOf = (e: Pick<ListEntry, "applicationId" | "twinSet">) => e.twinSet ?? e.applicationId;

/**
 * A group's children in the order the page shows them: the offered by their
 * order; then the children a draw decides seats among; then the waiting list
 * by place, a tie on the waiting list at its first place; each by name within.
 */
export function orderEntries(entries: readonly ListEntry[]): ListEntry[] {
  const rank = (e: ListEntry) => (e.outcome === "offered" ? 0 : e.outcome === "draw" && e.place === null ? 1 : 2);
  return [...entries].sort(
    (a, b) => rank(a) - rank(b) || (a.place ?? 0) - (b.place ?? 0) || b.points - a.points || a.childName.localeCompare(b.childName, "en-IN"),
  );
}

/** What a child's line says about their place, before the words are chosen. */
export type Standing =
  | { kind: "offered"; place: number }
  | { kind: "waiting"; place: number }
  /** A lottery for the group's seats: the draw decides who is offered, and the waiting list's order. */
  | { kind: "lottery"; seats: number }
  /** A tie across the last seats: the draw decides which of the tied children take them. */
  | { kind: "tie_for_seats"; points: number; seats: number }
  /** A tie on the waiting list: the draw orders the tied children over these places. */
  | { kind: "tie_waiting"; points: number; from: number; to: number };

/** Each child's standing in their group, with the seats a tie or a lottery shares out. */
export function standingOf(entry: ListEntry, group: Pick<GroupSeats, "fill" | "seats">, inGroup: readonly ListEntry[]): Standing {
  if (entry.outcome === "offered") return { kind: "offered", place: entry.place ?? 0 };
  if (entry.outcome === "waiting") return { kind: "waiting", place: entry.place ?? 0 };
  if (group.fill === "lottery") return { kind: "lottery", seats: group.seats };
  if (entry.place === null) {
    const offered = inGroup.filter((e) => e.outcome === "offered").length;
    return { kind: "tie_for_seats", points: tiedPoints(entry, inGroup), seats: Math.max(group.seats - offered, 0) };
  }
  const units = new Set(inGroup.filter((e) => e.outcome === "draw" && e.place === entry.place).map(unitOf)).size;
  return { kind: "tie_waiting", points: tiedPoints(entry, inGroup), from: entry.place, to: entry.place + units - 1 };
}

/** The points a tie is at: the unit's, which for twins is the higher twin's. */
function tiedPoints(entry: ListEntry, inGroup: readonly ListEntry[]): number {
  const unit = unitOf(entry);
  return Math.max(...inGroup.filter((e) => unitOf(e) === unit).map((e) => e.points));
}

/** The draws a Class's list still needs, as the page counts them: one per lottery or tie, with its children. */
export function drawsNeeded(entries: readonly ListEntry[]): { draws: number; children: number } {
  const blocks = new Set(entries.filter((e) => e.outcome === "draw").map((e) => `${e.seatGroup}:${e.place ?? "seats"}`));
  return { draws: blocks.size, children: entries.filter((e) => e.outcome === "draw").length };
}

/** The other children of a child's set of twins, by name. */
export function twinsOf(entry: ListEntry, all: readonly ListEntry[]): string[] {
  if (!entry.twinSet) return [];
  return all.filter((e) => e.twinSet === entry.twinSet && e.applicationId !== entry.applicationId).map((e) => e.childName);
}

// ─── likely twins ───────────────────────────────────────────────────────────

/** An entry-level application, as the twins suggestion reads it. */
export type TwinCandidate = {
  id: string;
  firstName: string;
  childName: string;
  dateOfBirth: string;
  group: string;
  /** The parents' mobiles and emails (emails in lower case). */
  contacts: string[];
  twinSet: string | null;
};

/**
 * Applications that look like twins (or triplets), for the office to confirm:
 * the same date of birth and group applied in, different first names, and a
 * parent's mobile or email in common, linking the set together. Two to four
 * at a time; applications already confirmed as twins are left out. The
 * database checks the same before confirming (confirm_entry_twins).
 */
export function likelyTwins(apps: readonly TwinCandidate[]): TwinCandidate[][] {
  const free = apps.filter((a) => a.twinSet === null);
  const byKey = new Map<string, TwinCandidate[]>();
  for (const a of free) {
    const key = `${a.dateOfBirth}|${a.group}`;
    byKey.set(key, [...(byKey.get(key) ?? []), a]);
  }
  const sets: TwinCandidate[][] = [];
  for (const same of byKey.values()) {
    if (same.length < 2) continue;
    // Join applications that share a contact, directly or through another.
    const parent = same.map((_, i) => i);
    const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i]!)));
    for (let i = 0; i < same.length; i++) {
      for (let j = i + 1; j < same.length; j++) {
        if (same[i]!.contacts.some((c) => same[j]!.contacts.includes(c))) parent[root(i)] = root(j);
      }
    }
    const groups = new Map<number, TwinCandidate[]>();
    same.forEach((a, i) => groups.set(root(i), [...(groups.get(root(i)) ?? []), a]));
    for (const set of groups.values()) {
      const names = new Set(set.map((a) => a.firstName.trim().toLowerCase()));
      if (set.length >= 2 && set.length <= 4 && names.size === set.length) {
        sets.push([...set].sort((a, b) => a.childName.localeCompare(b.childName, "en-IN")));
      }
    }
  }
  return sets.sort((a, b) => a[0]!.childName.localeCompare(b[0]!.childName, "en-IN"));
}
