import { formatDate, istToday } from "@/lib/dates";
import { closedByRefusal, consentToAsk, type Consent, type ConsentChild, type ConsentGroup, type ConsentLanguage } from "@/lib/parent/consent";
import { FAMILY_MESSAGES_PATH } from "@/lib/requests/family-messages";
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
  /** The last day the office recorded for the child (YYYY-MM-DD); null while he has not left. */
  lastDay: string | null;
  /** The last day his family reads his pages: the school's days after his last day, 90 unless it chose another number (the leaving plan, Part 8; #1187). */
  readsUntil: string | null;
  /** Still at the school today: up to and including his last day. The Rahat bar follows it. */
  atSchool: boolean;
  /** The child's school keeps fees in Rahat (fees_on()), so Fees shows in the side menu (docs/fees.md, part 6). */
  fees?: boolean;
};

export type ChildRecord = {
  id: string;
  schoolId: string;
  fullName: string;
  dateOfBirth: string | null;
  fatherName: string | null;
  motherName: string | null;
  admissionNo: string | null;
  /** The APAAR ID and PEN the office typed (the families-own-details plan, P6): the family reads them and cannot change them. */
  apaarId: string | null;
  pen: string | null;
  identityConfirmed: boolean;
  identityConfirmedAt: string | null;
};

/**
 * A read that either arrived or said why it didn't, in the endpoint's words.
 * `notYours` marks the endpoint's 404: the address is not on the family's list
 * (another family's notice or child, an id that never existed, or their own
 * child once archived), which is not a failure (#419). So its heading says
 * only that, true in every one of those cases. `moved` marks a refusal because
 * what the page showed has changed since, so the page reads it again.
 */
export type Loaded<T> = { ok: true; value: T } | { ok: false; error: string; notYours?: true; moved?: true };

/** The heading over a page that did not open: "Not on your list" when the endpoint answered 404, "Couldn't load" when the read failed. */
export function failedHeading(read: { ok: false; error: string; notYours?: true }): string {
  return read.notYours ? PARENT_COPY.failed.notYours : PARENT_COPY.failed.heading;
}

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

// ── The home state machine ───────────────────────────────────────────────────

export type HomeModel =
  | { kind: "failed"; message: string }
  | { kind: "confirm"; school: PendingSchool }
  | { kind: "consent"; group: ConsentGroup; languages: ConsentLanguage[] }
  | { kind: "children"; groups: ChildGroup[]; total: number; closed: ClosedChildren | null }
  | { kind: "staff" }
  | { kind: "empty" };

/** The children whose family pages a "Don't agree" closed, with the page's words about it. */
export type ClosedChildren = { children: ConsentChild[]; languages: ConsentLanguage[] };

/**
 * Which screen the parent gets, from the three reads.
 *
 * The order is the ruling, not a preference:
 *
 *  1. A FAILED READ WINS. "Couldn't load" and "no children" are different
 *     sentences, and collapsing them tells a parent whose connection dropped
 *     that their child is not on the register.
 *  2. A PENDING CONFIRMATION COMES FIRST, and alone. Nothing about the family
 *     renders beside it — the parent has not yet said this family is theirs,
 *     and until they do the endpoints return nothing about it anyway.
 *  3. Then the page that asks whether the school may keep the child's record in
 *     Rahat, alone too, until it is answered (the owner, 22 December 2026,
 *     option A; docs/parents-consent.md). It comes after the confirmation,
 *     because only a parent answers it.
 *  4. Then the children, with those a "Don't agree" closed named beside them,
 *     so the way to change the answer is always on this screen.
 *  5. Then, for a member of staff with no family here, their own home: the
 *     owner decided on 2 October 2026 that staff who are not parents are
 *     taken back to it (#202, gap 5). A member of staff who is also a parent
 *     gets their own children above, or the question in rule 2.
 *  6. Then the calm empty state.
 */
