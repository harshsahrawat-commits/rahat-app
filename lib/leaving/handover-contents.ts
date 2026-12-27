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

import { dayWithWeekday, rangeInWords } from "@/lib/school/dates";
import { todayInIndia } from "@/lib/attendance/register";
import { clockInWords } from "@/lib/timetable/times";
import type { SheetCounts } from "@/lib/marks/sheet";
import { repliesCloseOn } from "@/lib/notices/compose";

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
      /** The children whose marks someone else enters (#1672) aren't in the count, so the line says how many and why. */
      working: (c: SheetCounts) => {
        const n = c.elsewhere ?? 0;
        if (n > 0 && c.total === 0) return "you enter none of its marks";
        const left = n > 0 ? `; ${n === 1 ? "1 child isn't" : `${n} children aren't`} counted, because you don't enter their marks` : "";
        return `marks entered for ${c.marked + c.absent} of ${c.total}${left}`;
      },
      published: "published",
      shared: "published and shared with families",
    },
    empty: "No tests held yet this session.",
  },
  coming: {
    heading: "Tests to come",
    line: (name: string, on: string | null) => (on ? `${name} on ${on}` : `${name}, day not set yet`),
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
    familiesHeading: "Families' messages and notices",
    notice: (title: string, due: string) => `Notice: ${title}, due ${due}`,
    /** A notice to one child that asks for a reply and names no deadline: open until its replies close. */
    replies: (title: string, until: string) => `Notice: ${title}, replies until ${until}`,
    /** For the admin, who reads only messages sent to her or to a department, never one sent to another teacher (requests_i_see()). */
    unseenMessages: "Messages sent to a teacher are seen only by that teacher.",
    message: (title: string, from: string) => `Message: ${title}, from ${from}`,
    empty: "Nothing open.",
  },
  sectionTests: {
    heading: "Tests this session",
    line: (group: string, held: number, published: number, coming: number) =>
      `${group}: ${held} ${held === 1 ? "test" : "tests"} held, ${published} published; ${coming} to come`,
    empty: "No classes in this Section yet.",
  },
  childRemarks: {
    heading: "Remarks to write",
    line: (missing: number, total: number) =>
      missing === 0
        ? `Every child has a remark as a whole for the next parents' meeting.`
        : `${missing} of ${total} children have no remark as a whole yet for the next parents' meeting.`,
    unseen: "Remarks not yet shared are seen only by the Class teacher.",
    empty: "No children in this Section today.",
  },
  children: {
    heading: "Children",
    line: (roll: string | null, name: string) => (roll ? `${roll}. ${name}` : name),
    empty: "No children in this Section today.",
  },
  health: {
    heading: "Health notes to know",
    line: (name: string, what: string) => `${name}: ${what}`,
    allergies: (a: string) => `allergies: ${a}`,
    conditions: (c: string) => `conditions: ${c}`,
    empty: "No health notes for these children.",
  },
  attendance: {
    heading: "Attendance so far",
    section: (percent: string, term: string, days: number) => `${percent} present in ${term}, over ${days} ${days === 1 ? "day" : "days"} marked`,
    child: (name: string, percent: string, min: number) => `${name}: ${percent} this school year, below ${min}%`,
    none: "The register has not been taken this term yet.",
    empty: "No term has begun yet.",
  },
  warnings: {
    heading: "Open warnings",
    line: (name: string, on: string, present: number, marked: number) => `${name}: warned on ${on} (present ${present} of ${marked} days)`,
    empty: "No attendance warnings this session.",
  },
  leave: {
    heading: "Leave told ahead",
    line: (name: string, range: string) => `${name}: ${range}`,
    empty: "No leave told ahead.",
  },
  documents: {
    heading: "Documents waiting",
    asked: (title: string, name: string, on: string) => `${title} for ${name}, asked on ${on}: waiting to be issued`,
    signing: (title: string, name: string, on: string) => `${title} for ${name}, sent on ${on}: waiting to be signed`,
    empty: "No documents waiting.",
  },
  requests: {
    heading: "Open requests",
    line: (title: string, from: string, on: string) => `${title}, from ${from}, sent ${on}`,
    empty: "No open requests.",
  },
  jobs: {
    heading: "Jobs",
    purpose: (dept: string, purpose: string) => `${dept} is for: ${purpose}`,
    line: (job: string, does: string) => `${job}: ${does}`,
    payslips: "questions from staff about their salary come to whoever holds this job.",
    other: "messages sent to this job come to whoever holds it.",
    empty: "No jobs in this department.",
  },
} as const;

