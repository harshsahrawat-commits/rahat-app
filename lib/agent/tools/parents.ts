/**
 * A parent's reads (the Rahat bar, pull request 15; docs/rahat-bar.md,
 * section 1, the Parent row: "their own children: attendance, details,
 * shared results and remarks, documents, notices, the calendar, the welcome
 * guide, their own notes"). Aarav's
 * mother asks "How did Aarav do in his maths test?" and Rahat reads the
 * results the school shared with her, the same ones Aarav's page shows,
 * instead of saying it cannot see them (#564).
 *
 * Every read is one the parent's own pages make, through the same database
 * functions under the parent's own sign-in (parent_child_results,
 * parent_child_attendance and the rest, each gated by is_guardian_of), and
 * hands on the same fields the parent endpoints hand on
 * (app/api/parent/*), so Rahat is told nothing the parent's screens do not
 * show: never a teacher's note, a mark not shared, or another child. A chat
 * is at one school, so each read keeps to the parent's children there.
 *
 * A parent's Rahat reads, and changes one thing only, their own diary, by
 * card (docs/rahat-bar.md, decision 9: "reads and the diary, no writes";
 * add_note_to_diary, ../changes/parent-diary.ts): their own presses (Done,
 * a reply, Clear) stay on their pages, so a notice's read
 * says which press waits and where, and puts a button under Rahat's answer
 * that opens that notice ("Notice: Trip forms"); each read does the
 * same for the part of the parent's pages it read (Aarav's results, the
 * school calendar), made from the record, never from the model's words
 * (./shape.ts, PageLink).
 *
 * Where a child stands against the attendance rules of their Class, and what
 * a leave being thought of would do to it, is read in ./parent-rules.ts; the
 * child's house, clubs and teams, and the school's asking the family to choose
 * clubs, in ./parent-clubs.ts.
 *
 * The reads are handed in, so the tests run without a database.
 */

import { z } from "zod";
import { statusLabel } from "@/app/parent/attendance-view";
import { CALENDAR_PATH, SCHOOL_CALENDAR_PATH, childPath, GUIDE_PATH, MEMORY_PATH, NOTICES_PATH } from "@/app/parent/parent-view";
import { todayInIndia } from "@/lib/attendance/register";
import { addDays, daysBetween } from "@/lib/calendar/days";
import { childDay, childPlaces, placeOn, type ChildPlace } from "@/lib/calendar/parent";
import { PTM_WORDS, ptmSlot } from "@/lib/calendar/ptm-times";
import { closedWhy, KIND_LABEL } from "@/lib/calendar/words";
import { formatMarks, percentOf } from "@/lib/marks/sheet";
import { familyMeetings, type FamilyMeeting, type ParentMeetingRow } from "@/lib/my-calendar/family";
import { dayCancelled, joinWords, meetingDays, repeatWords, timesWords } from "@/lib/my-calendar/meetings";
import { readClearedNotices } from "@/lib/notices/cleared";
import { familyNotices, joinNames, leavesByClear, needsFamily, PARENT_NOTICE_COPY, repliesOpen, type FamilyNotice, type ParentNoticeRow } from "@/lib/notices/parent-items";
import { CHILD_LEAVE_WORDS, leaveDays, leaveStanding, reasonGivenBy, reasonWords, takenBackBy, waitsForReason, type ChildLeave } from "@/lib/children-leave/leave";
import { parentLeave } from "@/lib/children-leave/rows";
import { collapseToDays, yearsIn, type AttendanceDay } from "@/lib/parent/attendance";
import { toChildDocuments, type ChildDocumentRow } from "@/lib/parent/documents";
import { readChildRemarkRows, toChildRemarks, type RemarkMeeting } from "@/lib/parent/remarks";
import { toChildResults, type ResultRow } from "@/lib/parent/results";
import { readData } from "@/lib/supabase/read-guard";
import { readParentChildren, type ParentChild } from "../briefing";
import { CARD_WAITING, dayInWords } from "../cards";
import { PARENT_DIARY_TOOL, parentDiaryChange, ParentNote } from "../changes/parent-diary";
import { notSetUpNote } from "./calendar";
import { findChild, type Found } from "./parent-child";
import { parentClubTools, REAL_PARENT_CLUB_READS, type ParentClubReads } from "./parent-clubs";
import { parentMessageTools, REAL_FAMILY_REQUEST_READS, type FamilyRequestReads } from "./parent-messages";
import { parentKeptTools, REAL_KEPT_READS, type KeptReads } from "./parent-kept";
import { parentRuleTools, REAL_PARENT_RULE_READS, type ParentRuleReads } from "./parent-rules";
import type { ServerSupabase } from "./context";
import type { AnyRahatTool, PageLink, RahatTool } from "./shape";

export type { ParentChild } from "../briefing";

/** What a parent's tools are handed for one question. */
export type ParentToolContext = {
  db: ServerSupabase;
  schoolId: string;
  /** Today in India, YYYY-MM-DD. */
  today: string;
  /** The parent's own children at this school, read once a question. */
  children(): Promise<ParentChild[]>;
};

/** The day in India a moment fell on, in words: a timestamp is never cut to
 * its UTC date, which reads a day early between midnight and 5:30 am in India. */
export function momentDay(at: string): string {
  return dayInWords(todayInIndia(new Date(at)));
}

export function parentToolContext(db: ServerSupabase, schoolId: string, today: string): ParentToolContext {
  let read: Promise<ParentChild[]> | null = null;
  return { db, schoolId, today, children: () => (read ??= readParentChildren(db, schoolId).then((r) => r.children)) };
}

/** A child's details as the parent's page shows them (GET /api/parent/children/[studentId]). */
export type ChildFacts = { admissionNo: string | null; dateOfBirth: string | null; fatherName: string | null; motherName: string | null };

