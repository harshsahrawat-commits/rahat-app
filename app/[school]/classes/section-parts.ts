/**
 * The parts of a Section's page in Classes beyond today's register (Harsh, 3
 * November 2026: "everything about that class, categorized into different
 * cards"): attendance this term, who teaches the Section, the notices its
 * families were sent, and what is coming up for its Class in the school
 * calendar. Each card shows a summary and opens the whole part on a page of
 * its own inside the Section.
 *
 * Each part has a plain function that decides what it shows, which a test
 * pins, and a read through the person's own sign-in, so row-level security
 * decides what comes back. A failed read throws (readData), so a card never
 * shows a quiet zero. Reads that can pass the API's thousand rows (a term of
 * marks for a Section) go page by page in pieces of ids (forChildren).
 * Server-only.
 */

import { addDays } from "@/lib/attendance/register";
import { percentDown } from "@/lib/attendance-rules/count";
import type { CalendarDay, DatedCalendar } from "@/lib/calendar/days";
import { forChildren } from "@/lib/documents/section-cards";
import { collapseToDays } from "@/lib/parent/attendance";
import { isUuid } from "@/lib/school/sessions";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import { COMING_UP_DAYS } from "../admin/calendar/build";
import type { SectionChild, SectionView } from "./read";

/** A term of the Section's session. */
export type Term = { id: string; name: string; startsOn: string; endsOn: string };

/**
 * The term a Section's attendance is counted for: the one asked for when it
 * has begun, else the term today falls in, else the latest begun (between two
 * terms, the one just over). None begun yet: no term, and the first to come.
 * `begun` are the terms there is something to show for, in order.
 */
export function termToShow(terms: readonly Term[], today: string, asked: string | null): { term: Term | null; begun: Term[]; next: Term | null } {
  const sorted = [...terms].sort((a, b) => a.startsOn.localeCompare(b.startsOn));
  const begun = sorted.filter((t) => t.startsOn <= today);
  const term = begun.find((t) => t.id === asked) ?? begun.find((t) => today <= t.endsOn) ?? begun.at(-1) ?? null;
  return { term, begun, next: sorted.find((t) => t.startsOn > today) ?? null };
}

/**
 * The stretch of the session "How it is doing" counts: the whole session when
 * asked for ("session") or when no term has begun, else the term termToShow
 * picks. `begun` are the terms to choose from.
 */
export function analysisScope(terms: readonly Term[], today: string, asked: string | null): { term: Term | null; begun: Term[] } {
  const { term, begun } = termToShow(terms, today, asked === "session" ? null : asked);
  return { term: asked === "session" ? null : term, begun };
}

/** The term asked for in an address: a term's id, "session" for the whole session, or nothing. */
export function askedTerm(v: string | string[] | undefined): string | null {
  const asked = (Array.isArray(v) ? v[0] : v) ?? null;
  if (asked === "session") return asked;
  return asked && isUuid(asked) ? asked.toLowerCase() : null;
}

/** The terms of a session, in order. */
export async function readSessionTerms(actor: StaffActor, sessionId: string): Promise<Term[]> {
  const { supabase: db, schoolId } = actor;
  return (
    readData(await db.from("session_terms").select("id, name, starts_on, ends_on").eq("school_id", schoolId).eq("session_id", sessionId).order("starts_on")) ?? []
  ).map((t) => ({ id: t.id, name: t.name, startsOn: t.starts_on, endsOn: t.ends_on }));
}

/** One child's term: the days the register marked them, and how many of each. */
export type ChildTerm = {
  studentId: string;
  name: string;
  rollNo: string | null;
  /** Days marked; 0 when the register has nothing for them this term. */
  days: number;
  present: number;
  absent: number;
  /** Approved and medical leave together. */
  leave: number;
  /** Present days out of marked days, cut down to one decimal (66.6); null with no marked day. */
  percent: number | null;
};

export type TermCounts = {
  /** In the order given (the Section's roll order). */
  children: ChildTerm[];
  /** The days the register was taken for any of these children. */
  days: number;
  /** Present days out of every marked day of the Section's children, cut down to one decimal; null with none. */
  percent: number | null;
};

