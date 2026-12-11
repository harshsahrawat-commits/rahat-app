import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CalendarDay, DatedCalendar } from "@/lib/calendar/days";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import type { StaffActor } from "@/lib/school/staff-actor";
import { DEFAULT_TERMS } from "@/lib/terms";

/**
 * The parts of a Section's page in Classes beyond today (Harsh, 3 November
 * 2026): attendance this term, who teaches the Section, the notices its
 * families were sent and what is coming up for its Class, with the database
 * mocked. Which rows come back is the
 * database's, proven in the tenant-isolation suite.
 */

vi.mock("../calendar-reads", () => ({ schoolCalendars: vi.fn() }));

import { classesWords } from "./copy";
import type { SectionView } from "./read";
import {
  analysisScope,
  askedTerm,
  byMonth,
  comingUpFor,
  lowestFirst,
  readSectionNotices,
  readSectionTeachers,
  readSessionStart,
  readSessionTerms,
  readTermAttendance,
  sectionNoticesOf,
  teachersOf,
  termAttendanceOf,
  termToShow,
  type Term,
} from "./section-parts";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const SESSION = "cccccccc-0000-4000-8000-000000000001";
const CLASS4 = "dddddddd-0000-4000-8000-000000000004";
const CLASS5 = "dddddddd-0000-4000-8000-000000000005";
const S4A = "bbbbbbbb-0000-4000-8000-000000000001";
const TODAY = "2026-11-03";

const TERM1: Term = { id: "t1", name: "Term I", startsOn: "2026-04-01", endsOn: "2026-09-30" };
const TERM2: Term = { id: "t2", name: "Term II", startsOn: "2026-10-01", endsOn: "2027-03-31" };
const TERM3: Term = { id: "t3", name: "Term III", startsOn: "2027-01-01", endsOn: "2027-03-31" };

function actor(responses: MockResponses) {
  const supabase = createMockSupabase({ user: { id: "x" }, responses });
  return {
    actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "s", role: "principal", fullName: "Meera Iyer", codes: [] } as unknown as StaffActor,
    supabase,
  };
}

const children = [
  { studentId: "c2", name: "Aarav Test", rollNo: "2", status: null },
  { studentId: "c3", name: "Diya Kapoor", rollNo: "3", status: null },
  { studentId: "c10", name: "Kabir Shah", rollNo: "10", status: null },
];
const view: SectionView = {
  id: S4A,
  label: "4-A",
  classId: CLASS4,
  className: "Class 4",
  sessionId: SESSION,
  classTeachers: ["Anita Rao"],
  openToday: true,
  children,
  counts: { present: 0, absent: 0, onLeave: 0, notMarked: 3, total: 3 },
  takenBy: [],
};

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("termToShow", () => {
  it("shows the term today falls in, or one asked for that has begun", () => {
    expect(termToShow([TERM2, TERM1], TODAY, null)).toEqual({ term: TERM2, begun: [TERM1, TERM2], next: null });
    expect(termToShow([TERM1, TERM2], TODAY, "t1").term).toBe(TERM1);
    // A term not begun yet, or a stranger's id, falls back to today's.
    expect(termToShow([TERM1, { ...TERM2, endsOn: "2026-12-31" }, TERM3], TODAY, "t3").term?.id).toBe("t2");
    expect(termToShow([TERM1, TERM2], TODAY, "nope").term).toBe(TERM2);
  });

  it("shows the term just over between two terms, and none before the first begins", () => {
    const gap = [TERM1, { ...TERM2, startsOn: "2026-11-10" }];
    expect(termToShow(gap, TODAY, null).term).toBe(TERM1);
    expect(termToShow([TERM1], "2026-03-20", null)).toEqual({ term: null, begun: [], next: TERM1 });
    expect(termToShow([], TODAY, null)).toEqual({ term: null, begun: [], next: null });
  });
});