/** The welcome guide as the parent's Welcome guide page shows it, at this school. */
export type GuideFacts = {
  /** Null until the school's admin first saves its guide. */
  text: { timings: string; firstDay: string; uniform: string; contacts: string; updatedAt: string } | null;
  children: { id: string; className: string | null; section: string | null; classTeacher: string | null; bookList: boolean }[];
};

/** One entry of the parent's own diary at the school, as My memory lists it. */
export type NoteRow = { body: string; kind: string; aboutOn: string; childId: string | null; childName: string | null; childMasked: boolean; closedFrom: string | null };

export type ParentReads = {
  details(db: ServerSupabase, studentId: string): Promise<ChildFacts | null>;
  /** Every day the child was marked, one answer a day, newest first, with the school year of each. */
  attendance(db: ServerSupabase, studentId: string): Promise<{ year: string; days: AttendanceDay[] }[]>;
  results(db: ServerSupabase, studentId: string): Promise<ResultRow[]>;
  remarks(db: ServerSupabase, studentId: string): Promise<RemarkMeeting[]>;
  documents(db: ServerSupabase, studentId: string): Promise<ChildDocumentRow[]>;
  /** The leaves the school holds for the child, as the child's page lists them under Leave (parent_child_leaves()). */
  leaves(db: ServerSupabase, studentId: string): Promise<ChildLeave[]>;
  /** The notices that reached these children at this school, one each, newest first, with those the parent cleared from their own list marked. */
  notices(db: ServerSupabase, schoolId: string, children: readonly ParentChild[]): Promise<FamilyNotice[]>;
  /** The child's places in Sections, each with the calendar that holds for it. */
  places(db: ServerSupabase, studentId: string): Promise<ChildPlace[]>;
  /** The meetings and classes a member of staff invited these children to at this school, one each, as My calendar shows them (parent_meetings()). */
  meetings(db: ServerSupabase, schoolId: string, children: readonly ParentChild[]): Promise<FamilyMeeting[]>;
  guide(db: ServerSupabase, schoolId: string): Promise<GuideFacts | null>;
  notes(db: ServerSupabase, schoolId: string): Promise<NoteRow[]>;
};

export const REAL_PARENT_READS: ParentReads = {
  async details(db, studentId) {
    const [student, record] = await Promise.all([
      db.from("students").select("admission_no").eq("id", studentId).is("archived_at", null).maybeSingle(),
      db.rpc("child_record", { p_student: studentId }),
    ]);
    const row = readData(student);
    if (!row) return null;
    const rec = (readData(record) ?? [])[0];
    return { admissionNo: row.admission_no, dateOfBirth: rec?.date_of_birth ?? null, fatherName: rec?.father_name ?? null, motherName: rec?.mother_name ?? null };
  },
  async attendance(db, studentId) {
    const rows = readData(await db.rpc("parent_child_attendance", { stu: studentId })) ?? [];
    return yearsIn(rows).map((year) => ({ year, days: collapseToDays(rows.filter((r) => r.academic_year === year)) }));
  },
  async results(db, studentId) {
    return toChildResults(readData(await db.rpc("parent_child_results", { stu: studentId })) ?? []).tests;
  },
  async remarks(db, studentId) {
    return toChildRemarks(await readChildRemarkRows(db, studentId)).meetings;
  },
  async documents(db, studentId) {
    return toChildDocuments(readData(await db.rpc("parent_child_documents", { p_student: studentId })) ?? []).documents;
  },
  async leaves(db, studentId) {
    return (readData(await db.rpc("parent_child_leaves", { stu: studentId })) ?? []).map(parentLeave);
  },
  async notices(db, schoolId, children) {
    const rows = ((readData(await db.rpc("parent_notices")) ?? []) as ParentNoticeRow[]).filter((r) => r.school_id === schoolId);
    return familyNotices(rows, new Map(children.map((c) => [c.id, c.name])), await readClearedNotices(db, rows));
  },
  async places(db, studentId) {
    // Each place's roll number and the school's parent-teacher meeting times ride with it (audit F-286).
    const [calendar, times] = await Promise.all([db.rpc("parent_child_calendar", { stu: studentId }), db.rpc("parent_child_ptm_times", { stu: studentId })]);
    return childPlaces(readData(calendar) ?? [], readData(times) ?? []);
  },
  async meetings(db, schoolId, children) {
    const rows = (readData(await db.rpc("parent_meetings")) ?? []) as ParentMeetingRow[];
    return familyMeetings(
      rows.filter((r) => r.school_id === schoolId),
      new Map(children.map((c) => [c.id, c.name])),
    );
  },
  async guide(db, schoolId) {
    const rows = (readData(await db.rpc("parent_welcome_guides")) ?? []).filter((r) => r.school_id === schoolId);
    if (rows.length === 0) return null;
    const first = rows[0];
    return {
      text:
        first.guide_updated_at === null
          ? null
          : { timings: first.timings ?? "", firstDay: first.first_day ?? "", uniform: first.uniform ?? "", contacts: first.contacts ?? "", updatedAt: first.guide_updated_at },
      children: rows.map((r) => ({
        id: r.student_id,
        className: r.class_name,
        section: r.class_label,
        classTeacher: r.class_teacher,
        bookList: Array.isArray(r.book_list) && r.book_list.length > 0,
      })),
    };
  },
  async notes(db, schoolId) {
    const rows = readData(await db.rpc("my_memory_list", { s: schoolId, p_side: "parent", p_all: false })) ?? [];
    return rows.map((r) => ({
      body: r.body,
      kind: r.kind,
      aboutOn: r.about_on,
      childId: r.student_id,
      childName: r.child_name,
      childMasked: r.child_masked,
      closedFrom: r.until_on,
    }));
  },
};