export function homeModel(
  pending: Loaded<PendingRow[]>,
  children: Loaded<ChildRow[]>,
  consent: Loaded<Consent>,
  staff = false,
): HomeModel {
  if (!pending.ok) return { kind: "failed", message: pending.error };
  if (!children.ok) return { kind: "failed", message: children.error };
  // Never read as "nothing to answer": the parent would be let past the question.
  if (!consent.ok) return { kind: "failed", message: consent.error };

  const schools = groupPending(pending.value);
  if (schools.length > 0) return { kind: "confirm", school: schools[0]! };

  const asked = consentToAsk(consent.value);
  if (asked) return { kind: "consent", group: asked, languages: consent.value.languages };

  const closed = closedByRefusal(consent.value, children.value.map((c) => c.id));
  if (children.value.length > 0 || closed.length > 0) {
    return {
      kind: "children",
      groups: groupChildren(children.value),
      total: children.value.length,
      closed: closed.length > 0 ? { children: closed, languages: consent.value.languages } : null,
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
 * same three reads.
 *
 * It renders only for a family the parent has already said is theirs, once the
 * consent page is answered. Anything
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
  // With every child closed by a "Don't agree" there is no family page to show: the home says so.
  if (model.kind === "children" && model.total > 0) {
    return { kind: "family", groups: model.groups, total: model.total };
  }
  return { kind: "home" };
}

/** Where a child's page lives. Encoded for the same reason parent-api encodes. */
export function childPath(studentId: string): string {
  return `/parent/children/${encodeURIComponent(studentId)}`;
}

// ── The side menu ────────────────────────────────────────────────────────────

/** The places in the parent's side menu a page can belong to. */
export type ParentPlace =
  | { kind: "home" }
  | { kind: "child"; id: string }
  | { kind: "notices" }
  | { kind: "messages" }
  | { kind: "guide" }
  | { kind: "calendar" }
  | { kind: "memory" }
  | { kind: "chats" }
  | { kind: "feedback" }
  | { kind: "fees" }
  | { kind: "me" };

/**
 * Which place in the side menu (ParentSideMenu.tsx) the page at this address
 * belongs to, so the menu can raise it as the current page. A child's page,
 * and the one where his clubs are chosen, belong to that child, by the id in
 * the address; a notice's page belongs to Notices, and a conversation and New
 * message to Messages. A page that belongs to no place raises none.
 */
export function parentPlace(pathname: string): ParentPlace | null {
  const path = pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  if (path === "/parent") return { kind: "home" };
  if (path === GUIDE_PATH) return { kind: "guide" };
  if (path === CALENDAR_PATH) return { kind: "calendar" };
  if (path === NOTICES_PATH || path.startsWith(`${NOTICES_PATH}/`)) return { kind: "notices" };
  if (path === MESSAGES_PATH || path.startsWith(`${MESSAGES_PATH}/`)) return { kind: "messages" };
  if (path === MEMORY_PATH) return { kind: "memory" };
  if (path === CHATS_PATH) return { kind: "chats" };
  if (path === FEEDBACK_PATH) return { kind: "feedback" };
  if (path === FEES_PATH) return { kind: "fees" };
  if (path === "/parent/me") return { kind: "me" };
  const child = /^\/parent\/children\/([^/]+)(?:\/clubs)?$/.exec(path);
  if (child) {
    try {
      return { kind: "child", id: decodeURIComponent(child[1]!) };
    } catch {
      return null;
    }
  }
  return null;
}

/** The children in the side menu: grouped by school, in the order the family list shows them. */
export function menuChildren(rows: ChildRow[]): ChildRow[] {
  return groupChildren(rows).flatMap((group) => group.children);
}

/**
 * The school a parent's question to Rahat is asked at (app/parent/ParentAskRahat.tsx):
 * the school of the child whose page is open, else the first child's in the
 * family list's order; null with no child.
 */
export function schoolForBar(children: ChildRow[], pathname: string): string | null {
  // Rahat answers a family at a school only while a child of theirs is still
  // there (memory_side_open): from the day after the last day of a child who
  // has left, the bar is off unless a brother or sister is still at that school.
  const atSchool = menuChildren(children).filter((c) => c.atSchool);
  const place = parentPlace(pathname);
  const open = place?.kind === "child" ? children.find((c) => c.id === place.id) : undefined;
  const there = open && atSchool.some((c) => c.schoolId === open.schoolId) ? open.schoolId : null;
  return there ?? atSchool[0]?.schoolId ?? null;
}

/**
 * Whether the family has Rahat at all (the bar, their chats, their diary, and
 * feedback to the Rahat team): a child of theirs still at a school. A family
 * whose only children have left reads their pages for the school's days (90 by default) without it
 * (docs/leaving-plan.md, Part 8).
 */
export function rahatOn(children: ChildRow[]): boolean {
  return children.some((c) => c.atSchool);
}

/**
 * What a child's page says once he has left the school, or null while he is
 * there: his last day and the last day his family reads these pages, as
 * parent_children_display() gives them (docs/leaving-plan.md, Part 8).
 */
export function leftSchool(child: ChildRow | undefined): { lastDay: string; readsUntil: string } | null {
  if (!child || child.atSchool || !child.lastDay || !child.readsUntil) return null;
  return { lastDay: formatDate(child.lastDay), readsUntil: formatDate(child.readsUntil) };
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

// ── The school's welcome guide (docs/admissions.md, step 11) ────────────────

/** One page of a book list, as /api/parent/guide gives it: a ten-minute link, or null when it couldn't be made. */
export type GuidePageLink = { n: number; type: string; url: string | null };

export type GuideChild = {
  id: string;
  fullName: string;
  /** The child's Section, as the child's page shows it; null until placed. */
  classLabel: string | null;
  /** The Class the book list is for; null when the school hasn't said. */
  className: string | null;
  /** Named only once the child is in a Section that has one (the owner's default, 6 October 2026). */
  classTeacher: string | null;
  bookList: { uploadedAt: string | null; pages: GuidePageLink[] } | null;
};

export type GuideText = { timings: string; firstDay: string; uniform: string; contacts: string; updatedAt: string };

export type GuideSchool = {
  schoolId: string;
  schoolName: string;
  /** Null until the school's admin first saves its guide. */
  guide: GuideText | null;
  children: GuideChild[];
};

/** The parts the school has written, in the order the admin writes them; an empty part is left out. */
export function guideParts(guide: GuideText | null): Array<{ label: string; text: string }> {
  if (!guide) return [];
  const labels = PARENT_COPY.guide.parts;
  return [
    { label: labels.timings, text: guide.timings },
    { label: labels.firstDay, text: guide.firstDay },
    { label: labels.uniform, text: guide.uniform },
    { label: labels.contacts, text: guide.contacts },
  ]
    .map((part) => ({ ...part, text: part.text.trim() }))
    .filter((part) => part.text.length > 0);
}

/**
 * Whether the guide opens by itself after the parent has just said yes to
 * these children (the owner's decision, 6 October 2026: it opens by itself
 * once, for the parent of a newly admitted child, and every parent can open
 * it from their menu). The yes happens once per child, so this is the "once".
 *
 * Only when there is something to read for one of those children: their
 * school has written a part, or their Class has a book list. A guide with
 * nothing in it would be a page that exists only to be tapped past, so the
 * parent goes on to their child as before. A failed read never stands
 * between a parent and their child either.
 */
export function opensAfterConfirming(guide: Loaded<GuideSchool[]>, justConfirmed: readonly string[]): boolean {
  if (!guide.ok || justConfirmed.length === 0) return false;
  return guide.value.some(
    (school) =>
      school.children.some((child) => justConfirmed.includes(child.id)) &&
      (guideParts(school.guide).length > 0 ||
        school.children.some((child) => justConfirmed.includes(child.id) && child.bookList !== null)),
  );
}

/** "6 Oct 2026", the day in India a book list was uploaded. */
export function uploadedOn(timestamp: string | null): string | null {
  if (!timestamp) return null;
  const when = new Date(timestamp);
  if (Number.isNaN(when.getTime())) return null;
  const d = istToday(when);
  return formatDate(`${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`);
}

/** The consent page again, to change the answer for one child (docs/parents-consent.md). */
export const CONSENT_PATH = "/parent/consent";
export function consentPath(studentId: string): string {
  return `${CONSENT_PATH}?child=${encodeURIComponent(studentId)}`;
}

/** Where the guide lives: one page for the whole family, a school at a time. */
export const GUIDE_PATH = "/parent/guide";

/** The family's School calendar (the school calendar flow, step 5). */
export const CALENDAR_PATH = "/parent/calendar";
/** The Calendar page's School calendar tab: the whole year of the children's Classes. */
export const SCHOOL_CALENDAR_PATH = "/parent/calendar?tab=school";

/** The family's notices from the last year (#448). */
export const NOTICES_PATH = "/parent/notices";

/** Messages, the family's conversations with the school (requests, capability 3, R5). */
export const MESSAGES_PATH = FAMILY_MESSAGES_PATH;

/** My memory, the parent's own notes (the memory plan, pull request 5). */
export const MEMORY_PATH = "/parent/memory";

/** Your chats, the parent's chats with Rahat (the Rahat bar, pull request 7). */
export const CHATS_PATH = "/parent/chats";

/** Feedback and ideas, what the parent tells the Rahat team (docs/adapting-plan.md, section 5.8, F1). */
export const FEEDBACK_PATH = "/parent/feedback";

/** The family's Fees: each child's fees and Pay (docs/fees.md, part 6). */
export const FEES_PATH = "/parent/fees";