describe("termAttendanceOf", () => {
  it("folds each child's term to one answer a day, a leave a day not present, as the report card counts it", () => {
    const rows = [
      { student_id: "c2", day: "2026-10-01", status: "present" },
      { student_id: "c2", day: "2026-10-02", status: "present" },
      { student_id: "c2", day: "2026-10-03", status: "absent" },
      { student_id: "c2", day: "2026-10-04", status: "medical_leave" },
      // Two marks one day: present in either is present.
      { student_id: "c3", day: "2026-10-01", status: "absent" },
      { student_id: "c3", day: "2026-10-01", status: "present" },
      { student_id: "c3", day: "2026-10-02", status: "absent" },
      // A mark for a child not placed here today counts for nobody.
      { student_id: "c99", day: "2026-10-05", status: "present" },
    ];
    expect(termAttendanceOf(children, rows)).toEqual({
      children: [
        { studentId: "c2", name: "Aarav Test", rollNo: "2", days: 4, present: 2, absent: 1, leave: 1, percent: 50 },
        { studentId: "c3", name: "Diya Kapoor", rollNo: "3", days: 2, present: 1, absent: 1, leave: 0, percent: 50 },
        { studentId: "c10", name: "Kabir Shah", rollNo: "10", days: 0, present: 0, absent: 0, leave: 0, percent: null },
      ],
      days: 4,
      percent: 50,
    });
    expect(termAttendanceOf(children, []).percent).toBeNull();
  });

  it("orders lowest attendance first, a child with no marked day last", () => {
    const counted = termAttendanceOf(children, [
      { student_id: "c2", day: "2026-10-01", status: "present" },
      { student_id: "c3", day: "2026-10-01", status: "absent" },
    ]).children;
    expect(lowestFirst(counted).map((c) => c.studentId)).toEqual(["c3", "c2", "c10"]);
  });
});

describe("readTermAttendance", () => {
  it("counts the children's marks from the term's first day to today, wherever the register was taken", async () => {
    const { actor: a, supabase } = actor({
      "session_terms.select": { data: [{ id: "t1", name: "Term I", starts_on: "2026-04-01", ends_on: "2026-09-30" }, { id: "t2", name: "Term II", starts_on: "2026-10-01", ends_on: "2027-03-31" }] },
      "attendance.select": { data: [{ id: "a1", student_id: "c2", day: "2026-10-01", status: "present" }] },
    });
    const t = await readTermAttendance(a, view, TODAY, null);
    expect(t).toMatchObject({ term: TERM2, until: TODAY, days: 1, percent: 100 });
    expect(t.terms.map((x) => x.id)).toEqual(["t1", "t2"]);
    const calls = supabase.callsFor("attendance");
    expect(calls.some((c) => c.method === "gte" && c.args[0] === "day" && c.args[1] === "2026-10-01")).toBe(true);
    expect(calls.some((c) => c.method === "lte" && c.args[0] === "day" && c.args[1] === TODAY)).toBe(true);
    expect(calls.some((c) => c.method === "eq" && c.args[0] === "section_id")).toBe(false);
    expect(supabase.callsFor("session_terms").some((c) => c.method === "eq" && c.args[0] === "session_id" && c.args[1] === SESSION)).toBe(true);
  });

  it("counts a term that is over to its last day, reads nothing before a term begins, and throws when a read fails", async () => {
    const over = actor({
      "session_terms.select": { data: [{ id: "t1", name: "Term I", starts_on: "2026-04-01", ends_on: "2026-09-30" }] },
      "attendance.select": { data: [] },
    });
    expect((await readTermAttendance(over.actor, view, TODAY, null)).until).toBe("2026-09-30");
    const early = actor({ "session_terms.select": { data: [{ id: "t3", name: "Term III", starts_on: "2027-01-01", ends_on: "2027-03-31" }] } });
    expect(await readTermAttendance(early.actor, view, TODAY, null)).toMatchObject({ term: null, next: TERM3, until: null, percent: null });
    expect(early.supabase.callsFor("attendance")).toEqual([]);
    const broken = actor({
      "session_terms.select": { data: [{ id: "t2", name: "Term II", starts_on: "2026-10-01", ends_on: "2027-03-31" }] },
      "attendance.select": { data: null, error: { message: "boom" } },
    });
    await expect(readTermAttendance(broken.actor, view, TODAY, null)).rejects.toThrow();
  });
});