// ─── Which child ────────────────────────────────────────────────────────────

// findChild lives in ./parent-child.ts, so the parent's Messages tools
// (./parent-messages.ts) use it without importing this file.
export { findChild };

const CHILD = z.string().max(120).nullable().describe("The child's name as the parent said it; null when they have one child here");
const DATE = z.iso.date().describe("A date, YYYY-MM-DD");

/** Where on the parent's own pages each read is shown, said to the parent in words. */
const ON_PAGE = {
  register: (name: string) => `${name}'s page, under Attendance`,
  results: (name: string) => `${name}'s page, under Results`,
  remarks: (name: string) => `${name}'s page, under Remarks`,
  documents: (name: string) => `${name}'s page, under Documents, where each one downloads`,
  details: (name: string) => `${name}'s page, under Details`,
  leave: (name: string) => `${name}'s page, under Leave, where a parent tells the school of a leave ahead and takes one back`,
  notices: "Notices, in the side menu; each notice's own page has its Done or Reply",
  calendar: "Calendar, in the side menu: the school's days under School calendar, and the meetings and classes, with Join and can't come, under My calendar",
  guide: "Welcome guide, in the side menu",
  notes: "My memory, in the side menu",
};

/** "Aarav" from "Aarav Mehta", for a button's words. */
const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

/** The buttons each read puts under Rahat's answer, to the part of the parent's own pages it read. */
export const BUTTON = {
  page: (c: ParentChild): PageLink => ({ href: childPath(c.id), title: `${firstName(c.name)}'s page` }),
  register: (c: ParentChild): PageLink => ({ href: `${childPath(c.id)}#register`, title: `${firstName(c.name)}'s attendance` }),
  results: (c: ParentChild): PageLink => ({ href: `${childPath(c.id)}#results`, title: `${firstName(c.name)}'s results` }),
  remarks: (c: ParentChild): PageLink => ({ href: `${childPath(c.id)}#remarks`, title: `${firstName(c.name)}'s remarks` }),
  documents: (c: ParentChild): PageLink => ({ href: `${childPath(c.id)}#documents`, title: `${firstName(c.name)}'s documents` }),
  leave: (c: ParentChild): PageLink => ({ href: `${childPath(c.id)}#leave`, title: `${firstName(c.name)}'s leave` }),
  notice: (n: Pick<FamilyNotice, "id" | "title">): PageLink => ({ href: `${NOTICES_PATH}/${encodeURIComponent(n.id)}`, title: `Notice: ${cut(n.title, 50)}` }),
  notices: { href: NOTICES_PATH, title: "Open Notices" } satisfies PageLink,
  calendar: { href: SCHOOL_CALENDAR_PATH, title: "Open the school calendar" } satisfies PageLink,
  /** The family's own calendar on the week of a day, where Join and "can't come" are. */
  myCalendar: (on: string): PageLink => ({ href: `${CALENDAR_PATH}?on=${on}`, title: "Open your calendar" }),
  guide: { href: GUIDE_PATH, title: "Welcome guide" } satisfies PageLink,
  notes: { href: MEMORY_PATH, title: "Open My memory" } satisfies PageLink,
};

/** The most notices one read puts a button under the answer for. */
export const NOTICE_BUTTONS = 3;

// ─── The tools ──────────────────────────────────────────────────────────────

/** The longest stretch of attendance one read covers: a school year. */
export const ATTENDANCE_SPAN = 366;
/** The most leaves one read lists, the newest first. */
export const LEAVES_SHOWN = 20;
/** The most days away one read lists by date. */
export const DAYS_AWAY_SHOWN = 60;
/** The newest shared tests one read lists. */
export const TESTS_SHOWN = 30;
/** The newest notices one read lists. */
export const NOTICES_SHOWN = 20;
/** How much of a notice's or the guide's words one read hands back. */
const TEXT_SHOWN = 1500;
/** The longest stretch of the calendar one read covers: about two months. */
export const CALENDAR_SPAN = 62;

const cut = (text: string, n = TEXT_SHOWN) => (text.length <= n ? text : `${text.slice(0, n - 1).trimEnd()}…`);

/**
 * Whether a test's subject is the one the parent named, as parents name them:
 * "maths" or "math" for Mathematics, "eng" for English, or the whole name.
 */
export function subjectFits(subject: string, asked: string): boolean {
  const s = subject.trim().toLowerCase();
  const a = asked.trim().toLowerCase();
  if (a.length === 0) return true;
  return s.includes(a) || a.includes(s) || (a.length >= 3 && s.startsWith(a.replace(/s$/, "")));
}