const W = CONTENTS_WORDS;

/** "Friday, 15 January 2027", or the stored day if it is not a real one. */
function day(iso: string): string {
  return dayWithWeekday(iso) ?? iso;
}

/** "9:40 am" from the database's "09:40:00", as the Timetable pages write it (#1385). */
function clock(t: string): string {
  return clockInWords(t);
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
 * Whether a test's own page opens to the person from its line. The admin reads a leaver's class's unpublished and
 * planned tests on her handover only (handover_class_tests(); Harsh, 13 December 2026), and the marks pages still show
 * the admin published tests alone, so an unpublished test's line links nowhere for the admin.
 */
export function opensTest(test: { publishedAt: string | null }, isAdmin: boolean, keepsMarks: boolean): boolean {
  return !isAdmin || keepsMarks || test.publishedAt !== null;
}

/**
 * This session's tests, split into those held (on or before today) and those still to come (later, or with no day
 * yet). Held tests are newest first, each with how far its marks have got; tests to come soonest first. Every test is
 * shown, to the admin too (Harsh, 13 December 2026); `opens` says which lines link to the test's page.
 */
export function testItems(slug: string, tests: readonly HeldTest[], today: string, opens: (t: HeldTest) => boolean = () => true): HoldItem[] {
  const held = tests.filter((t) => t.conductedOn !== null && t.conductedOn <= today);
  const coming = tests.filter((t) => t.conductedOn === null || t.conductedOn > today);

  const link = (t: HeldTest) => (opens(t) ? { href: `/${slug}/marks/tests/${t.id}` } : {});
  const heldLines: HoldLine[] = held
    .sort((a, b) => (b.conductedOn ?? "").localeCompare(a.conductedOn ?? ""))
    .map((t) => ({
      text: W.tests.line(t.name, day(t.conductedOn ?? ""), t.sharedAt ? W.tests.state.shared : t.publishedAt ? W.tests.state.published : W.tests.state.working(t.counts)),
      ...link(t),
    }));

  const comingLines: HoldLine[] = coming
    .sort((a, b) => (a.conductedOn ?? "9999").localeCompare(b.conductedOn ?? "9999"))
    .map((t) => ({ text: W.coming.line(t.name, t.conductedOn ? day(t.conductedOn) : null), ...link(t) }));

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

export type OpenNotice = {
  id: string;
  title: string;
  /** Its deadline, as the notice states it. */
  dueOn: string | null;
  withdrawnAt: string | null;
  /** When it was closed past its deadline (should-have a46): it then waits on nobody, its replies included. */
  closedAt?: string | null;
  /** The last day it is open, when later than its deadline: a notice to one child that asks for a reply (childNoticeOpenUntil()). */
  openUntil?: string | null;
};
export type OpenMessage = { id: string; title: string; askerName: string; state: string; lastMessageAt: string };

/**
 * Whether a notice to a class or a Section is still open: not withdrawn or closed, and its deadline is today or later. Such a
 * notice never takes replies (only a notice to one child can ask for one: notices_reply_only_child and send_notice()),
 * so what waits on whoever takes the class is the deadline itself.
 */
/**
 * The day a notice to one child stays open until: one that asks the family to reply takes replies until seven days
 * after it was sent or its deadline if later (repliesCloseOn(), as reply_to_notice() holds it); any other, its
 * deadline.
 */
export function childNoticeOpenUntil(n: { asksReply: boolean; sentAt: string; dueOn: string | null }): string | null {
  return n.asksReply ? repliesCloseOn(n.sentAt, n.dueOn) : n.dueOn;
}

export function noticeIsOpen(n: OpenNotice, today: string): boolean {
  const until = n.openUntil ?? n.dueOn;
  return n.withdrawnAt === null && (n.closedAt ?? null) === null && until !== null && until >= today;
}

/** The notices still open (soonest due first), then the messages still open (latest first). */
export function openItem(
  slug: string,
  notices: readonly OpenNotice[],
  messages: readonly OpenMessage[],
  today: string,
  heading: string = W.open.heading,
  /** False for the admin, who never reads a message sent to another teacher: a line under what she does read says so. */
  seesMessages = true,
): HoldItem {
  const seenN = new Set<string>();
  const seenM = new Set<string>();
  const lines: HoldLine[] = [
    ...notices
      .filter((n) => noticeIsOpen(n, today) && !seenN.has(n.id) && seenN.add(n.id))
      .sort((a, b) => (a.dueOn ?? a.openUntil ?? "").localeCompare(b.dueOn ?? b.openUntil ?? ""))
      // Worded by its deadline; one with no deadline, open only for replies, by the day its replies close.
      .map((n) => ({
        text: n.dueOn !== null ? W.open.notice(n.title, day(n.dueOn)) : W.open.replies(n.title, day(n.openUntil ?? "")),
        href: `/${slug}/notices/${n.id}`,
      })),
    ...messages
      .filter((m) => m.state === "open" && !seenM.has(m.id) && seenM.add(m.id))
      .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt))
      .map((m) => ({ text: W.open.message(m.title, m.askerName), href: `/${slug}/messages/${m.id}` })),
    ...(seesMessages ? [] : [{ text: W.open.unseenMessages }]),
  ];
  return { key: "open", heading, lines, empty: W.open.empty };
}