// One decimal, cut down, as every other attendance figure shows it (Harsh, 5 and 8 December 2026, audit F-061, #1237).
const percentOf = percentDown;

/**
 * A term of attendance for the Section's children, one answer a day per
 * child, folded the way the report card and the parents' page fold it
 * (collapseToDays), so the three never disagree: a day present in any mark is
 * present, and a leave counts as a day not present, as on the report card.
 */
export function termAttendanceOf(children: readonly SectionChild[], rows: readonly { student_id: string; day: string; status: string }[]): TermCounts {
  const byChild = new Map<string, { day: string; status: string }[]>();
  for (const r of rows) byChild.set(r.student_id, [...(byChild.get(r.student_id) ?? []), r]);
  const taken = new Set<string>();
  let present = 0;
  let marked = 0;
  const list = children.map((c) => {
    const days = collapseToDays(byChild.get(c.studentId) ?? []);
    for (const d of days) taken.add(d.day);
    const own = {
      present: days.filter((d) => d.status === "present").length,
      absent: days.filter((d) => d.status === "absent").length,
      leave: days.filter((d) => d.status === "approved_leave" || d.status === "medical_leave").length,
    };
    present += own.present;
    marked += days.length;
    return { studentId: c.studentId, name: c.name, rollNo: c.rollNo, days: days.length, ...own, percent: percentOf(own.present, days.length) };
  });
  return { children: list, days: taken.size, percent: percentOf(present, marked) };
}

/** Lowest attendance first, for the principal looking for who is missing school; no marked day goes last, then roll order. */
export function lowestFirst(children: readonly ChildTerm[]): ChildTerm[] {
  return children
    .map((child, place) => ({ child, place }))
    .sort((x, y) => (x.child.percent ?? 101) - (y.child.percent ?? 101) || x.place - y.place)
    .map(({ child }) => child);
}

export type TermAttendance = TermCounts & {
  /** The terms begun, to choose from. */
  terms: Term[];
  term: Term | null;
  /** The first term to come, when none has begun. */
  next: Term | null;
  /** The last day counted: today, or the term's end once it is over. */
  until: string | null;
};

/**
 * The Section's children's attendance in a term of its session (termToShow),
 * from its first day to today or its end. A child's marks count wherever the
 * register was taken, as on their report card, so a child who moved Sections
 * keeps the days before the move.
 */
export async function readTermAttendance(actor: StaffActor, view: SectionView, today: string, asked: string | null): Promise<TermAttendance> {
  const { supabase: db, schoolId } = actor;
  const terms = await readSessionTerms(actor, view.sessionId);
  const { term, begun, next } = termToShow(terms, today, asked);
  if (!term) return { terms: begun, term: null, next, until: null, ...termAttendanceOf(view.children, []) };
  const until = term.endsOn < today ? term.endsOn : today;
  const rows = await forChildren(
    view.children.map((c) => c.studentId),
    (piece, from, to) =>
      db
        .from("attendance")
        .select("id, student_id, day, status")
        .eq("school_id", schoolId)
        .in("student_id", piece)
        .gte("day", term.startsOn)
        .lte("day", until)
        .order("id")
        .range(from, to),
  );
  return { terms: begun, term, next, until, ...termAttendanceOf(view.children, rows) };
}

/** A subject taught to the Section, and who teaches it today. */
export type SubjectTeachers = {
  subject: string;
  /** A group the admin made and named (the Section's half for Sanskrit, say); null for the whole Section. */
  group: string | null;
  teachers: string[];
};

export type SectionTeachers = {
  /** Today's co-class teachers, by name. */
  coClassTeachers: string[];
  /** By subject, then group. */
  subjects: SubjectTeachers[];
  /** The people who teach the Section a subject today, each once. */
  teachers: number;
  /** Subjects with nobody teaching them today. */
  withoutTeacher: number;
};

type GroupRow = { id: string; kind: string; name: string | null; closed_on: string | null; subjects: { name: string } | null };
type AssignmentRow = { teaching_group_id: string; staff_id: string; staff: { full_name: string | null } | null };

