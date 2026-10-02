import { formatDate } from "@/lib/dates";
import { PARENT_COPY } from "./copy";

/**
 * Everything the parent screens DECIDE, as plain functions.
 *
 * The components below this module render; they do not choose. That split is
 * not tidiness — it is the only way these rules are testable at all. This
 * repo's vitest has no JSX transform (Next's `jsx: "preserve"`, no react
 * plugin), so a component cannot be imported into a test, and a rule that lives
 * inside a component is a rule nothing checks.
 *
 * The rule that matters most is `pendingCard`. Read it before changing it.
 */

// ── What the endpoints return ────────────────────────────────────────────────
// Mirrors of the /api/parent/* response shapes. Deliberately hand-written
// rather than derived from the database types: these screens consume the HTTP
// contract, which is what Android will consume too, not the table.

export type PendingRow = {
  schoolId: string;
  schoolName: string;
  studentId: string;
  studentFullName: string;
  /** Null for a child between enrolments, who must still be confirmable. */
  classLabel: string | null;
};

export type ChildRow = {
  id: string;
  fullName: string;
  schoolId: string;
  schoolName: string | null;
  classLabel: string | null;
  identityConfirmed: boolean;
  identityConfirmedAt: string | null;
};

export type ChildRecord = {
  id: string;
  schoolId: string;
  fullName: string;
  dateOfBirth: string | null;
  fatherName: string | null;
  motherName: string | null;
  admissionNo: string | null;
  identityConfirmed: boolean;
  identityConfirmedAt: string | null;
};

/** A read that either arrived or said why it didn't, in the endpoint's words. */
export type Loaded<T> = { ok: true; value: T } | { ok: false; error: string };

/** Shown when a record has no value for a field. Never a blank. */
export const MISSING_VALUE = "Not recorded";

// ── Before the parent has said yes ───────────────────────────────────────────

/**
 * The three fields a pre-confirmation card may show. This type is a fence.
 */
export type PendingCard = {
  studentId: string;
  fullName: string;
  classLabel: string | null;
};

/**
 * Narrow one pending row to what a card renders — and to nothing else.
 *
 * THE DATE OF BIRTH NEVER APPEARS BEFORE CONFIRMATION (founder ruling,
 * 2026-08-05). It is identity-fraud sensitive and adds nothing to a parent
 * recognising their own child, and the person reading this screen may be a
 * stranger who received a misdirected invitation. Showing a name and a class to
 * that stranger is the accepted risk, ruled the same day; showing a birth date
 * is not.
 *
 * `/api/parent/pending` already holds it back, so this looks redundant today.
 * It is not: it is the second wall, and it is the one a screen-side change can
 * reach. Rebuilding the card from an explicit field list — rather than
 * spreading the row — means a widened payload arrives here and stops, instead
 * of quietly rendering. `parent-view.test.ts` feeds it a row carrying a birth
 * date and proves nothing comes out.
 */
export function pendingCard(row: PendingRow): PendingCard {
  return {
    studentId: row.studentId,
    fullName: row.studentFullName,
    classLabel: row.classLabel,
  };
}

export type PendingSchool = {
  schoolId: string;
  schoolName: string;
  children: PendingCard[];
};

/**
 * One school at a time. A "no" kills the whole invitation at a school, so the
 * school — not the child — is the unit the parent answers about, and a family
 * with children at two Rahat schools answers twice.
 *
 * Order is arrival order, which is the endpoint's order: stable, and nothing
 * here re-sorts a list the database already decided.
 */
export function groupPending(rows: PendingRow[]): PendingSchool[] {
  const groups = new Map<string, PendingSchool>();
  for (const row of rows) {
    const group = groups.get(row.schoolId) ?? {
      schoolId: row.schoolId,
      schoolName: row.schoolName,
      children: [],
    };
    group.children.push(pendingCard(row));
    groups.set(row.schoolId, group);
  }
  return [...groups.values()];
}

// ── After the parent has said yes ────────────────────────────────────────────

export type ChildGroup = {
  schoolId: string;
  /** Null when the display projection had no row. Rendered as no label at all,
   *  never as invented copy about a school nobody named. */
  schoolName: string | null;
  children: ChildRow[];
};

export function groupChildren(rows: ChildRow[]): ChildGroup[] {
  const groups = new Map<string, ChildGroup>();
  for (const row of rows) {
    const group = groups.get(row.schoolId) ?? {
      schoolId: row.schoolId,
      schoolName: row.schoolName,
      children: [],
    };
    group.children.push(row);
    groups.set(row.schoolId, group);
  }
  return [...groups.values()];
}