describe("teachersOf and readSectionTeachers", () => {
  const groups = [
    { id: "g1", kind: "whole_section", name: null, closed_on: null, subjects: { name: "Mathematics" } },
    { id: "g2", kind: "whole_section", name: null, closed_on: null, subjects: { name: "English" } },
    { id: "g3", kind: "custom", name: "Sanskrit, 4-A and 4-B", closed_on: null, subjects: { name: "Sanskrit" } },
    // Closed before today: over, and left out.
    { id: "g4", kind: "whole_section", name: null, closed_on: "2026-10-31", subjects: { name: "Drawing" } },
  ];
  const assignments = [
    { teaching_group_id: "g1", staff_id: "p1", staff: { full_name: "Anita Rao" } },
    { teaching_group_id: "g2", staff_id: "p1", staff: { full_name: "Anita Rao" } },
    { teaching_group_id: "g1", staff_id: "p2", staff: { full_name: "Tarun Mehta" } },
    { teaching_group_id: "g4", staff_id: "p3", staff: { full_name: "Old Teacher" } },
  ];

  it("lists each open subject with whoever teaches it today, a named group under its subject, and counts each teacher once", () => {
    expect(teachersOf(groups, assignments, TODAY)).toEqual({
      subjects: [
        { subject: "English", group: null, teachers: ["Anita Rao"] },
        { subject: "Mathematics", group: null, teachers: ["Anita Rao", "Tarun Mehta"] },
        { subject: "Sanskrit", group: "Sanskrit, 4-A and 4-B", teachers: [] },
      ],
      teachers: 2,
      withoutTeacher: 1,
    });
  });

  it("reads the Section's groups, today's assignments on them and its co-class teacher", async () => {
    const { actor: a, supabase } = actor({
      "teaching_group_sections.select": { data: [{ teaching_group_id: "g1" }, { teaching_group_id: "g2" }, { teaching_group_id: "g1" }] },
      "teaching_groups.select": { data: groups.slice(0, 2) },
      "teaching_assignments.select": { data: assignments.slice(0, 3) },
      "responsibility_assignments.select": { data: [{ valid_from: "2026-04-01", staff: { full_name: "Meera Nair" } }] },
    });
    expect(await readSectionTeachers(a, S4A, TODAY)).toEqual({
      coClassTeachers: ["Meera Nair"],
      subjects: [
        { subject: "English", group: null, teachers: ["Anita Rao"] },
        { subject: "Mathematics", group: null, teachers: ["Anita Rao", "Tarun Mehta"] },
      ],
      teachers: 2,
      withoutTeacher: 0,
    });
    expect(supabase.callsFor("responsibility_assignments").some((c) => c.method === "eq" && c.args[0] === "code" && c.args[1] === "co_class_teacher")).toBe(true);
    expect(supabase.callsFor("teaching_assignments").some((c) => c.method === "lte" && c.args[0] === "valid_from" && c.args[1] === TODAY)).toBe(true);
  });

  it("has nothing to list for a Section no group draws from, and throws when a read fails", async () => {
    const none = actor({ "teaching_group_sections.select": { data: [] }, "responsibility_assignments.select": { data: [] } });
    expect(await readSectionTeachers(none.actor, S4A, TODAY)).toEqual({ coClassTeachers: [], subjects: [], teachers: 0, withoutTeacher: 0 });
    expect(none.supabase.callsFor("teaching_groups")).toEqual([]);
    const broken = actor({ "teaching_group_sections.select": { data: null, error: { message: "boom" } }, "responsibility_assignments.select": { data: [] } });
    await expect(readSectionTeachers(broken.actor, S4A, TODAY)).rejects.toThrow();
  });
});