/**
 * Who teaches the Section what today: each group it draws children into that
 * is still open, with its subject, and the people on it. A group closed
 * before today is over and left out; its assignments ended with it.
 */
export function teachersOf(groups: readonly GroupRow[], assignments: readonly AssignmentRow[], today: string): Omit<SectionTeachers, "coClassTeachers"> {
  const open = groups.filter((g) => g.subjects && (g.closed_on === null || g.closed_on >= today));
  const people = new Set<string>();
  const subjects = open
    .map((g) => {
      const mine = assignments.filter((a) => a.teaching_group_id === g.id);
      for (const a of mine) people.add(a.staff_id);
      const teachers = mine.map((a) => a.staff?.full_name).filter((n, i, all): n is string => Boolean(n) && all.indexOf(n) === i);
      return { subject: g.subjects!.name, group: g.kind === "custom" ? g.name : null, teachers };
    })
    .sort((a, b) => a.subject.localeCompare(b.subject, "en-IN") || (a.group ?? "").localeCompare(b.group ?? "", "en-IN", { numeric: true }));
  return { subjects, teachers: people.size, withoutTeacher: subjects.filter((s) => s.teachers.length === 0).length };
}

/** Who teaches the Section today, and its co-class teachers (its Class teacher is on the Section view). */
export async function readSectionTeachers(actor: StaffActor, sectionId: string, today: string): Promise<SectionTeachers> {
  const { supabase: db, schoolId } = actor;
  const [linksRead, coRead] = await Promise.all([
    db.from("teaching_group_sections").select("teaching_group_id").eq("school_id", schoolId).eq("section_id", sectionId),
    db
      .from("responsibility_assignments")
      .select("valid_from, staff(full_name)")
      .eq("school_id", schoolId)
      .eq("section_id", sectionId)
      .eq("code", "co_class_teacher")
      .lte("valid_from", today)
      .or(`valid_to.is.null,valid_to.gte.${today}`)
      .order("valid_from", { ascending: true }),
  ]);
  const coClassTeachers = (readData(coRead) ?? [])
    .map((t) => (t.staff as { full_name: string | null } | null)?.full_name)
    .filter((name, i, all): name is string => Boolean(name) && all.indexOf(name) === i);
  const groupIds = [...new Set((readData(linksRead) ?? []).map((l) => l.teaching_group_id))];
  if (groupIds.length === 0) return { coClassTeachers, subjects: [], teachers: 0, withoutTeacher: 0 };

  const [groupsRead, assignmentsRead] = await Promise.all([
    db.from("teaching_groups").select("id, kind, name, closed_on, subjects(name)").eq("school_id", schoolId).in("id", groupIds),
    db
      .from("teaching_assignments")
      .select("teaching_group_id, staff_id, valid_from, staff(full_name)")
      .eq("school_id", schoolId)
      .in("teaching_group_id", groupIds)
      .lte("valid_from", today)
      .or(`valid_to.is.null,valid_to.gte.${today}`)
      .order("valid_from", { ascending: true }),
  ]);
  const groups = (readData(groupsRead) ?? []) as GroupRow[];
  const assignments = (readData(assignmentsRead) ?? []) as AssignmentRow[];
  return { coClassTeachers, ...teachersOf(groups, assignments, today) };
}

/** A notice that reached the families of the Section's children. */
export type SectionNotice = {
  id: string;
  title: string;
  senderName: string;
  sentAt: string;
  /** The day it was sent, in India. */
  sentOn: string;
  dueOn: string | null;
  /** Whom its sender sent it to: "Parents of 4-A", "Parents of the whole school". */
  audienceLabel: string;
  urgent: boolean;
  /** The Section's children it reached, one family each, as a notice counts its reach. */
  families: number;
  /** Of those, the families who pressed Done. */
  done: number;
};

type NoticeRow = {
  id: string;
  title: string;
  sender_name: string;
  sent_at: string;
  sent_on: string;
  due_on: string | null;
  audience_label: string;
  level: string;
  notice_recipients: { student_id: string | null; done_at: string | null }[];
};