/**
 * The identity card's rows, in order.
 *
 * Everything the single-child endpoint returns is here, birth date included —
 * one parent's confirmation covers all of that child's personal details
 * (ruling, 2026-08-03). The name is the card's heading, so it is not a row.
 *
 * The school name comes from the LIST endpoint rather than this one: the
 * single-child response carries a school id and no name, and resolving an id to
 * a name is exactly the read a parent has no policy for. The switcher already
 * holds the name, so it is passed in.
 */
export function identityFields(
  child: ChildRecord,
  schoolName: string | null,
): Array<{ label: string; value: string }> {
  return [
    { label: "Date of birth", value: child.dateOfBirth ? formatDate(child.dateOfBirth) : MISSING_VALUE },
    { label: "Father's name", value: child.fatherName || MISSING_VALUE },
    { label: "Mother's name", value: child.motherName || MISSING_VALUE },
    { label: "Admission number", value: child.admissionNo || MISSING_VALUE },
    { label: "School", value: schoolName || MISSING_VALUE },
  ];
}

// ── The home state machine ───────────────────────────────────────────────────

export type HomeModel =
  | { kind: "failed"; message: string }
  | { kind: "confirm"; school: PendingSchool }
  | { kind: "children"; groups: ChildGroup[]; total: number }
  | { kind: "staff" }
  | { kind: "empty" };

/**
 * Which screen the parent gets, from the two list reads.
 *
 * The order is the ruling, not a preference:
 *
 *  1. A FAILED READ WINS. "Couldn't load" and "no children" are different
 *     sentences, and collapsing them tells a parent whose connection dropped
 *     that their child is not on the register.
 *  2. A PENDING CONFIRMATION COMES FIRST, and alone. Nothing about the family
 *     renders beside it — the parent has not yet said this family is theirs,
 *     and until they do the endpoints return nothing about it anyway.
 *  3. Then the children.
 *  4. Then, for a member of staff with no family here, their own home: the
 *     owner decided on 2 October 2026 that staff who are not parents are
 *     taken back to it (#202, gap 5). A member of staff who is also a parent
 *     gets their own children above, or the question in rule 2.
 *  5. Then the calm empty state.
 */
export function homeModel(
  pending: Loaded<PendingRow[]>,
  children: Loaded<ChildRow[]>,
  staff = false,
): HomeModel {
  if (!pending.ok) return { kind: "failed", message: pending.error };
  if (!children.ok) return { kind: "failed", message: children.error };

  const schools = groupPending(pending.value);
  if (schools.length > 0) return { kind: "confirm", school: schools[0]! };

  if (children.value.length > 0) {
    return {
      kind: "children",
      groups: groupChildren(children.value),
      total: children.value.length,
    };
  }

  if (staff) return { kind: "staff" };
  return { kind: "empty" };
}

// ── The gate in front of every family page ───────────────────────────────────

export type GateDecision =
  | { kind: "home" }
  | { kind: "staff" }
  | { kind: "failed"; message: string }
  | { kind: "family"; groups: ChildGroup[]; total: number };

/**
 * What a page UNDER the home (a child's page, and later notices) does with the
 * same two reads.
 *
 * It renders only for a family the parent has already said is theirs. Anything
 * else goes back to the home, which is the one place that knows what to do
 * about it: a pending confirmation must render ALONE (homeModel, rule 2), so a
 * link straight to a child's page must not become a way round the question; and
 * a sign-in with no children has nothing here to look at. A failed read stays
 * where it is and says so — sending a dropped connection to the home would only
 * fail there instead.
 */
export function gateDecision(model: HomeModel): GateDecision {
  if (model.kind === "failed") return { kind: "failed", message: model.message };
  if (model.kind === "staff") return { kind: "staff" };
  if (model.kind === "children") {
    return { kind: "family", groups: model.groups, total: model.total };
  }
  return { kind: "home" };
}

/** Where a child's page lives. Encoded for the same reason parent-api encodes. */
export function childPath(studentId: string): string {
  return `/parent/children/${encodeURIComponent(studentId)}`;
}

// ── The end of a denial ──────────────────────────────────────────────────────

/**
 * The screen a "no" ends on.
 *
 * Terminal by design: the parent has said this is not their family, so there
 * is nothing on this surface for them any more. The one
 * action signs them out — the session ends here rather than lingering on a
 * screen that will only ever be empty.
 *
 * The message is the deny endpoint's own and is passed through untouched.
 */
export function deniedScreen(message: string): {
  message: string;
  action: { label: string; kind: "sign-out" };
} {
  return { message, action: { label: PARENT_COPY.signOut, kind: "sign-out" } };
}