describe("sectionNoticesOf, byMonth and readSectionNotices", () => {
  const notice = (id: string, sentAt: string, reached: { student_id: string | null; done_at: string | null }[], extra: Record<string, unknown> = {}) => ({
    id,
    title: `Notice ${id}`,
    sender_name: "Anita Rao",
    sent_at: sentAt,
    sent_on: sentAt.slice(0, 10),
    due_on: null,
    audience_label: "Parents of 4-A",
    level: "information",
    notice_recipients: reached,
    ...extra,
  });

  it("counts each notice once, newest first, with the Section's families it reached and how many did it", () => {
    const list = sectionNoticesOf([
      notice("n1", "2026-10-28T05:00:00+00:00", [
        { student_id: "c2", done_at: null },
        { student_id: "c3", done_at: "2026-10-29T05:00:00+00:00" },
      ]),
      notice("n2", "2026-11-02T05:00:00+00:00", [{ student_id: "c2", done_at: null }], { level: "urgent", due_on: "2026-11-14" }),
      // The same notice found again by a second piece of ids, with another child of the Section.
      notice("n1", "2026-10-28T05:00:00+00:00", [{ student_id: "c10", done_at: "2026-10-30T05:00:00+00:00" }]),
    ]);
    expect(list.map((n) => n.id)).toEqual(["n2", "n1"]);
    expect(list[0]).toMatchObject({ urgent: true, dueOn: "2026-11-14", families: 1, done: 0, sentOn: "2026-11-02", audienceLabel: "Parents of 4-A" });
    expect(list[1]).toMatchObject({ urgent: false, families: 3, done: 2, senderName: "Anita Rao" });
  });

  it("groups notices by the month they were sent, newest month first", () => {
    const list = sectionNoticesOf([
      notice("a", "2026-11-02T05:00:00+00:00", [{ student_id: "c2", done_at: null }]),
      notice("b", "2026-11-01T05:00:00+00:00", [{ student_id: "c2", done_at: null }]),
      notice("c", "2026-10-15T05:00:00+00:00", [{ student_id: "c2", done_at: null }]),
    ]);
    expect(byMonth(list).map((m) => [m.month, m.notices.map((n) => n.id)])).toEqual([
      ["November 2026", ["a", "b"]],
      ["October 2026", ["c"]],
    ]);
    expect(byMonth([])).toEqual([]);
  });

  it("reads the notices since a day that reached the Section's children, withdrawn ones left out", async () => {
    const { actor: a, supabase } = actor({
      "notices.select": { data: [notice("n1", "2026-11-02T05:00:00+00:00", [{ student_id: "c2", done_at: null }])] },
    });
    expect((await readSectionNotices(a, view, "2026-11-01")).map((n) => n.id)).toEqual(["n1"]);
    const calls = supabase.callsFor("notices");
    expect(String(calls.find((c) => c.method === "select")?.args[0])).toContain("notice_recipients!inner(student_id, done_at)");
    expect(calls).toContainEqual({ table: "notices", method: "in", args: ["notice_recipients.student_id", ["c2", "c3", "c10"]] });
    expect(calls).toContainEqual({ table: "notices", method: "gte", args: ["sent_on", "2026-11-01"] });
    expect(calls).toContainEqual({ table: "notices", method: "is", args: ["withdrawn_at", null] });
    expect(calls).toContainEqual({ table: "notices", method: "eq", args: ["school_id", SCHOOL] });
  });

  it("reads a Section of more than 50 children in pieces and counts a notice found twice once; nothing to read for no children; throws when a read fails", async () => {
    const many = Array.from({ length: 51 }, (_, i) => ({ studentId: `k${i}`, name: `Child ${i}`, rollNo: String(i + 1), status: null }));
    const { actor: a } = actor({
      "notices.select": (chain) => {
        const piece = chain.find((c) => c.method === "in")?.args[1] as string[];
        return { data: [notice("school", "2026-11-02T05:00:00+00:00", piece.map((id) => ({ student_id: id, done_at: null })), { audience_label: "Parents of the whole school" })] };
      },
    });
    const list = await readSectionNotices(a, { ...view, children: many }, "2026-04-01");
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: "school", families: 51 });
    const none = actor({});
    expect(await readSectionNotices(none.actor, { ...view, children: [] }, "2026-04-01")).toEqual([]);
    expect(none.supabase.callsFor("notices")).toEqual([]);
    const broken = actor({ "notices.select": { data: null, error: { message: "boom" } } });
    await expect(readSectionNotices(broken.actor, view, "2026-04-01")).rejects.toThrow();
  });

  it("reads the session's first day", async () => {
    const { actor: a, supabase } = actor({ "academic_sessions.select": { data: { starts_on: "2026-04-01" } } });
    expect(await readSessionStart(a, SESSION)).toBe("2026-04-01");
    expect(supabase.callsFor("academic_sessions")).toContainEqual({ table: "academic_sessions", method: "eq", args: ["id", SESSION] });
    expect(await readSessionStart(actor({ "academic_sessions.select": { data: null } }).actor, SESSION)).toBeNull();
  });
});