/** A notice's state for the family, and which of their presses it waits for, if any. */
export function noticeState(n: FamilyNotice, today: string): { state: string; waitsFor: "Done" | "Reply" | null } {
  const copy = PARENT_NOTICE_COPY.page;
  const withdrawnOn = n.withdrawnAt ? momentDay(n.withdrawnAt) : null;
  if (withdrawnOn) return { state: `Withdrawn by ${n.withdrawnByName ?? n.senderName} on ${withdrawnOn}; its text is no longer shown`, waitsFor: null };
  // Closed by its sender after its deadline (should-have a46): what the family
  // already did still shows, and otherwise it needs nothing more from them.
  const closed = n.closedAt
    ? { state: `Closed by ${n.closedByName ?? n.senderName} on ${momentDay(n.closedAt)}; it no longer needs anything from your family`, waitsFor: null }
    : null;
  if (n.asksReply) {
    if (n.reply) return { state: `Your family replied on ${momentDay(n.reply.at)}`, waitsFor: null };
    if (closed) return closed;
    if (repliesOpen(n, today)) return { state: `Waiting for your family's reply; replies close on ${dayInWords(n.repliesCloseOn!)}`, waitsFor: "Reply" };
    return { state: n.repliesCloseOn ? `Replies closed on ${dayInWords(n.repliesCloseOn)}` : "Replies are closed", waitsFor: null };
  }
  if (n.level === "information") return { state: copy.levels.information, waitsFor: null };
  // With no deadline there is nothing to press: it leaves this parent's own list when they clear it.
  if (leavesByClear(n)) {
    if (n.cleared) return { state: "You cleared it from your own list", waitsFor: null };
    if (needsFamily(n, today)) return { state: "In your Waiting for you until you clear it; it has no deadline and nothing to press on its page", waitsFor: null };
    return { state: copy.levels[n.level], waitsFor: null };
  }
  if (n.doneAt) return { state: `Done on ${momentDay(n.doneAt)}`, waitsFor: null };
  if (closed) return closed;
  // The state in plain words, never by the button's name (#730): the button
  // is named only in theirPress, which tells the parent what to press.
  if (!needsFamily(n, today)) return { state: copy.levels[n.level], waitsFor: null };
  return { state: "Your family has not marked it done yet", waitsFor: "Done" };
}

