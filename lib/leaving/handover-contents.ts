/**
 * What each part of a leaver's handover package holds (L16c of
 * docs/leaving-plan.md, Part 10; checks 2, 5 and 7 of the plan Harsh approved
 * on 3 December 2026). Mrs Gupta's last day is Thursday 31 December 2026.
 * When Mr Verma opens the part for Hindi in 6-A on Friday 1 January he finds,
 * besides her note: the class's periods, this session's tests with how far
 * their marks have got, the tests still to come, the remarks still to write
 * for the next parents' meeting, Class 6's book list, and the notices and
 * messages about 6-A still open.
 *
 * Every row here was read as the person looking (./contents-read.ts in the
 * package page), so the database's own rules decided what they may see: Mr
 * Verma sees 6-A's tests because he teaches 6-A now, not because of the
 * package. This file only puts those rows into words, with one rule of its
 * own: the admin sees a test's marks only once it is published, and a test
 * not yet published is named by its class only, as the office sees it (audit
 * phase 4, F1, the coordinator on 8 December 2026).
 *
 * Pure: no Supabase, no React. The page and the PDF both show these items.
 */

import { dayWithWeekday } from "@/lib/school/dates";
import { todayInIndia } from "@/lib/attendance/register";
import type { SheetCounts } from "@/lib/marks/sheet";

/** One line of an item, with where it opens, if anywhere the person can go. */
export type HoldLine = { text: string; href?: string };

/** One thing a part holds: its heading, its lines, and what it says when it has none. */
export type HoldItem = { key: string; heading: string; lines: HoldLine[]; empty: string };

/** The day in India a saved time falls on: a warning sent at 00:30 IST on 4 December is dated the 4th, not the 3rd. */
function dayOf(ts: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(ts) ? ts : todayInIndia(new Date(ts));
}

export const CONTENTS_WORDS = {
  periods: {
    heading: "Periods",
    line: (day: string, period: string, from: string, to: string) => `${day}, ${period} (${from} to ${to})`,
    empty: "No periods on the timetable.",
  },
  tests: {
    heading: "Tests this session",
    line: (name: string, held: string, state: string) => `${name}, held ${held}: ${state}`,
    state: {
      working: (c: SheetCounts) => `marks entered for ${c.marked + c.absent} of ${c.total}`,
      published: "published",
      shared: "published and shared with families",
    },
    unseen: "Tests not yet published are seen only by the teacher who keeps the marks.",
    empty: "No tests held yet this session.",
  },
  coming: {
    heading: "Tests to come",
    line: (name: string, on: string | null) => (on ? `${name} on ${on}` : `${name}, day not set yet`),
    unseen: "Planned tests are seen only by the teacher who keeps the marks.",
    empty: "No tests planned yet.",
  },
  remarks: {
    heading: "Remarks to write",
    line: (missing: number, total: number) =>
      missing === 0
        ? `Every child has a remark from you for the next parents' meeting.`
        : `${missing} of ${total} children have no remark from you yet for the next parents' meeting.`,
    unseen: "Remarks not yet shared are seen only by the teacher who writes them.",
    empty: "No children in this class today.",
  },
  books: {
    heading: "Book list",
    line: (className: string, pages: number, day: string) => `${className}'s book list, ${pages} ${pages === 1 ? "page" : "pages"}, from ${day}`,
    page: (n: number) => `Page ${n}`,
    empty: "No book list uploaded for this Class.",
  },
  open: {
    heading: "Open notices and messages",
    notice: (title: string, due: string) => `Notice: ${title}, replies due ${due}`,
    message: (title: string, from: string) => `Message: ${title}, from ${from}`,
    empty: "Nothing open.",
  },
} as const;

const W = CONTENTS_WORDS;

/** "Friday, 15 January 2027", or the stored day if it is not a real one. */
function day(iso: string): string {
  return dayWithWeekday(iso) ?? iso;
}

/** "09:40" from the database's "09:40:00". */
function clock(t: string): string {
  return t.slice(0, 5);
}

const DAYS = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

// ─── periods ────────────────────────────────────────────────────────────────

export type LessonRow = { weekday: number; periodName: string; startsAt: string; endsAt: string };