describe("analysisScope, askedTerm and readSessionTerms", () => {
  it("counts the term asked for, else today's, else the whole session when asked or when none has begun", () => {
    expect(analysisScope([TERM1, TERM2], TODAY, null)).toEqual({ term: TERM2, begun: [TERM1, TERM2] });
    expect(analysisScope([TERM1, TERM2], TODAY, "t1").term).toEqual(TERM1);
    expect(analysisScope([TERM1, TERM2], TODAY, "session")).toEqual({ term: null, begun: [TERM1, TERM2] });
    // A term not begun can't be asked for: today's is counted.
    expect(analysisScope([TERM1, TERM2, TERM3], TODAY, "t3").term).toEqual(TERM2);
    expect(analysisScope([TERM3], TODAY, null)).toEqual({ term: null, begun: [] });
    expect(analysisScope([], TODAY, null)).toEqual({ term: null, begun: [] });
  });

  it("takes a term's id or the whole session from the address, and nothing else", () => {
    expect(askedTerm("session")).toBe("session");
    expect(askedTerm(S4A.toUpperCase())).toBe(S4A);
    expect(askedTerm(["session", "x"])).toBe("session");
    expect(askedTerm("Term II")).toBeNull();
    expect(askedTerm(undefined)).toBeNull();
  });

  it("reads the session's terms in order", async () => {
    const { actor: a, supabase } = actor({
      "session_terms.select": { data: [{ id: "t1", name: "Term I", starts_on: "2026-04-01", ends_on: "2026-09-30" }] },
    });
    expect(await readSessionTerms(a, SESSION)).toEqual([TERM1]);
    expect(supabase.callsFor("session_terms")).toContainEqual({ table: "session_terms", method: "eq", args: ["session_id", SESSION] });
    await expect(readSessionTerms(actor({ "session_terms.select": { data: null, error: { message: "boom" } } }).actor, SESSION)).rejects.toThrow();
  });
});

describe("comingUpFor", () => {
  const day = (id: string, startsOn: string, endsOn: string, more: Partial<CalendarDay> = {}): CalendarDay => ({
    id,
    kind: "closed",
    name: id,
    startsOn,
    endsOn,
    wholeSchool: true,
    classLevelIds: [],
    marksDueOn: null,
    createdAt: "2026-04-01T00:00:00Z",
    ...more,
  });
  const calendar = (days: CalendarDay[]): DatedCalendar => ({
    startsOn: "2026-04-01",
    endsOn: "2027-03-31",
    calendar: { saturdays: "all", classSaturdays: new Map(), days },
  });

  it("gives the days for the Class or the whole school in the next 30 days, a break under way included, in the order they start", () => {
    const days = [
      day("Children's Day", "2026-11-14", "2026-11-14", { kind: "event" }),
      day("Diwali break", "2026-11-01", "2026-11-05"),
      day("Class 5 trip", "2026-11-20", "2026-11-20", { wholeSchool: false, classLevelIds: [CLASS5] }),
      day("Class 4 PTM", "2026-11-21", "2026-11-21", { kind: "ptm", wholeSchool: false, classLevelIds: [CLASS4] }),
      day("Over", "2026-10-01", "2026-10-02"),
      day("Too far", "2026-12-04", "2026-12-04"),
    ];
    expect(comingUpFor([calendar(days)], CLASS4, TODAY).map((d) => d.id)).toEqual(["Diwali break", "Children's Day", "Class 4 PTM"]);
    // The 30th day on is still in.
    expect(comingUpFor([calendar([day("Edge", "2026-12-03", "2026-12-03")])], CLASS4, TODAY)).toHaveLength(1);
    expect(comingUpFor([], CLASS4, TODAY)).toEqual([]);
  });
});