export function parentTools(
  ctx: ParentToolContext,
  reads: ParentReads = REAL_PARENT_READS,
  requestReads: FamilyRequestReads = REAL_FAMILY_REQUEST_READS,
  keptReads: KeptReads = REAL_KEPT_READS,
  ruleReads: ParentRuleReads = REAL_PARENT_RULE_READS,
  clubReads: ParentClubReads = REAL_PARENT_CLUB_READS,
): AnyRahatTool[] {
  /** The child the model named, or the output that asks which. */
  async function child(asked: string | null): Promise<Found> {
    return findChild(await ctx.children(), asked);
  }

  const details: RahatTool<{ child: string | null }> = {
    name: "child_details",
    does: "read",
    description:
      "One of the parent's children's details as the school recorded them and the child's page shows them: admission number, date of birth, the father's and mother's names, and the Section this session.",
    input: z.object({ child: CHILD }),
    async run(input) {
      const found = await child(input.child);
      if (!("child" in found)) return found;
      const c = found.child;
      const facts = await reads.details(ctx.db, c.id);
      if (!facts) return { output: { notFound: `${c.name}'s details are not open to this parent.` }, line: "Details not open" };
      return {
        output: {
          child: c.name,
          section: c.section ?? "No Section this session",
          admissionNumber: facts.admissionNo ?? "Not recorded",
          dateOfBirth: facts.dateOfBirth ? dayInWords(facts.dateOfBirth) : "Not recorded",
          fatherName: facts.fatherName ?? "Not recorded",
          motherName: facts.motherName ?? "Not recorded",
          onTheirPage: ON_PAGE.details(c.name),
        },
        line: `${c.name}'s details`,
        links: [BUTTON.page(c)],
      };
    },
  };

  const attendance: RahatTool<{ child: string | null; from: string | null; to: string | null }> = {
    name: "child_attendance",
    does: "read",
    description: `One of the parent's children's attendance, as their page's register shows it: one day ("Was Aarav in school today?") or a stretch of up to ${ATTENDANCE_SPAN} days, with the days in school, absent and on leave, and the dates away. Leave both dates null for the school year so far.`,
    input: z.object({
      child: CHILD,
      from: DATE.nullable().describe("The first day, YYYY-MM-DD; null for the start of the school year"),
      to: DATE.nullable().describe("The last day, YYYY-MM-DD; null for today"),
    }),
    async run(input) {
      const found = await child(input.child);
      if (!("child" in found)) return found;
      const c = found.child;
      const years = await reads.attendance(ctx.db, c.id);
      const to = input.to ?? ctx.today;
      let from = input.from;
      if (from === null) {
        // The school year so far: from the first mark of the newest year
        // marked on or before the last day (each year's days come newest first).
        const days = years.find((y) => y.days.some((d) => d.day <= to))?.days ?? [];
        from = days.length > 0 ? days[days.length - 1].day : to;
      }
      if (to < from) return { output: { notRead: "The second date comes before the first." }, line: "Dates the wrong way round" };
      if (daysBetween(from, to) + 1 > ATTENDANCE_SPAN) return { output: { notRead: `Ask for at most ${ATTENDANCE_SPAN} days at a time.` }, line: "Too many days" };

      const days = years.flatMap((y) => y.days).filter((d) => d.day >= from && d.day <= to);
      if (from === to) {
        const mark = days[0]?.status ?? null;
        return {
          output: { child: c.name, date: dayInWords(from), attendance: statusLabel(mark), ...(mark === null ? { note: "Not marked: a holiday, a day not reached yet, or one the teacher has not marked." } : {}), onTheirPage: ON_PAGE.register(c.name) },
          line: `${c.name} on ${from}: ${statusLabel(mark)}`,
          links: [BUTTON.register(c)],
        };
      }
      const count = (s: AttendanceDay["status"]) => days.filter((d) => d.status === s).length;
      const away = days.filter((d) => d.status !== "present").sort((a, b) => a.day.localeCompare(b.day));
      return {
        output: {
          child: c.name,
          from: dayInWords(from),
          to: dayInWords(to),
          daysMarked: days.length,
          inSchool: count("present"),
          absent: count("absent"),
          approvedLeave: count("approved_leave"),
          medicalLeave: count("medical_leave"),
          daysAway: away.slice(0, DAYS_AWAY_SHOWN).map((d) => ({ date: dayInWords(d.day), attendance: statusLabel(d.status) })),
          ...(away.length > DAYS_AWAY_SHOWN ? { note: `Only the first ${DAYS_AWAY_SHOWN} days away are listed.` } : {}),
          onTheirPage: ON_PAGE.register(c.name),
        },
        line: `${c.name}: ${days.length} days marked, ${away.length} away`,
        links: [BUTTON.register(c)],
      };
    },
  };

  const results: RahatTool<{ child: string | null; subject: string | null }> = {
    name: "child_results",
    does: "read",
    description: `One of the parent's children's results: every test the school has shared with the family, the newest first (at most ${TESTS_SHOWN}), with the mark out of the full marks, the class average once five children have a mark, the subject and the day. Name a subject to read only its tests.`,
    input: z.object({ child: CHILD, subject: z.string().max(80).nullable().describe("A subject, such as Mathematics; null for every subject") }),
    async run(input) {
      const found = await child(input.child);
      if (!("child" in found)) return found;
      const c = found.child;
      const all = await reads.results(ctx.db, c.id);
      if (all.length === 0) {
        return { output: { child: c.name, tests: [], note: `The school has not shared any of ${c.name}'s results yet. Each test reaches the family once the teacher shares it.` }, line: "Nothing shared yet", links: [BUTTON.results(c)] };
      }
      const subjects = [...new Set(all.map((t) => t.subject))].sort();
      const tests = input.subject ? all.filter((t) => subjectFits(t.subject, input.subject!)) : all;
      if (tests.length === 0) return { output: { child: c.name, notFound: `No shared test of ${c.name}'s in "${input.subject}".`, subjects }, line: "No such subject" };
      return {
        output: {
          child: c.name,
          shared: tests.length,
          tests: tests.slice(0, TESTS_SHOWN).map((t) => ({
            test: t.name,
            subject: t.subject,
            ...(t.component ? { part: t.component } : {}),
            on: t.conductedOn ? dayInWords(t.conductedOn) : null,
            mark: t.absent || t.obtainedMarks === null ? "Absent" : `${formatMarks(t.obtainedMarks)} out of ${formatMarks(t.maxMarks)} (${percentOf(t.obtainedMarks, t.maxMarks)}%)`,
            classAverage: t.classAverage === null ? "Shown once five children have a mark" : `${formatMarks(t.classAverage)} out of ${formatMarks(t.maxMarks)}`,
            session: t.session,
            ...(t.term ? { term: t.term } : {}),
            ...(t.correctedAt ? { corrected: `The teacher corrected this mark on ${momentDay(t.correctedAt)}` } : {}),
          })),
          ...(tests.length > TESTS_SHOWN ? { note: `Only the newest ${TESTS_SHOWN} are listed.` } : {}),
          subjects,
          onTheirPage: ON_PAGE.results(c.name),
        },
        line: `${c.name}: ${tests.length} shared ${tests.length === 1 ? "test" : "tests"}`,
        links: [BUTTON.results(c)],
      };
    },
  };

  const remarks: RahatTool<{ child: string | null }> = {
    name: "child_remarks",
    does: "read",
    description: "One of the parent's children's remarks: what the teachers wrote about the child, as a whole and subject by subject, shared with the family after each parent-teacher meeting, the newest meeting first, with each teacher's name and the day they wrote it.",
    input: z.object({ child: CHILD }),
    async run(input) {
      const found = await child(input.child);
      if (!("child" in found)) return found;
      const c = found.child;
      const meetings = await reads.remarks(ctx.db, c.id);
      if (meetings.length === 0) {
        return { output: { child: c.name, meetings: [], note: `No remarks about ${c.name} have been shared yet. The Class teacher shares them after a parent-teacher meeting.` }, line: "Nothing shared yet", links: [BUTTON.remarks(c)] };
      }
      return {
        output: {
          child: c.name,
          meetings: meetings.map((m) => ({
            sharedOn: momentDay(m.sharedAt),
            remarks: m.remarks.map((r) => ({ about: r.subject ?? `${c.name} as a whole`, by: r.writtenBy, writtenOn: momentDay(r.writtenAt), words: cut(r.body) })),
          })),
          onTheirPage: ON_PAGE.remarks(c.name),
        },
        line: `${c.name}: ${meetings.length} ${meetings.length === 1 ? "meeting's" : "meetings'"} remarks`,
        links: [BUTTON.remarks(c)],
      };
    },
  };

  const documents: RahatTool<{ child: string | null }> = {
    name: "child_documents",
    does: "read",
    description: "One of the parent's children's documents the school issued and showed the family (report cards, certificates, letters), the newest first, each with its number and the day it was issued; a corrected one says which copy replaced it, and a fee certificate for income tax says when it is no longer valid.",
    input: z.object({ child: CHILD }),
    async run(input) {
      const found = await child(input.child);
      if (!("child" in found)) return found;
      const c = found.child;
      const docs = await reads.documents(ctx.db, c.id);
      if (docs.length === 0) {
        return { output: { child: c.name, documents: [], note: `The school has not shown the family any of ${c.name}'s documents yet.` }, line: "Nothing shown yet", links: [BUTTON.documents(c)] };
      }
      return {
        output: {
          child: c.name,
          documents: docs.map((d) => ({
            title: d.title,
            number: d.number,
            issuedOn: dayInWords(d.issuedOn),
            ...(d.term ? { term: d.term } : {}),
            ...(d.replacedBy ? { replacedBy: d.replacedBy } : {}),
            ...(d.replaces ? { corrects: d.replaces } : {}),
            // One already replaced only names the newer one, as Documents does (correctionLine()).
            ...(d.stands || d.replacedBy ? {} : { note: "No longer valid: a payment it counted was returned or cancelled. The parent gets a new one from Fees." }),
          })),
          onTheirPage: ON_PAGE.documents(c.name),
        },
        line: `${c.name}: ${docs.length} ${docs.length === 1 ? "document" : "documents"}`,
        links: [BUTTON.documents(c)],
      };
    },
  };

  const leave: RahatTool<{ child: string | null }> = {
    name: "child_leave",
    does: "read",
    description:
      'The leave the school holds for one of the parent\'s children, as the child\'s page lists it under Leave: each time the family told the school that the child will be away, ahead of the day or on the day itself (or the school recorded it for a parent who phoned), the newest first, with the days, the reason (or "Reason not given yet" for a leave told on its first day whose reason is still to come), the family\'s own words, who told the school and when, and whether it is coming up, on now, over or taken back (the newest are listed first; a leave still waiting for its reason is listed even when older). Read it for "Did the school get my note about Aarav?" or "Does the school know Aarav is away on Friday?". Nobody approves a child\'s leave: once it is listed here, the school has it. Telling the school of a leave, giving a reason later and taking one back are the parent\'s own presses on the child\'s page. A reason sent after the child was marked absent is a message to the Class teacher instead: family_messages reads those.',
    input: z.object({ child: CHILD }),
    async run(input) {
      const found = await child(input.child);
      if (!("child" in found)) return found;
      const c = found.child;
      const leaves = await reads.leaves(ctx.db, c.id);
      if (leaves.length === 0) {
        return {
          output: { child: c.name, leaves: [], note: `The school holds no leave for ${c.name}: nothing has been told yet. A parent tells the school on ${ON_PAGE.leave(c.name)}.` },
          line: "No leave told",
          links: [BUTTON.leave(c)],
        };
      }
      const W = CHILD_LEAVE_WORDS;
      // The newest, and beside them every leave still waiting for its reason, so an older one is never left out of the reminder (#972).
      const newest = leaves.slice(0, LEAVES_SHOWN);
      const shownLeaves = [...newest, ...leaves.slice(LEAVES_SHOWN).filter((l) => waitsForReason(l))];
      return {
        output: {
          child: c.name,
          today: dayInWords(ctx.today),
          leaves: shownLeaves.map((l) => ({
            away: leaveDays(l.startsOn, l.endsOn),
            standing: W.standing[leaveStanding(l, ctx.today)],
            reason: reasonWords(l.reason),
            ...(l.note ? { familysWords: cut(l.note) } : {}),
            ...(l.reasonGivenAt ? { reasonGivenBy: reasonGivenBy(l, "family"), reasonGivenOn: momentDay(l.reasonGivenAt) } : {}),
            ...(l.reasonNote ? { wordsWithTheReason: cut(l.reasonNote) } : {}),
            ...(waitsForReason(l) ? { waitingFor: `The school is waiting for the reason; the parent gives it with "${W.giveReason}" on ${ON_PAGE.leave(c.name)}.` } : {}),
            toldBy: l.source === "family" ? (l.toldByMe ? "This parent" : l.toldByName) : W.recordedBySchool(l.toldByName),
            toldOn: momentDay(l.toldAt),
            ...(l.withdrawnAt ? { takenBackBy: takenBackBy(l, "family"), takenBackOn: momentDay(l.withdrawnAt) } : {}),
            ...(l.endsOnWas && l.shortenedAt ? { backSooner: `First told to ${dayInWords(l.endsOnWas)}; ${takenBackBy(l, "family")} said on ${momentDay(l.shortenedAt)} that ${firstName(c.name)} is back` } : {}),
          })),
          ...(leaves.length > shownLeaves.length ? { note: `Only the newest ${LEAVES_SHOWN} and those still waiting for their reason are listed.` } : {}),
          onTheirPage: ON_PAGE.leave(c.name),
        },
        line: `${c.name}: ${leaves.length} ${leaves.length === 1 ? "leave" : "leaves"} told`,
        links: [BUTTON.leave(c)],
      };
    },
  };

  const notices: RahatTool<{ child: string | null; waiting: boolean }> = {
    name: "family_notices",
    does: "read",
    description: `The notices from the school that reached the parent's children here, the newest first (at most ${NOTICES_SHOWN}): each one's title, words, sender, deadline, whether it is urgent, and whether the family still has to press Done on it, or reply, which only the parent does, on the notice's own page. One with no deadline that asks for no reply has nothing to press; it waits in the parent's own list until they clear it there. With waiting true, only those still waiting for the family, however old.`,
    input: z.object({
      child: CHILD.describe("A child's name to read only their notices; null for every child here"),
      waiting: z.boolean().describe("True for only the notices still waiting for the family"),
    }),
    async run(input) {
      const kids = await ctx.children();
      let only: ParentChild | null = null;
      if (input.child !== null && input.child.trim().length > 0) {
        const found = findChild(kids, input.child);
        if (!("child" in found)) return found;
        only = found.child;
      }
      const all = (await reads.notices(ctx.db, ctx.schoolId, kids)).filter((n) => !only || n.children.some((k) => k.id === only.id));
      const chosen = input.waiting ? all.filter((n) => needsFamily(n, ctx.today)) : all;
      const listed = chosen.slice(0, NOTICES_SHOWN);
      // A button to each notice that waits for the family (for Done, a reply,
      // or to be read), the newest first; with none waiting, the one notice
      // read, or Notices.
      const waiting = listed.filter((n) => needsFamily(n, ctx.today));
      const links =
        waiting.length > 0 ? waiting.slice(0, NOTICE_BUTTONS).map(BUTTON.notice) : listed.length === 1 ? [BUTTON.notice(listed[0])] : [BUTTON.notices];
      const shown = listed.map((n) => {
        const { state, waitsFor } = noticeState(n, ctx.today);
        return {
          title: n.title,
          words: n.body === null ? null : cut(n.body),
          from: n.senderName,
          to: n.audienceLabel,
          for: n.children.map((k) => k.name),
          sentOn: momentDay(n.sentAt),
          ...(n.dueOn ? { deadline: dayInWords(n.dueOn) } : {}),
          urgent: n.level === "urgent",
          state,
          ...(waitsFor ? { theirPress: `${waitsFor === "Reply" ? "Reply" : `Press ${waitsFor}`} on the notice's own page under Notices${waiting.indexOf(n) < NOTICE_BUTTONS ? "; a button under your answer opens it" : ""}` } : {}),
        };
      });
      return {
        output: {
          notices: shown,
          ...(chosen.length > NOTICES_SHOWN ? { note: `Only the newest ${NOTICES_SHOWN} are listed.` } : {}),
          ...(chosen.length === 0 ? { note: input.waiting ? "Nothing is waiting for the family." : "No notice has reached the family here yet." } : {}),
          onTheirPage: ON_PAGE.notices,
        },
        line: `${chosen.length} ${input.waiting ? "waiting " : ""}${chosen.length === 1 ? "notice" : "notices"}`,
        links,
      };
    },
  };

  const calendar: RahatTool<{ from: string; to: string }> = {
    name: "family_calendar",
    does: "read",
    description: `The school calendar for the parent's children here between two dates, at most ${CALENDAR_SPAN} days apart: holidays and breaks, exam weeks, PTMs and events, with which child each is for and, for a PTM where the school gives times by roll number, each child's time, and the days the school is closed for them, with why; and the meetings and classes a member of staff invited the children to on those days (an online class such as an Olympiad class, a meeting with a teacher), with the times, the joining link's service, the room, who set each up, which child it is for, a day cancelled, and a day the family said a child can't come. Sundays are closed and not listed.`,
    input: z.object({ from: DATE, to: DATE }),
    async run({ from, to }) {
      if (to < from) return { output: { notRead: "The second date comes before the first." }, line: "Dates the wrong way round" };
      if (daysBetween(from, to) > CALENDAR_SPAN) return { output: { notRead: `Ask for at most ${CALENDAR_SPAN} days at a time.` }, line: "Too many days" };
      const kids = await ctx.children();
      const [places, meetings] = await Promise.all([Promise.all(kids.map((k) => reads.places(ctx.db, k.id))), reads.meetings(ctx.db, ctx.schoolId, kids)]);

      const entries = new Map<string, { kind: string; name: string; from: string; to: string; for: string[]; times?: string[] }>();
      kids.forEach((k, i) => {
        for (const place of places[i]) {
          for (const d of place.calendar.days) {
            if (d.endsOn < from || d.startsOn > to || d.endsOn < place.from || d.startsOn > place.to) continue;
            const known = entries.get(d.id) ?? { kind: KIND_LABEL[d.kind], name: d.name, from: d.startsOn, to: d.endsOn, for: [] };
            entries.set(d.id, known);
            if (known.for.includes(k.name)) continue;
            known.for.push(k.name);
            // A PTM's time by the roll number of the child's Section that day, as the family's School calendar shows it.
            if (d.kind === "ptm" && place.ptm) known.times = [...(known.times ?? []), PTM_WORDS.familyLine(k.name, ptmSlot(place.ptm.rollNo, place.ptm.times))];
          }
        }
      });

      const closed: { date: string; why: string; for: string[] }[] = [];
      const dates: string[] = [];
      const notSetUp = new Set<string>();
      for (let d = from; d <= to; d = addDays(d, 1)) {
        dates.push(d);
        const here = new Map<string, string[]>();
        kids.forEach((k, i) => {
          if (!placeOn(places[i], d)) return;
          const answer = childDay(places[i], d)!;
          if (answer.why === "no_calendar") notSetUp.add(d);
          const why = closedWhy(answer);
          // Sundays are left out, also where the calendar is not set up: there a closed day is a Sunday.
          if (why && answer.why !== "sunday" && answer.why !== "no_calendar") here.set(why, [...(here.get(why) ?? []), k.name]);
        });
        for (const [why, names] of here) closed.push({ date: dayInWords(d), why, for: names });
      }
      const note = notSetUpNote(dates, notSetUp);
      const listed = [...entries.values()]
        .sort((a, b) => a.from.localeCompare(b.from) || a.name.localeCompare(b.name))
        .map((e) => ({ ...e, from: dayInWords(e.from), to: dayInWords(e.to) }));
      // Each day a meeting falls on, as the family's My calendar shows it (lib/my-calendar/family.ts).
      const held = meetings
        .flatMap((m) =>
          meetingDays(m, from, to).map((day) => {
            const cancelled = dayCancelled(m, day);
            const cant = m.children.filter((c) => c.cantCome.includes(day)).map((c) => c.name);
            return {
              day,
              at: m.startsAt,
              said: {
                date: dayInWords(day),
                meeting: m.title,
                times: timesWords(m.startsAt, m.minutes),
                for: joinNames(m.children.map((c) => c.name)),
                setUpBy: m.organiserName,
                repeats: repeatWords(m),
                ...(m.link ? { join: joinWords(m.link) } : {}),
                ...(m.place ? { place: m.place } : {}),
                ...(m.note ? { note: m.note } : {}),
                ...(cancelled ? { cancelled: cancelled === "day" ? "this day only" : "all of it" } : {}),
                ...(cant.length > 0 ? { familySaidCantCome: joinNames(cant) } : {}),
              },
            };
          }),
        )
        .sort((a, b) => a.day.localeCompare(b.day) || a.at.localeCompare(b.at));
      return {
        output: {
          from: dayInWords(from),
          to: dayInWords(to),
          entries: listed,
          closedDays: closed,
          ...(held.length > 0 ? { meetings: held.map((h) => h.said) } : {}),
          ...(note ? { note } : {}),
          onTheirPage: ON_PAGE.calendar,
        },
        line: `${listed.length} on the calendar, ${closed.length} closed${held.length > 0 ? `, ${held.length} ${held.length === 1 ? "meeting" : "meetings"}` : ""}`,
        links: held.length > 0 ? [BUTTON.myCalendar(held[0]!.day), BUTTON.calendar] : [BUTTON.calendar],
      };
    },
  };

  const guide: RahatTool<Record<string, never>> = {
    name: "welcome_guide",
    does: "read",
    description: "The school's welcome guide for families: school timings, the first day, the uniform and whom to contact; and for each of the parent's children here, their Class, Section and Class teacher, and whether the book list is on the Welcome guide page.",
    input: z.object({}),
    async run() {
      const [kids, facts] = await Promise.all([ctx.children(), reads.guide(ctx.db, ctx.schoolId)]);
      const name = new Map(kids.map((k) => [k.id, k.name]));
      const children = (facts?.children ?? [])
        .filter((c) => name.has(c.id))
        .map((c) => ({
          child: name.get(c.id)!,
          class: c.className ?? "Not placed this session",
          section: c.section ?? "Not placed this session",
          classTeacher: c.classTeacher ?? "Not named yet",
          bookList: c.bookList ? "On the Welcome guide page" : "Not uploaded yet",
        }));
      if (!facts?.text) return { output: { guide: null, note: "The school has not written its welcome guide yet.", children, onTheirPage: ON_PAGE.guide }, line: "No guide yet", links: [BUTTON.guide] };
      const { timings, firstDay, uniform, contacts, updatedAt } = facts.text;
      return {
        output: {
          guide: { timings: cut(timings), firstDay: cut(firstDay), uniform: cut(uniform), contacts: cut(contacts), updatedOn: momentDay(updatedAt) },
          children,
          onTheirPage: ON_PAGE.guide,
        },
        line: "The welcome guide",
        links: [BUTTON.guide],
      };
    },
  };

  const notes: RahatTool<{ child: string | null }> = {
    name: "my_notes",
    does: "read",
    description: "The parent's own diary at this school, which only they read (My memory): their notes, about one of their children or none, and their preferences, the newest first, with the day each is about and whether it is no longer true.",
    input: z.object({ child: CHILD.describe("A child's name to read only the notes about them; null for every note") }),
    async run(input) {
      let only: ParentChild | null = null;
      if (input.child !== null && input.child.trim().length > 0) {
        const found = await child(input.child);
        if (!("child" in found)) return found;
        only = found.child;
      }
      const rows = (await reads.notes(ctx.db, ctx.schoolId)).filter((r) => !only || r.childId === only.id);
      return {
        output: {
          notes: rows.map((r) => ({
            words: cut(r.body),
            kind: r.kind === "preference" ? "A preference" : "A note",
            about: r.childMasked ? "A child no longer linked to the parent" : (r.childName ?? "No child"),
            aboutOn: dayInWords(r.aboutOn),
            ...(r.closedFrom ? { noLongerTrueFrom: dayInWords(r.closedFrom) } : {}),
          })),
          ...(rows.length === 0 ? { note: "Nothing noted yet." } : {}),
          onTheirPage: ON_PAGE.notes,
        },
        line: `${rows.length} ${rows.length === 1 ? "note" : "notes"}`,
        links: [BUTTON.notes],
      };
    },
  };

  const addNote: RahatTool<{ words: string; kind: "note" | "preference"; child: string | null }> = {
    name: PARENT_DIARY_TOOL,
    does: "draft",
    description:
      "Proposes an entry in the parent's own diary at this school (My memory), which only they read: a note (\"Aarav's fees are due on Friday, 13 November 2026\") or something they prefer (\"Call me after 5 pm\"), about one of their children or none. Use it when they ask Rahat to note something down or to remember something. A parent's diary keeps notes, not reminders: a note with a day in it stays a note, and nobody reminds them on that day, so say so when they ask to be reminded. A note keeps no day of its own, so write a day the parent named into its words as its date. It writes nothing: the parent sees a card and presses Approve, Edit or Decline. Write the words short, as the parent would write them.",
    input: z.object({
      words: z.string().min(1).max(500).describe("What to write in the diary, in the parent's own voice"),
      kind: z.enum(["note", "preference"]).describe("preference for something the parent prefers or wants done a certain way; note for anything else"),
      child: CHILD.describe("The child it is about, as the parent named them; null when it is about none of them"),
    }),
    async run(input) {
      let about: ParentChild | null = null;
      if (input.child !== null && input.child.trim().length > 0) {
        const found = await child(input.child);
        if (!("child" in found)) return found;
        about = found.child;
      }
      const note = ParentNote.safeParse({ words: input.words, kind: input.kind, child: about ? { id: about.id, name: about.name } : null });
      if (!note.success) return { output: { notProposed: "Give the words to write, and whether it is a note or a preference." }, line: "Nothing to propose" };
      return {
        output: { waiting: CARD_WAITING },
        line: "Card waiting: add to diary",
        card: { tool: PARENT_DIARY_TOOL, title: parentDiaryChange.title, proposal: note.data, cannotUndo: false },
      };
    },
  };

  return [addNote, details, attendance, calendar, documents, leave, notices, guide, notes, remarks, results, ...parentMessageTools(ctx, requestReads), ...parentKeptTools(ctx, keptReads), ...parentRuleTools(ctx, ruleReads), ...parentClubTools(ctx, clubReads)].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}