/** The class's periods in a week, Monday first, each period once, in the day's order. */
export function periodsItem(lessons: readonly LessonRow[]): HoldItem {
  const seen = new Set<string>();
  const lines = [...lessons]
    .sort((a, b) => a.weekday - b.weekday || a.startsAt.localeCompare(b.startsAt))
    .filter((l) => {
      const k = `${l.weekday}:${l.periodName}:${l.startsAt}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .map((l) => ({ text: W.periods.line(DAYS[l.weekday] ?? "", l.periodName, clock(l.startsAt), clock(l.endsAt)) }));
  return { key: "periods", heading: W.periods.heading, lines, empty: W.periods.empty };
}

// ─── tests ──────────────────────────────────────────────────────────────────

export type HeldTest = {
  id: string;
  name: string;
  conductedOn: string | null;
  publishedAt: string | null;
  sharedAt: string | null;
  counts: SheetCounts;
};

/**
 * Whether the person sees only published tests by name: the admin, unless they keep this class's
 * marks themselves (F1). Everyone else sees exactly the tests the database hands them.
 */
export function publishedOnly(isAdmin: boolean, keepsMarks: boolean): boolean {
  return isAdmin && !keepsMarks;
}

/**
 * This session's tests, split into those held (on or before today) and those still to come (later, or with no day
 * yet). Held tests are newest first, each with how far its marks have got; tests to come soonest first. The admin who
 * does not keep the class's marks is handed only published tests by the database (policy assessments_read), so they
 * cannot be counted: the admin is told instead who sees the others, as for remarks not yet shared, and never "No
 * tests planned yet". Any unpublished test that still reaches them is left out, never named (F1).
 */
export function testItems(slug: string, tests: readonly HeldTest[], today: string, onlyPublished: boolean): HoldItem[] {
  const held = tests.filter((t) => t.conductedOn !== null && t.conductedOn <= today);
  const coming = tests.filter((t) => t.conductedOn === null || t.conductedOn > today);
  const shown = (t: HeldTest) => !onlyPublished || t.publishedAt !== null;

  const heldLines: HoldLine[] = held
    .filter(shown)
    .sort((a, b) => (b.conductedOn ?? "").localeCompare(a.conductedOn ?? ""))
    .map((t) => ({
      text: W.tests.line(t.name, day(t.conductedOn ?? ""), t.sharedAt ? W.tests.state.shared : t.publishedAt ? W.tests.state.published : W.tests.state.working(t.counts)),
      href: `/${slug}/marks/tests/${t.id}`,
    }));
  if (onlyPublished) heldLines.push({ text: W.tests.unseen });

  const comingLines: HoldLine[] = coming
    .filter(shown)
    .sort((a, b) => (a.conductedOn ?? "9999").localeCompare(b.conductedOn ?? "9999"))
    .map((t) => ({ text: W.coming.line(t.name, t.conductedOn ? day(t.conductedOn) : null), href: `/${slug}/marks/tests/${t.id}` }));
  if (onlyPublished) comingLines.push({ text: W.coming.unseen });

  return [
    { key: "tests", heading: W.tests.heading, lines: heldLines, empty: W.tests.empty },
    { key: "coming", heading: W.coming.heading, lines: comingLines, empty: W.coming.empty },
  ];
}

// ─── remarks ────────────────────────────────────────────────────────────────

/**
 * Remarks still to write for the next parents' meeting: the class's children today, and how many of them have no
 * remark yet from the person looking in the class's subject that is not yet shared (a shared remark went to the last
 * meeting). A remark not yet shared is seen only by its writer and the child's Class teacher, so for anyone else
 * (the admin) `withOpenRemark` is null and the item says so instead of counting every child as missing one.
 */
export function remarksItem(href: string, children: readonly string[], withOpenRemark: ReadonlySet<string> | null): HoldItem {
  const total = new Set(children).size;
  const missing = withOpenRemark ? [...new Set(children)].filter((c) => !withOpenRemark.has(c)).length : 0;
  return {
    key: "remarks",
    heading: W.remarks.heading,
    lines: total === 0 ? [] : [withOpenRemark ? { text: W.remarks.line(missing, total), href } : { text: W.remarks.unseen }],
    empty: W.remarks.empty,
  };
}

// ─── book list ──────────────────────────────────────────────────────────────

export type BookListView = { className: string; uploadedAt: string; pages: { n: number; url: string | null }[] };

/** Each Class's current book list, with a link to each page while the link lasts. */
export function bookListItem(lists: readonly BookListView[]): HoldItem {
  const lines: HoldLine[] = [];
  for (const l of [...lists].sort((a, b) => a.className.localeCompare(b.className, "en", { numeric: true }))) {
    lines.push({ text: W.books.line(l.className, l.pages.length, day(dayOf(l.uploadedAt))) });
    for (const p of [...l.pages].sort((a, b) => a.n - b.n)) if (p.url) lines.push({ text: W.books.page(p.n), href: p.url });
  }
  return { key: "books", heading: W.books.heading, lines, empty: W.books.empty };
}

// ─── open notices and messages ──────────────────────────────────────────────

export type OpenNotice = { id: string; title: string; dueOn: string | null; withdrawnAt: string | null };
export type OpenMessage = { id: string; title: string; askerName: string; state: string; lastMessageAt: string };

/** Whether a notice is still open: not withdrawn, and its replies are due today or later. */
export function noticeIsOpen(n: OpenNotice, today: string): boolean {
  return n.withdrawnAt === null && n.dueOn !== null && n.dueOn >= today;
}

/** The notices still open (soonest due first), then the messages still open (latest first). */
export function openItem(slug: string, notices: readonly OpenNotice[], messages: readonly OpenMessage[], today: string): HoldItem {
  const seenN = new Set<string>();
  const seenM = new Set<string>();
  const lines: HoldLine[] = [
    ...notices
      .filter((n) => noticeIsOpen(n, today) && !seenN.has(n.id) && seenN.add(n.id))
      .sort((a, b) => (a.dueOn ?? "").localeCompare(b.dueOn ?? ""))
      .map((n) => ({ text: W.open.notice(n.title, day(n.dueOn ?? "")), href: `/${slug}/notices/${n.id}` })),
    ...messages
      .filter((m) => m.state === "open" && !seenM.has(m.id) && seenM.add(m.id))
      .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt))
      .map((m) => ({ text: W.open.message(m.title, m.askerName), href: `/${slug}/messages/${m.id}` })),
  ];
  return { key: "open", heading: W.open.heading, lines, empty: W.open.empty };
}