describe("the words of the new cards and pages", () => {
  const words = classesWords(DEFAULT_TERMS);

  it("sum up attendance this term", () => {
    // One decimal since Harsh's decision of 8 December 2026 (#1237); it was "94% present".
    expect(words.termLead(TERM2, 94.6)).toBe("94.6% present");
    expect(words.termLine(TERM2, null, 38, TODAY)).toBe("Term II so far · register taken on 38 days");
    expect(words.termLine(TERM1, null, 120, TODAY)).toBe("Term I · register taken on 120 days");
    expect(words.termLead(TERM2, null)).toBe("Not taken yet");
    expect(words.termLead(null, null)).toBe("No term yet");
    expect(words.termLine(null, TERM3, 0, TODAY)).toBe("Term III starts on 1 January 2027");
    expect(words.termLine(null, null, 0, TODAY)).toBe("No terms are set for this session yet");
    expect(words.termTitle("4-A", "Term II")).toBe("Attendance in 4-A, Term II");
    expect(words.termSummary(94.6, 38)).toBe("94.6% present, over the 38 days the register was taken.");
    expect(words.termDates(TERM2, TODAY)).toBe("Term II: 1 October to 3 November 2026, so far.");
    expect(words.termDates(TERM1, "2026-09-30")).toBe("Term I: 1 April to 30 September 2026.");
  });

  it("sum up who teaches the Section and what is coming up", () => {
    expect(words.teachersLead(7)).toBe("7 teachers");
    expect(words.teachersLead(0)).toBe("None set yet");
    expect(words.teachersLine(8, 0)).toBe("8 subjects, each with a teacher");
    expect(words.teachersLine(8, 2)).toBe("8 subjects · 2 without a teacher");
    expect(words.teachersLine(0, 0)).toBe("The admin sets who teaches what in School set-up");
    expect(words.comingUpLead({ name: "Diwali break" })).toBe("Diwali break");
    expect(words.comingUpLine({ datesInWords: "1 to 5 November 2026" }, 2)).toBe("1 to 5 November 2026 · 2 more in 30 days");
    expect(words.comingUpLine({ datesInWords: "14 November 2026" }, 0)).toBe("14 November 2026");
    expect(words.comingUpLead(null)).toBe("Nothing in 30 days");
    expect(words.coClassTeacher(["Meera Nair"])).toBe("Co-class teacher: Meera Nair");
  });

  it("sum up the notices a Section's families were sent", () => {
    expect(words.noticesLead(3)).toBe("3 this month");
    expect(words.noticesLead(0)).toBe("None this month");
    expect(words.noticesLine("Science fair on Friday")).toBe("Latest: Science fair on Friday");
    expect(words.noticesLine(null)).toBe("What its families were told, newest first");
    expect(words.noticesTitle("4-A")).toBe("Notices to 4-A's families");
    expect(words.noticesBack("4-A")).toBe("4-A notices");
    expect(words.noticeReach(32, "4-A")).toBe("Reached 32 families in 4-A");
    expect(words.noticeReach(1, "4-A")).toBe("Reached 1 family in 4-A");
    expect(words.noticeDone(20, 32, "14 November 2026")).toBe("20 of 32 done · deadline 14 November 2026");
    expect(words.noticeFrom("Anita Rao", "Parents of 4-A", "3 November 2026 at 4:10 pm")).toBe("From Anita Rao, to Parents of 4-A · 3 November 2026 at 4:10 pm");
  });

  it("sum up how the Section is doing, as the approved mock-up words it", () => {
    expect(words.doingCard("4-A")).toBe("How 4-A is doing");
    expect(words.doingLead(75)).toBe("75% on average");
    expect(words.doingLead(null)).toBe("No marks yet");
    expect(words.doingLine(75, { subject: "Mathematics", average: 64 }, "Term II", 14)).toBe("Lowest: Mathematics, 64%");
    expect(words.doingLine(75, null, "Term II", 3)).toBe("Term II · 3 tests");
    expect(words.doingLine(null, null, "Term II", 0)).toBe("Term II · a test counts once it's published");
    expect(words.doingLine(null, null, null, 0)).toBe("This session · a test counts once it's published");
    expect(words.passMarkIs(33)).toBe("Pass mark 33%, as set in School set-up.");
    expect(words.doingScope("Term II", 14, 5, { subject: "Mathematics", average: 64 })).toBe("Term II, across 14 tests in 5 subjects · lowest: Mathematics, 64%");
    expect(words.doingScope(null, 1, 1, null)).toBe("This session, across 1 test in 1 subject");
    expect(words.doingBelow(7)).toBe("7 children are below the pass mark in at least one subject.");
    expect(words.doingBelow(1)).toBe("1 child is below the pass mark in at least one subject.");
    expect(words.doingBelow(0)).toBe("No child is below the pass mark in any subject.");
    expect(words.subjectLine(2, 0)).toBe("2 tests · none below the pass mark");
    expect(words.subjectLine(3, 1)).toBe("3 tests · 1 child below the pass mark");
    expect(words.subjectLine(3, 6)).toBe("3 tests · 6 children below the pass mark");
    expect(words.subjectLine(3, null)).toBe("3 tests");
  });

  it("sum up one subject and one test", () => {
    expect(words.subjectTitle("Mathematics", "4-A")).toBe("Mathematics in 4-A");
    expect(words.subjectFacts("Term II", ["Arjun Mehta"], 33)).toBe("Term II · taught by Arjun Mehta · pass mark 33%");
    expect(words.subjectFacts(null, ["Arjun Mehta", "Neha Sharma"], null)).toBe("Whole session · taught by Arjun Mehta and Neha Sharma");
    expect(words.subjectScope(3, 71, 58)).toBe("Across 3 tests · 71% in the first, 58% in the latest");
    expect(words.subjectScope(1, null, null)).toBe("Across 1 test");
    expect(words.subjectBelow(6)).toBe("6 children are below the pass mark across these tests.");
    expect(words.heldOn("30 October 2026", "25")).toBe("Held on 30 October 2026 · out of 25");
    expect(words.testLine("24", "3.5", 5, 2)).toBe("Highest 24, lowest 3.5 · 5 below the pass mark · 2 absent");
    expect(words.testLine("10", "2", null, 0)).toBe("Highest 10, lowest 2");
    expect(words.testLine(null, null, 0, 3)).toBe("No marks to count · 3 absent");
    expect(words.testTitle("Mathematics", "Unit Test 4")).toBe("Mathematics, Unit Test 4");
    expect(words.testFacts("30 October 2026", "25", 32, 2, 33)).toBe("Held on 30 October 2026 · out of 25 · 32 children marked · 2 absent · pass mark 33%");
    expect(words.testFacts(null, "10", 1, 0, null)).toBe("Out of 10 · 1 child marked");
    expect(words.band(0, 20)).toBe("Under 20%");
    expect(words.band(20, 40)).toBe("20 to 40%");
    expect(words.band(80, 100)).toBe("80% or more");
    expect(words.bandMarks("0", "5", true)).toBe("under 5 marks");
    expect(words.bandMarks("5", "10", false)).toBe("5 to 10 marks");
    expect(words.belowTestHint(5, 33, "8.25", "25")).toBe("5 children got under 33%, which is under 8.25 of 25. By roll number.");
    expect(words.belowTestHint(0, 33, "8.25", "25")).toBe("No child got under 33%, which is 8.25 of 25.");
    expect(words.absentList([words.absentName("Meera Joshi", "18"), words.absentName("Vivaan Singh", "30")])).toBe(
      "Absent: Meera Joshi (roll 18) and Vivaan Singh (roll 30).",
    );
    expect(words.absentList(["A", "B", "C"])).toBe("Absent: A, B and C.");
  });
});