// ─── a Class teacher part ───────────────────────────────────────────────────

/** One class of the Section with how many of its tests are held, published and to come, as the database counts them. */
export type SectionGroupTests = { label: string; held: number; published: number; toCome: number };

/**
 * The Section's tests, one line for each class taught in it, counted and never named. The counts come from
 * handover_section_tests() (Harsh, 13 December 2026, option (a)), so whoever holds the part reads the true numbers,
 * unpublished and planned tests counted, although the table rule shows them published tests only.
 */
export function sectionTestsItem(groups: readonly SectionGroupTests[]): HoldItem {
  const lines = groups.map((g) => ({ text: W.sectionTests.line(g.label, g.held, g.published, g.toCome) }));
  return { key: "section-tests", heading: W.sectionTests.heading, lines, empty: W.sectionTests.empty };
}

/** The Class teacher's remarks about each child as a whole still to write for the next parents' meeting. */
export function childRemarksItem(href: string, children: readonly string[], withOpenRemark: ReadonlySet<string> | null): HoldItem {
  const total = new Set(children).size;
  const missing = withOpenRemark ? [...new Set(children)].filter((c) => !withOpenRemark.has(c)).length : 0;
  const line = withOpenRemark ? { text: W.childRemarks.line(missing, total), href } : { text: W.childRemarks.unseen };
  return { key: "remarks", heading: W.childRemarks.heading, lines: total === 0 ? [] : [line], empty: W.childRemarks.empty };
}

export type ChildRow = { studentId: string; name: string; rollNo: string | null };

/** The Section's children today, in roll order as the register calls them. */
export function childrenItem(slug: string, children: readonly ChildRow[]): HoldItem {
  return {
    key: "children",
    heading: W.children.heading,
    lines: children.map((c) => ({ text: W.children.line(c.rollNo, c.name), href: `/${slug}/students/${c.studentId}` })),
    empty: W.children.empty,
  };
}

export type HealthRow = { studentId: string; allergies: string | null; conditions: string | null; notes: string | null };

/** The children with a health note to know (allergies, conditions or a note), in roll order. */
export function healthItem(children: readonly ChildRow[], health: readonly HealthRow[]): HoldItem {
  const of = new Map(health.map((h) => [h.studentId, h] as const));
  const lines = children.flatMap((c) => {
    const h = of.get(c.studentId);
    if (!h) return [];
    const parts = [h.allergies?.trim() ? W.health.allergies(h.allergies.trim()) : null, h.conditions?.trim() ? W.health.conditions(h.conditions.trim()) : null, h.notes?.trim() || null].filter(
      (p): p is string => p !== null,
    );
    return parts.length > 0 ? [{ text: W.health.line(c.name, parts.join("; ")) }] : [];
  });
  return { key: "health", heading: W.health.heading, lines, empty: W.health.empty };
}

export type AttendanceSoFar = {
  term: string | null;
  days: number;
  percent: number | null;
  /**
   * The children below a line of the Class's attendance rules, counted as Your Class counts them (readSectionRules():
   * the school year up to the rule's day), each with the line they are below.
   */
  below: { name: string; percent: number | null; min: number }[];
};

/** One decimal cut down, as every attendance figure shows it: "92.4%" (Harsh, 5 and 8 December 2026, #1237). */
function percentWords(p: number): string {
  return `${(Math.floor(Math.round(p * 1000) / 100) / 10).toFixed(1)}%`;
}