/**
 * The notices that reached the Section's children's families, newest first.
 * A notice found by more than one piece of ids (a Section of more than 50
 * children) counts once, with every child it reached in the Section.
 */
export function sectionNoticesOf(rows: readonly NoticeRow[]): SectionNotice[] {
  const found = new Map<string, { row: NoticeRow; reached: Map<string, boolean> }>();
  for (const row of rows) {
    const seen = found.get(row.id) ?? { row, reached: new Map<string, boolean>() };
    for (const r of row.notice_recipients) {
      if (r.student_id) seen.reached.set(r.student_id, (seen.reached.get(r.student_id) ?? false) || r.done_at !== null);
    }
    found.set(row.id, seen);
  }
  return [...found.values()]
    .map(({ row, reached }) => ({
      id: row.id,
      title: row.title,
      senderName: row.sender_name,
      sentAt: row.sent_at,
      sentOn: row.sent_on,
      dueOn: row.due_on,
      audienceLabel: row.audience_label,
      urgent: row.level === "urgent",
      families: reached.size,
      done: [...reached.values()].filter(Boolean).length,
    }))
    .sort((a, b) => b.sentAt.localeCompare(a.sentAt) || a.id.localeCompare(b.id));
}

/**
 * The notices sent since a day that reached the families of the children in
 * the Section today, whoever sent them and to whom (a whole-school notice
 * included), withdrawn ones left out. The principal and the admin read every
 * notice of the school (migration 20261103230000); the row rules decide.
 */
export async function readSectionNotices(actor: StaffActor, view: SectionView, since: string): Promise<SectionNotice[]> {
  const { supabase: db, schoolId } = actor;
  const rows = await forChildren(
    view.children.map((c) => c.studentId),
    (piece, from, to) =>
      db
        .from("notices")
        .select("id, title, sender_name, sent_at, sent_on, due_on, audience_label, level, notice_recipients!inner(student_id, done_at)")
        .eq("school_id", schoolId)
        .in("notice_recipients.student_id", piece)
        .is("withdrawn_at", null)
        .gte("sent_on", since)
        .order("sent_at", { ascending: false })
        .order("id")
        .range(from, to),
  );
  return sectionNoticesOf(rows);
}

/** The first day of the Section's session; null when the session is not the school's. */
export async function readSessionStart(actor: StaffActor, sessionId: string): Promise<string | null> {
  const session = readData(
    await actor.supabase.from("academic_sessions").select("starts_on").eq("school_id", actor.schoolId).eq("id", sessionId).maybeSingle(),
  );
  return session?.starts_on ?? null;
}

const MONTH = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

/** Notices by the month they were sent, newest month first: "November 2026". */
export function byMonth(notices: readonly SectionNotice[]): { month: string; notices: SectionNotice[] }[] {
  const months: { key: string; month: string; notices: SectionNotice[] }[] = [];
  for (const n of notices) {
    const key = n.sentOn.slice(0, 7);
    const last = months.at(-1);
    if (last?.key === key) last.notices.push(n);
    else months.push({ key, month: MONTH.format(new Date(`${key}-01T00:00:00Z`)), notices: [n] });
  }
  return months.map(({ month, notices: list }) => ({ month, notices: list }));
}

/**
 * What is coming up for a Class in the school calendar: every day for the
 * whole school or naming the Class, from today to COMING_UP_DAYS on (a break
 * already under way included), in the order they start, as the School
 * calendar's own "Coming up" lists them. The days of every session's
 * calendar count, so the last weeks of a session see the next one's first.
 */
export function comingUpFor(calendars: readonly DatedCalendar[], classId: string, today: string): CalendarDay[] {
  const last = addDays(today, COMING_UP_DAYS);
  const seen = new Set<string>();
  return calendars
    .flatMap((c) => c.calendar.days)
    .filter((d) => (d.wholeSchool || d.classLevelIds.includes(classId)) && d.endsOn >= today && d.startsOn <= last)
    .filter((d) => (seen.has(d.id) ? false : (seen.add(d.id), true)))
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn) || a.endsOn.localeCompare(b.endsOn));
}