describe("one decimal on a Section's and a Class's attendance this term (Harsh, 8 December 2026, issue #1237)", () => {
  const words = classesWords(DEFAULT_TERMS);
  /** `n` marks for one child on days in a row from 1 October 2026, `present` of them present. */
  const marks = (studentId: string, n: number, present: number) =>
    Array.from({ length: n }, (_, i) => ({
      student_id: studentId,
      day: new Date(Date.UTC(2026, 9, 1 + i)).toISOString().slice(0, 10),
      status: i < present ? "present" : "absent",
    }));

  it("Aarav, present on 2 of the 3 days marked this term, reads 66.6% in 4-A's table, cut down and never 66.7%", () => {
    const aarav = termAttendanceOf(children, marks("c2", 3, 2)).children[0]!;
    expect(aarav.percent).toBe(66.6);
    expect(words.termPercent(aarav.percent)).toBe("66.6%");
    expect(words.termPercent(null)).toBe("—");
  });

  it("4-A's own figure, 7 present of 9 marked days, reads 77.7% present on its card, its page and the Class's side-by-side table", () => {
    const section = termAttendanceOf(children, marks("c2", 9, 7));
    expect(section.percent).toBe(77.7);
    expect(words.termLead(TERM2, section.percent)).toBe("77.7% present");
    expect(words.termSummary(section.percent, section.days)).toBe("77.7% present, over the 9 days the register was taken.");
    expect(words.attendanceCell(section.percent)).toBe("77.7% present");
  });

  it("a round figure keeps its decimal, so the column lines up: every day present reads 100.0%", () => {
    const counted = termAttendanceOf(children, marks("c2", 4, 4));
    expect(words.termPercent(counted.children[0]!.percent)).toBe("100.0%");
    expect(words.termLead(TERM2, counted.percent)).toBe("100.0% present");
    expect(words.attendanceCell(80)).toBe("80.0% present");
  });

  it("lowest first puts Diya at 66.6% before Aarav at 67.0%, which whole numbers showed as the same 67%", () => {
    const counted = termAttendanceOf(children, [...marks("c2", 100, 67), ...marks("c3", 3, 2)]).children;
    expect(counted.map((c) => c.percent)).toEqual([67, 66.6, null]);
    expect(lowestFirst(counted).map((c) => c.studentId)).toEqual(["c3", "c2", "c10"]);
  });
});