/** The Section's attendance this term, and the children under the Class's rule, lowest first. */
export function attendanceItem(a: AttendanceSoFar): HoldItem {
  // The term's line, when a term has begun; the children below a rule count the whole school year, so they are
  // named even before this term's register is taken, or where the school set no terms.
  const lines: HoldLine[] =
    a.term === null ? [] : a.percent === null ? [{ text: W.attendance.none }] : [{ text: W.attendance.section(percentWords(a.percent), a.term, a.days) }];
  for (const c of [...a.below].sort((x, y) => (x.percent ?? 0) - (y.percent ?? 0)))
    lines.push({ text: W.attendance.child(c.name, percentWords(c.percent ?? 0), c.min) });
  return { key: "attendance", heading: W.attendance.heading, lines, empty: W.attendance.empty };
}

export type WarningRow = { studentId: string; sentAt: string; presentDays: number; markedDays: number };

/** The attendance warnings sent to the Section's families this session, latest first. */
export function warningsItem(children: readonly ChildRow[], warnings: readonly WarningRow[]): HoldItem {
  const name = new Map(children.map((c) => [c.studentId, c.name] as const));
  const lines = [...warnings]
    .filter((w) => name.has(w.studentId))
    .sort((a, b) => b.sentAt.localeCompare(a.sentAt))
    .map((w) => ({ text: W.warnings.line(name.get(w.studentId) ?? "", day(dayOf(w.sentAt)), w.presentDays, w.markedDays) }));
  return { key: "warnings", heading: W.warnings.heading, lines, empty: W.warnings.empty };
}

export type LeaveRow = { studentId: string; startsOn: string; endsOn: string; withdrawnAt: string | null };

/** Leave families told ahead that has not ended, soonest first. */
export function leaveItem(children: readonly ChildRow[], leaves: readonly LeaveRow[], today: string): HoldItem {
  const name = new Map(children.map((c) => [c.studentId, c.name] as const));
  const lines = leaves
    .filter((l) => l.withdrawnAt === null && l.endsOn >= today && name.has(l.studentId))
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn))
    .map((l) => ({ text: W.leave.line(name.get(l.studentId) ?? "", l.startsOn === l.endsOn ? day(l.startsOn) : rangeInWords(l.startsOn, l.endsOn)) }));
  return { key: "leave", heading: W.leave.heading, lines, empty: W.leave.empty };
}

export type WaitingDocument = { kind: "asked" | "signing"; title: string; studentId: string; on: string };

/** Documents for the Section's children asked for and not issued yet, or sent for signing and not signed yet. */
export function documentsItem(children: readonly ChildRow[], docs: readonly WaitingDocument[]): HoldItem {
  const name = new Map(children.map((c) => [c.studentId, c.name] as const));
  const lines = [...docs]
    .filter((d) => name.has(d.studentId))
    .sort((a, b) => a.on.localeCompare(b.on))
    .map((d) => ({ text: (d.kind === "asked" ? W.documents.asked : W.documents.signing)(d.title, name.get(d.studentId) ?? "", day(dayOf(d.on))) }));
  return { key: "documents", heading: W.documents.heading, lines, empty: W.documents.empty };
}

// ─── a department part ──────────────────────────────────────────────────────

export type RequestRow = { id: string; title: string; askerName: string; sentOn: string };

/** Requests to the department (or to the job) still open, oldest first: the longest waiting comes first. */
export function requestsItem(slug: string, requests: readonly RequestRow[]): HoldItem {
  const seen = new Set<string>();
  const lines = [...requests]
    .filter((r) => !seen.has(r.id) && seen.add(r.id))
    .sort((a, b) => a.sentOn.localeCompare(b.sentOn))
    .map((r) => ({ text: W.requests.line(r.title, r.askerName, day(r.sentOn)), href: `/${slug}/messages/${r.id}` }));
  return { key: "requests", heading: W.requests.heading, lines, empty: W.requests.empty };
}

export type JobRow = { name: string; builtInKey: string | null };

/** What a job does: Rahat's own jobs say what Rahat sends them; a school's own job takes the messages sent to it. */
export function jobDoes(builtInKey: string | null): string {
  return builtInKey === "payslips" ? W.jobs.payslips : W.jobs.other;
}

/** The department's jobs (or the one job) with what each does, after what the department is for, when it says. */
export function jobsItem(department: { name: string; purpose: string | null } | null, jobs: readonly JobRow[]): HoldItem {
  const lines: HoldLine[] = [];
  if (department?.purpose?.trim()) lines.push({ text: W.jobs.purpose(department.name, department.purpose.trim()) });
  for (const j of [...jobs].sort((a, b) => a.name.localeCompare(b.name, "en"))) lines.push({ text: W.jobs.line(j.name, jobDoes(j.builtInKey)) });
  return { key: "jobs", heading: W.jobs.heading, lines, empty: W.jobs.empty };
}
