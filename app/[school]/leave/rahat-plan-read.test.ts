import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CalendarDay, DatedCalendar } from "@/lib/calendar/days";
import { itemsToApply } from "@/lib/leave/long-leave-plan";
import { classCandidates, madeFromText, planProblems, type KeptPlan } from "@/lib/leave/rahat-plan";
import { planText } from "@/lib/leave/rahat-plan-writer";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { readLongLeaveFacts, readLongLeavePlan } from "./plan-read";
import type { LongLeave } from "./read";

/**
 * What Rahat's own plan for a long leave is made from, and the kept plan on
 * the page (docs/leave.md, "The plan for a long leave"; ./rahat-plan-read.ts).
 * Who may read the kept plan and her classes' tests is the database's rule
 * (migration 20261224150000, the tenant-isolation suite).
 *
 * Mrs Sharma teaches English to 3-A (Monday and Wednesday, Period 1) and 3-B
 * (Monday, Period 2), is Class teacher of 3-A and Leave approver for Class 3,
 * and is away from 4 January to 31 March 2027. Mrs Rao teaches 5-A English on
 * Monday, Period 2; Mr Nair teaches 6-A English; Mr Verma teaches 3-A Maths.
 */

const SCHOOL = "00000000-0000-4000-8000-000000000001";
const TODAY = "2026-12-22";
const NOW = new Date("2026-12-22T06:00:00Z");
const SHARMA: LongLeave = { staffId: "sharma", name: "Asha Sharma", startsOn: "2027-01-04", endsOn: "2027-03-31", waiting: false };

const arg = (chain: CallRecord[], method: string, column?: string) => chain.find((c) => c.method === method && (column === undefined || c.args[0] === column))?.args;
const once = (rows: unknown[]) => (chain: CallRecord[]) => ({ data: (arg(chain, "range")?.[0] ?? 0) === 0 ? rows : [] });

const lesson = (id: string, staff: string, group: string, weekday: number, period: string) => ({ id, period_id: period, weekday, teaching_group_id: group, staff_id: staff, room_id: null, valid_from: "2026-04-01", valid_to: null });
const LESSONS = [
  lesson("l1", "sharma", "e3a", 1, "p1"),
  lesson("l2", "sharma", "e3a", 3, "p1"),
  lesson("l3", "sharma", "e3b", 1, "p2"),
  lesson("l4", "rao", "e5a", 1, "p2"),
  lesson("l5", "nair", "e6a", 2, "p1"),
  lesson("l6", "verma", "m3a", 2, "p1"),
];
const group = (id: string, subject: string) => ({ id, kind: "whole_section", name: null, subject_id: subject, closed_on: null });
const person = (id: string, name: string, role = "teacher") => ({ id, full_name: name, email: null, role, left_on: null });
const held = { class_level_id: null, subject_id: null, class_level_ids: null, department_ids: null, valid_from: "2026-04-01", valid_to: null };
const DUTIES = [
  { ...held, id: "r1", staff_id: "sharma", code: "class_teacher", section_id: "s3a" },
  { ...held, id: "r2", staff_id: "sharma", code: "leave_approver", section_id: null, class_level_ids: ["c3"] },
  // Ended in October: no longer hers.
  { ...held, id: "r3", staff_id: "sharma", code: "exam_duty", section_id: null, valid_to: "2026-10-31" },
  { ...held, id: "r4", staff_id: "rao", code: "exam_duty", section_id: null },
];

const BASE: MockResponses = {
  "academic_sessions.select": { data: [{ id: "y26", name: "2026-27", starts_on: "2026-04-01", ends_on: "2027-03-31" }] },
  "timetable_periods.select": {
    data: [
      { id: "p1", name: "Period 1", starts_at: "08:00:00", ends_at: "08:40:00" },
      { id: "p2", name: "Period 2", starts_at: "08:40:00", ends_at: "09:20:00" },
    ],
  },
  "lessons.select": once(LESSONS),
  "teaching_groups.select": once([group("e3a", "english"), group("e3b", "english"), group("e5a", "english"), group("e6a", "english"), group("m3a", "maths")]),
  "sections.select": once([
    { id: "s3a", name: "A", class_level_id: "c3" },
    { id: "s3b", name: "B", class_level_id: "c3" },
    { id: "s5a", name: "A", class_level_id: "c5" },
    { id: "s6a", name: "A", class_level_id: "c6" },
  ]),
  "class_levels.select": once([
    { id: "c3", name: "Class 3", short_name: "3", sort_order: 3 },
    { id: "c5", name: "Class 5", short_name: "5", sort_order: 5 },
    { id: "c6", name: "Class 6", short_name: "6", sort_order: 6 },
  ]),
  "subjects.select": once([
    { id: "english", name: "English" },
    { id: "maths", name: "Maths" },
  ]),
  "rooms.select": once([]),
  "teaching_group_sections.select": once([
    { teaching_group_id: "e3a", section_id: "s3a" },
    { teaching_group_id: "e3b", section_id: "s3b" },
    { teaching_group_id: "e5a", section_id: "s5a" },
    { teaching_group_id: "e6a", section_id: "s6a" },
    { teaching_group_id: "m3a", section_id: "s3a" },
  ]),
  "staff.select": once([person("sharma", "Asha Sharma"), person("rao", "Neha Rao"), person("nair", "Ravi Nair"), person("verma", "Amit Verma"), person("office", "Office", "admin")]),
  "vocab.select": {
    data: [
      { code: "class_teacher", label: "Class teacher", school_id: null, sort_order: 1, meta: {}, archived_at: null },
      { code: "leave_approver", label: "Leave approver", school_id: SCHOOL, sort_order: 2, meta: {}, archived_at: null },
      { code: "exam_duty", label: "Examination duty", school_id: SCHOOL, sort_order: 3, meta: {}, archived_at: null },
    ],
  },
  "responsibility_assignments.select": (chain) => {
    const [code, staff] = [arg(chain, "eq", "code")?.[1], arg(chain, "eq", "staff_id")?.[1]];
    return once(DUTIES.filter((d) => (!code || d.code === code) && (!staff || d.staff_id === staff)))(chain);
  },
  "teaching_assignments.select": once([]),
  "department_members.select": (chain) =>
    once(
      [
        { id: "m1", staff_id: "sharma", valid_to: null, is_head: true, head_from: "2026-04-01", head_to: null, departments: { name: "Library", is_on: true }, department_member_jobs: [] },
        { id: "m2", staff_id: "nair", valid_to: null, is_head: false, head_from: null, head_to: null, departments: { name: "Sports", is_on: false }, department_member_jobs: [{ department_jobs: { id: "j1", name: "Kit", retired_at: null } }] },
      ].filter((m) => !arg(chain, "eq", "staff_id") || m.staff_id === arg(chain, "eq", "staff_id")![1]),
    )(chain),
  "rpc.staff_on_leave": { data: [] },
  "rpc.long_leave_tests": { data: [{ teaching_group_id: "e3a", name: "Spelling test", held_on: "2027-01-20", marks_due_on: "2027-01-27" }] },
  "rpc.long_leave_i_plan_from": { data: "her-leave" },
  "substitutions.select": once([]),
  "school_settings.select": { data: [] },
};

const day = (over: Partial<CalendarDay>): CalendarDay => ({ id: "d", kind: "event", name: "", startsOn: "2027-02-15", endsOn: "2027-02-15", wholeSchool: true, classLevelIds: [], marksDueOn: null, createdAt: "2026-04-01T00:00:00Z", ...over });
const CALENDARS: DatedCalendar[] = [
  {
    startsOn: "2026-04-01",
    endsOn: "2027-03-31",
    calendar: {
      saturdays: "all_off" as never,
      classSaturdays: new Map(),
      days: [
        day({ id: "exams", kind: "exam", name: "Third term exams", startsOn: "2027-02-15", endsOn: "2027-02-20", wholeSchool: false, classLevelIds: ["c3"], marksDueOn: "2027-02-27" }),
        day({ id: "ptm", kind: "ptm", name: "Parents' meeting", startsOn: "2027-02-06", endsOn: "2027-02-06", wholeSchool: false, classLevelIds: ["c3"] }),
        // None of these is hers: another Class's exams, a holiday, and an event before her leave.
        day({ id: "other", kind: "exam", name: "Class 6 exams", wholeSchool: false, classLevelIds: ["c6"] }),
        day({ id: "holi", kind: "closed", name: "Holi" }),
        day({ id: "past", name: "Founders' day", startsOn: "2026-12-10", endsOn: "2026-12-10" }),
      ],
    },
  },
];

const PLAN: KeptPlan = {
  summary: "Mr Nair can take both classes.",
  groups: [
    { group: "e3a", staff: "nair", reason: "Keeps both Sections with one English teacher." },
    { group: "e3b", staff: "nair", reason: "The only English teacher free on Monday, Period 2." },
  ],
  posts: [{ section: "s3a", staff: "verma", reason: "Sees 3-A every week." }],
  papers: [
    { group: "e3a", staff: "nair", reason: "Takes the class." },
    { group: "e3b", staff: "nair", reason: "Takes the class." },
  ],
  duties: [
    { duty: "r2", staff: "verma", reason: "Holds no other responsibility." },
    { duty: "m1:head", staff: null, reason: "It can wait." },
  ],
  events: [{ event: "ptm", staff: "verma", what: "Meets the parents of 3-A." }],
};

const actor = (more: MockResponses = {}) => ({ supabase: createMockSupabase({ user: { id: "u" }, responses: { ...BASE, ...more } }) as never, schoolId: SCHOOL });
const calls = (a: ReturnType<typeof actor>, table: string) => (a.supabase as unknown as { callsFor: (t: string) => CallRecord[] }).callsFor(table);
const madeAt = async (more: MockResponses = {}) => madeFromText((await readLongLeaveFacts(actor(more), SHARMA, TODAY, CALENDARS))!.from);
type Row = { plan: unknown; made_from: string | null; made_at: string | null; writing_since: string | null; tries_on: string | null; tries: number };
const row = async (over: Partial<Row> = {}): Promise<MockResponses> => ({
  "long_leave_plans.select": { data: { plan: PLAN, made_from: await madeAt(), made_at: "2026-12-22T05:00:00Z", writing_since: null, tries_on: TODAY, tries: 1, ...over } },
});
const open = async (more: MockResponses, today = TODAY) => {
  const page = await readLongLeavePlan(actor(more), SHARMA, today, CALENDARS);
  if (page.kind !== "plan") throw new Error("no plan page");
  return page;
};
/** 3-A handed over: Apply ended her lessons and began Mr Nair's for the leave's days. */
const APPLIED: MockResponses = {
  "lessons.select": once([...LESSONS.slice(2), { ...lesson("n1", "nair", "e3a", 1, "p1"), valid_from: "2027-01-04", valid_to: "2027-03-31" }, { ...lesson("n2", "nair", "e3a", 3, "p1"), valid_from: "2027-01-04", valid_to: "2027-03-31" }]),
  "leave_plan_changes.select": once([
    { id: "c1", kind: "group", teaching_group_id: "e3a", section_id: null, staff_id: "nair", from_on: "2027-01-04", to_on: "2027-03-31", applied_by: "verma", applied_at: "2026-12-22T05:30:00+00:00", ended_on: null, lesson_ids: ["n1", "n2"] },
  ]),
  "rpc.handed_over_periods": once([{ id: "c1", leave_staff_id: "sharma", teaching_group_id: "e3a", from_on: "2027-01-04", to_on: "2027-03-31", ended_on: null, lesson_ids: ["n1", "n2"] }]),
};
/** One colleague's leave, answered as staff_on_leave() does: only for days asked about, at most 63 of them. */
const onLeave = (staff: string, from: string, to: string) => (chain: CallRecord[]) => {
  const { p_from, p_to } = chain.find((c) => c.method === "rpc")!.args[0] as { p_from: string; p_to: string };
  if ((Date.parse(p_to) - Date.parse(p_from)) / 86_400_000 > 62) return { data: null, error: { message: "ask about at most 63 days" } };
  return { data: from <= p_to && to >= p_from ? [{ staff_id: staff, full_name: staff, starts_on: from, ends_on: to, half: false }] : [] };
};
const takers = (page: Awaited<ReturnType<typeof open>>) => page.plan.groups.map((g) => `${g.label}: ${g.takenBy?.name ?? "nobody"}`);
/** What the school's rules give: 3-A to Mrs Rao, first by name of the two English teachers free then, and 3-B to Mr Nair. */
const BY_RULES = ["English, 3-A: Neha Rao", "English, 3-B: Ravi Nair"];

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("LONG_LEAVE_PLAN", "on");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("what Rahat's model is given about Mrs Sharma's leave", () => {
  it("check 3 and 4: her classes, 3-B's exam week, her test, the parents' meeting and her Leave approver duty; nothing of another Class or before it", async () => {
    const { facts } = (await readLongLeaveFacts(actor(), SHARMA, TODAY, CALENDARS))!;
    expect(facts.groups.map((g) => g.label).sort()).toEqual(["English, 3-A", "English, 3-B"]);
    expect(facts.events).toEqual([
      expect.objectContaining({ id: "ptm", kind: "ptm", groupIds: [], forLabels: expect.arrayContaining(["Class teacher of 3-A"]) }),
      expect.objectContaining({ id: "exams", kind: "exam", marksDueOn: "2027-02-27", groupIds: expect.arrayContaining(["e3a", "e3b"]) }),
    ]);
    expect(facts.tests).toEqual([{ groupId: "e3a", name: "Spelling test", heldOn: "2027-01-20", marksDueOn: "2027-01-27" }]);
    expect(facts.duties).toEqual([
      { id: "m1:head", label: "Head of Library" },
      { id: "r2", label: "Leave approver (Class 3)" },
    ]);
    expect(facts.colleagueDuties.get("rao")).toEqual(["Examination duty"]);
    // A department switched off gives nobody a job.
    expect(facts.colleagueDuties.get("nair")).toEqual([]);
    expect(planProblems(facts, PLAN)).toEqual([]);
  });

  it("check 6: neither her leave's row nor any child is read, and the text sent names no kind of leave", async () => {
    const a = actor({ "staff_leaves.select": { data: [{ kind: "maternity", note: "Expecting in January" }] } });
    const { facts } = (await readLongLeaveFacts(a, SHARMA, TODAY, CALENDARS))!;
    const tables = new Set((a.supabase as unknown as { calls: CallRecord[] }).calls.map((c) => c.table));
    for (const t of ["staff_leaves", "students", "enrolments", "enrollments", "guardians", "vocab_leave_kinds"]) expect(tables, t).not.toContain(t);
    expect(planText(facts)).not.toMatch(/maternity|expecting/i);
  });

  it("late in a long leave with 70 tests, the ones still to come are weighed, not the 60 soonest, which are over; and the days passing change nothing", async () => {
    const tests = Array.from({ length: 70 }, (_, i) => ({ teaching_group_id: "e3a", name: `Test ${i + 1}`, held_on: i < 65 ? "2027-01-20" : "2027-03-20", marks_due_on: null }));
    const many = { "rpc.long_leave_tests": { data: tests } };
    const late = (await readLongLeaveFacts(actor(many), SHARMA, "2027-03-01", CALENDARS))!;
    expect(late.facts.tests.map((t) => t.name)).toEqual(["Test 66", "Test 67", "Test 68", "Test 69", "Test 70"]);
    expect(late.from).toEqual((await readLongLeaveFacts(actor(many), SHARMA, TODAY, CALENDARS))!.from);
  });

  it("3-A handed over to Mr Nair is told with its periods, which count in his extra periods a day", async () => {
    const { facts } = (await readLongLeaveFacts(actor(APPLIED), SHARMA, TODAY, CALENDARS))!;
    expect(facts.handed).toEqual([{ groupId: "e3a", label: "English, 3-A", subjectId: "english", staffId: "nair", name: "Ravi Nair", slots: [{ weekday: 1, periodId: "p1" }, { weekday: 3, periodId: "p1" }] }]);
  });

  it("two Monday classes Mr Das's long leave gave Mr Nair count in his extra periods, so neither of hers is offered to him on Monday, and the text says why", async () => {
    const his = (id: string, group: string, period: string) => ({ ...lesson(id, "nair", group, 1, period), valid_from: "2027-01-04", valid_to: "2027-03-31" });
    const change = { kind: "group", section_id: null, leave_staff_id: "das", staff_id: "nair", from_on: "2027-01-04", to_on: "2027-03-31", applied_by: "verma", applied_at: "2026-12-21T05:30:00+00:00", ended_on: null };
    const others = [{ ...change, id: "d1", teaching_group_id: "e5a", lesson_ids: ["d1"] }, { ...change, id: "d2", teaching_group_id: "e6a", lesson_ids: ["d2"] }];
    const a = actor({
      "lessons.select": once([...LESSONS, his("d1", "e5a", "p3"), his("d2", "e6a", "p4")]),
      // The table shows none of them to someone who approves only her leave; the function counts them for whoever sees a plan (#1795).
      "leave_plan_changes.select": once([]),
      "rpc.handed_over_periods": once(others),
    });
    const { facts } = (await readLongLeaveFacts(a, SHARMA, "2027-01-11", CALENDARS))!;
    // Asked over her whole leave, never from today, so no day passing changes what the plan was made from.
    expect(calls(a, "rpc.handed_over_periods")[0]!.args).toEqual([{ p_school: SCHOOL, p_from: "2027-01-04", p_to: "2027-03-31" }]);
    expect(facts.handed).toEqual([]);
    expect(facts.groups.map((g) => [g.label, classCandidates(g, facts).map((c) => c.colleague.staffId)])).toEqual([["English, 3-A", ["rao"]], ["English, 3-B", []]]);
    expect(planProblems(facts, PLAN)).toContain("Ravi Nair cannot take English, 3-A: only the people listed under it can.");
    expect(planText(facts)).toMatch(/- Ravi Nair: teaches 3 periods a week, 0 substitutions this month, 2 extra periods a week already for another colleague's leave \(Monday .+\), which count in their extra periods a day/);
  });

  it("a leave already under way leaves out what is over, and keeps an exam whose marks are still due", async () => {
    const { facts } = (await readLongLeaveFacts(actor(), SHARMA, "2027-02-24", CALENDARS))!;
    expect(facts.events.map((e) => e.id)).toEqual(["exams"]);
    expect(facts.tests).toEqual([]);
  });

  it("the Spelling test held on 20 January stays until its marks are due on the 27th, that day included", async () => {
    const tests = async (day: string) => (await readLongLeaveFacts(actor(), SHARMA, day, CALENDARS))!.facts.tests.map((t) => t.name);
    expect(await tests("2027-01-27")).toEqual(["Spelling test"]);
    expect(await tests("2027-01-28")).toEqual([]);
  });

  it("an exam that ends before her leave with its marks due during it counts, and so does an event on her very last day; a day earlier or later neither does", async () => {
    const ids = async (...days: CalendarDay[]) => (await readLongLeaveFacts(actor(), SHARMA, TODAY, [{ ...CALENDARS[0]!, calendar: { ...CALENDARS[0]!.calendar, days } }]))!.facts.events.map((e) => e.id);
    const december = (marksDueOn: string) => day({ id: "december", kind: "exam", name: "Second term exams", startsOn: "2026-12-14", endsOn: "2026-12-19", marksDueOn });
    const annualDay = (on: string) => day({ id: "annual", name: "Annual day", startsOn: on, endsOn: on });
    expect(await ids(december("2027-01-04"), annualDay("2027-03-31"))).toEqual(["december", "annual"]);
    expect(await ids(december("2027-01-03"), annualDay("2027-04-01"))).toEqual([]);
  });

  it("the work of a department that is switched off, and a job the school has retired, are nobody's; one still in use is told", async () => {
    const place = { valid_from: "2026-04-01", valid_to: null, head_from: null, head_to: null, is_head: false };
    const job = (id: string, name: string, retired_at: string | null) => ({ department_jobs: { id, name, retired_at } });
    const places = {
      "department_members.select": (chain: CallRecord[]) =>
        once(
          [
            { ...place, id: "m1", staff_id: "sharma", departments: { name: "Library", is_on: true }, department_member_jobs: [job("j1", "Book fair", null), job("j2", "Card index", "2026-10-01T00:00:00Z")] },
            { ...place, id: "m2", staff_id: "sharma", departments: { name: "Sports", is_on: false }, is_head: true, head_from: "2026-04-01", department_member_jobs: [job("j3", "Kit", null)] },
            { ...place, id: "m3", staff_id: "nair", departments: { name: "Sports", is_on: false }, department_member_jobs: [job("j3", "Kit", null)] },
            { ...place, id: "m4", staff_id: "nair", departments: { name: "Library", is_on: true }, department_member_jobs: [job("j2", "Card index", "2026-10-01T00:00:00Z")] },
          ].filter((m) => !arg(chain, "eq", "staff_id") || m.staff_id === arg(chain, "eq", "staff_id")![1]),
        )(chain),
    };
    const { facts } = (await readLongLeaveFacts(actor(places), SHARMA, TODAY, CALENDARS))!;
    expect(facts.duties.map((d) => d.label)).toEqual(["Book fair (Library)", "Leave approver (Class 3)"]);
    expect(facts.colleagueDuties.get("nair")).toEqual([]);
  });
});

describe("the kept plan on the page", () => {
  it("a substitution Mr Nair is booked for in a period of 3-A, a class Rahat gave him, puts the rules' plan in its place and says so, until that day is over", async () => {
    // Monday 11 January, Period 1, in 5-A; the plan reads it with these columns and only for days still to be handed over.
    const lessons = once([...LESSONS, lesson("l7", "rao", "e5a", 1, "p1")]);
    const booking: MockResponses = {
      "lessons.select": lessons,
      "substitutions.select": (chain) =>
        once(arg(chain, "select")?.[0] === "id, lesson_id, on_date, staff_id" && (arg(chain, "gte", "on_date")![1] as string) <= "2027-01-11" ? [{ id: "b1", lesson_id: "l7", on_date: "2027-01-11", staff_id: "nair" }] : [])(chain),
    };
    const kept = await row({ made_from: await madeAt({ "lessons.select": lessons }) });
    const before = await open({ ...kept, ...booking });
    expect(before.rahat).toMatchObject({ state: "outdated", stops: ["booked"] });
    expect((await open({ ...kept, ...booking }, "2027-01-12")).rahat).toMatchObject({ state: "written", stops: [] });
  });

  it("switched off, the page is today's: the plan by the school's rules, and the kept plan is never read", async () => {
    vi.stubEnv("LONG_LEAVE_PLAN", "off");
    const a = actor(await row());
    const page = await readLongLeavePlan(a, SHARMA, TODAY, CALENDARS);
    expect(page).not.toHaveProperty("rahat");
    expect(page.kind === "plan" && takers(page as never)).toEqual(BY_RULES);
    expect(calls(a, "long_leave_plans")).toEqual([]);
  });

  it("Rahat's plan shows while nothing has changed, with who sets each paper, the meeting and her duties; Apply takes its classes and stand-in only", async () => {
    const page = await open(await row());
    expect(takers(page)).toEqual(["English, 3-A: Ravi Nair", "English, 3-B: Ravi Nair"]);
    expect(page.rahat).toEqual({
      state: "written",
      stops: [],
      since: [],
      canWrite: true,
      writing: false,
      writtenAt: "2026-12-22T05:00:00Z",
      summary: PLAN.summary,
      papers: [
        {
          groupId: "e3a",
          label: "English, 3-A",
          what: [
            { name: "Third term exams", startsOn: "2027-02-15", endsOn: "2027-02-20", marksDueOn: "2027-02-27" },
            { name: "Spelling test", startsOn: "2027-01-20", endsOn: "2027-01-20", marksDueOn: "2027-01-27" },
          ],
          who: "Ravi Nair",
          reason: "Takes the class.",
        },
        { groupId: "e3b", label: "English, 3-B", what: [{ name: "Third term exams", startsOn: "2027-02-15", endsOn: "2027-02-20", marksDueOn: "2027-02-27" }], who: "Ravi Nair", reason: "Takes the class." },
      ],
      duties: [
        { id: "m1:head", label: "Head of Library", who: null, reason: "It can wait." },
        { id: "r2", label: "Leave approver (Class 3)", who: "Amit Verma", reason: "Holds no other responsibility." },
      ],
      events: [{ id: "ptm", name: "Parents' meeting", startsOn: "2027-02-06", endsOn: "2027-02-06", who: "Amit Verma", what: "Meets the parents of 3-A." }],
    });
    // Check 4: a duty and a paper are only said. What Apply sends holds classes and Class teacher posts and nothing else.
    expect(itemsToApply(page.plan, page.groupSections, new Set(["s3a", "s3b"]))).toEqual({
      groups: [
        { group: "e3a", staff: "nair" },
        { group: "e3b", staff: "nair" },
      ],
      posts: [{ section: "s3a", staff: "verma" }],
      othersLeft: false,
    });
  });

  it("check 5: 3-B, which nobody is free for, counts its periods a week, and Apply hands nobody that class", async () => {
    const plan = { ...PLAN, groups: [PLAN.groups[0], { group: "e3b", staff: null, reason: "No English teacher is free." }], papers: [PLAN.papers[0], { group: "e3b", staff: null, reason: "Goes with the class." }] };
    const page = await open(await row({ plan }));
    expect(page.plan.periodsLeft).toBe(1);
    expect(page.rahat?.papers[1]).toMatchObject({ label: "English, 3-B", who: null });
    expect(itemsToApply(page.plan, page.groupSections, new Set(["s3a", "s3b"])).groups).toEqual([{ group: "e3a", staff: "nair" }]);
  });

  it("check 8: Mr Nair gets a lesson on Monday, Period 2 after the plan was written: the page says the timetable changed, shows the rules' plan and offers to write again", async () => {
    const page = await open({ ...(await row()), "lessons.select": once([...LESSONS, lesson("l7", "nair", "e6a", 1, "p2")]) });
    expect(page.rahat).toMatchObject({ state: "outdated", stops: ["timetable"], canWrite: true, papers: [], duties: [], events: [] });
    expect(takers(page)).toEqual(["English, 3-A: Neha Rao", "English, 3-B: nobody"]);
  });

  it("check 8: Mr Nair, whom the plan gives both classes, goes on leave himself: the page names a colleague's leave, stops the plan and offers to write again", async () => {
    const page = await open({ ...(await row()), "rpc.staff_on_leave": onLeave("nair", "2027-02-01", "2027-02-10") });
    expect(page.rahat).toMatchObject({ state: "outdated", stops: ["leave"], canWrite: true });
  });

  it("check 8: Mrs Rao, whom the plan gives nothing, goes on leave: the plan stands, and the page says a colleague's leave changed and offers to write again", async () => {
    const page = await open({ ...(await row()), "rpc.staff_on_leave": onLeave("rao", "2027-02-01", "2027-02-10") });
    expect(page.rahat).toMatchObject({ state: "written", stops: [], since: ["leave"], canWrite: true });
  });

  it("Mrs Rao, whom the plan suggests for a paper, for a responsibility or for the parents' meeting, goes on leave: that line goes, the classes stay, and the page says a colleague's leave changed", async () => {
    // Her own leave is not among what this plan was made from, so only the lost line can say it.
    const away = { "rpc.staff_on_leave": onLeave("rao", "2027-02-01", "2027-02-10") };
    const from = await madeAt(away);
    const papers = [PLAN.papers[0]!, { group: "e3b", staff: "rao", reason: "Has marked it before." }];
    const duties = [{ duty: "r2", staff: "rao", reason: "" }, PLAN.duties[1]!];
    const events = [{ event: "ptm", staff: "rao", what: "Meets the parents of 3-A." }];
    const shown = async (plan: Partial<KeptPlan>, more: MockResponses) => {
      const page = await open({ ...(await row({ plan: { ...PLAN, ...plan }, made_from: from })), ...more });
      expect(takers(page)).toEqual(["English, 3-A: Ravi Nair", "English, 3-B: Ravi Nair"]);
      return { since: page.rahat!.since, lines: [page.rahat!.papers.length, page.rahat!.duties.length, page.rahat!.events.length] };
    };
    expect(await shown({}, away)).toEqual({ since: [], lines: [2, 2, 1] });
    expect(await shown({ papers }, away)).toEqual({ since: ["leave"], lines: [1, 2, 1] });
    expect(await shown({ duties }, away)).toEqual({ since: ["leave"], lines: [2, 1, 1] });
    expect(await shown({ events }, away)).toEqual({ since: ["leave"], lines: [2, 2, 0] });
  });

  it("Mrs Sharma's last day at the school, 28 February, is recorded after the plan was written: the page says the dates of the leave changed", async () => {
    const leaving = { "staff.select": once([{ ...person("sharma", "Asha Sharma"), left_on: "2027-02-28" }, person("rao", "Neha Rao"), person("nair", "Ravi Nair"), person("verma", "Amit Verma"), person("office", "Office", "admin")]) };
    const page = await open({ ...(await row()), ...leaving });
    expect([...page.rahat!.stops, ...page.rahat!.since]).toEqual(["dates"]);
  });

  it("a colleague's leave late in hers, known when the plan was written, never makes it out of date as the days pass", async () => {
    // Mrs Rao is away 22 to 25 March: past the first 63 days when the plan is written, inside them a month later.
    const rao = { "rpc.staff_on_leave": onLeave("rao", "2027-03-22", "2027-03-25") };
    const { facts, from } = (await readLongLeaveFacts(actor(rao), SHARMA, TODAY, CALENDARS))!;
    expect(facts.colleagues.map((c) => c.staffId).sort()).toEqual(["nair", "verma"]);
    const kept = { ...(await row({ made_from: madeFromText(from) })), ...rao };
    for (const day of [TODAY, "2027-01-20", "2027-02-24", "2027-03-29"]) expect((await open(kept, day)).rahat, day).toMatchObject({ state: "written", stops: [], since: [] });
  });

  it("a lesson, a post and a duty that run out by their own dates during her leave never make the plan out of date as the days pass", async () => {
    const dated = {
      // Mr Nair teaches English only by a lesson until 31 January; Mrs Rao's Monday, Period 2 is hers until then too.
      "lessons.select": once([...LESSONS.filter((l) => l.id !== "l5" && l.id !== "l4"), { ...lesson("l5", "nair", "e6a", 2, "p1"), valid_to: "2027-01-31" }, { ...lesson("l4", "rao", "e5a", 1, "p2"), valid_to: "2027-01-31" }]),
      "responsibility_assignments.select": (chain: CallRecord[]) => {
        const [code, staff] = [arg(chain, "eq", "code")?.[1], arg(chain, "eq", "staff_id")?.[1]];
        const rows = [...DUTIES, { ...held, id: "r5", staff_id: "sharma", code: "exam_duty", section_id: null, valid_to: "2027-01-31" }, { ...held, id: "r6", staff_id: "rao", code: "class_teacher", section_id: "s5a", valid_to: "2027-01-31" }];
        return once(rows.filter((d) => (!code || d.code === code) && (!staff || d.staff_id === staff)))(chain);
      },
    };
    const { facts, from } = (await readLongLeaveFacts(actor(dated), SHARMA, TODAY, CALENDARS))!;
    expect(facts.duties.map((d) => d.id)).toEqual(["r5", "m1:head", "r2"]);
    const plan = { ...PLAN, duties: [...PLAN.duties, { duty: "r5", staff: null, reason: "" }] };
    const kept = { ...(await row({ plan, made_from: madeFromText(from) })), ...dated };
    for (const day of [TODAY, "2027-01-20", "2027-02-01", "2027-03-29"]) {
      const page = await open(kept, day);
      expect(page.rahat, day).toMatchObject({ state: "written", stops: [], since: [] });
      expect(takers(page), day).toEqual(["English, 3-A: Ravi Nair", "English, 3-B: Ravi Nair"]);
    }
    // A change somebody makes on 1 February still stops it.
    const changed = { ...kept, "lessons.select": once([...LESSONS, { ...lesson("l8", "nair", "e6a", 1, "p2"), valid_from: "2027-02-02" }]) };
    expect((await open(changed, "2027-02-01")).rahat).toMatchObject({ state: "outdated", stops: ["timetable"] });
  });

  it("Mr Verma took 3-A today, from tomorrow: neither plan stands him in for 3-B as well", async () => {
    const day = "2027-01-18";
    const both: MockResponses = {
      "responsibility_assignments.select": (chain) => {
        const [code, staff] = [arg(chain, "eq", "code")?.[1], arg(chain, "eq", "staff_id")?.[1]];
        const rows = [
          { ...DUTIES[0]!, valid_to: day },
          { ...held, id: "r7", staff_id: "sharma", code: "class_teacher", section_id: "s3b" },
          { ...held, id: "r8", staff_id: "verma", code: "class_teacher", section_id: "s3a", valid_from: "2027-01-19", valid_to: "2027-03-31" },
          ...DUTIES.slice(1),
        ];
        return once(rows.filter((d) => (!code || d.code === code) && (!staff || d.staff_id === staff)))(chain);
      },
      "lessons.select": once([...LESSONS, lesson("l9", "verma", "m3b", 4, "p1")]),
      "teaching_groups.select": once([group("e3a", "english"), group("e3b", "english"), group("e5a", "english"), group("e6a", "english"), group("m3a", "maths"), group("m3b", "maths")]),
      "teaching_group_sections.select": once([
        { teaching_group_id: "e3a", section_id: "s3a" },
        { teaching_group_id: "e3b", section_id: "s3b" },
        { teaching_group_id: "e5a", section_id: "s5a" },
        { teaching_group_id: "e6a", section_id: "s6a" },
        { teaching_group_id: "m3a", section_id: "s3a" },
        { teaching_group_id: "m3b", section_id: "s3b" },
      ]),
      "leave_plan_changes.select": once([{ id: "c3", kind: "class_teacher", teaching_group_id: null, section_id: "s3a", staff_id: "verma", from_on: "2027-01-19", to_on: "2027-03-31", applied_by: "verma", applied_at: "2027-01-18T05:30:00+00:00", ended_on: null }]),
    };
    const { facts } = (await readLongLeaveFacts(actor(both), SHARMA, day, CALENDARS))!;
    expect(facts.sections.map((s) => s.label)).toEqual(["3-B"]);
    expect(planText(facts)).toContain("- 3-B. Can stand in:\n  - nobody");
    expect((await open(both, day)).plan.classTeacher).toEqual([{ sectionId: "s3b", label: "3-B", standIn: null }]);
  });

  it("nobody is free for all of 3-A, but Mr Nair is on Monday: the page says so of both plans, whatever Rahat's words are", async () => {
    // Mr Nair teaches 6-A on Wednesday, Period 1, and Mrs Rao 5-A then too.
    const busy = { "lessons.select": once([...LESSONS, lesson("l7", "nair", "e6a", 3, "p1"), lesson("l8", "rao", "e5a", 3, "p1"), lesson("l9", "verma", "m3a", 3, "p1")]) };
    const plan = { ...PLAN, groups: [{ group: "e3a", staff: null, reason: "Nobody is free for English, 3-A." }, PLAN.groups[1]], papers: [{ group: "e3a", staff: null, reason: "" }, PLAN.papers[1]] };
    const page = await open({ ...(await row({ plan, made_from: await madeAt(busy) })), ...busy });
    expect(page.rahat).toMatchObject({ state: "written" });
    expect(page.partlyFree).toEqual(["e3a"]);
    expect((await open(busy)).partlyFree).toEqual(["e3a"]);
    // The class given whole is never named.
    expect((await open(await row())).partlyFree).toEqual([]);
  });

  it("the plan is found by the leave itself, which the database names for her and the first day, and by nothing else", async () => {
    const a = actor(await row());
    await readLongLeavePlan(a, SHARMA, TODAY, CALENDARS);
    expect(calls(a, "rpc.long_leave_i_plan_from")[0]!.args).toEqual([{ p_staff: "sharma", p_starts_on: "2027-01-04" }]);
    expect(calls(a, "long_leave_plans").filter((c) => c.method === "eq").map((c) => c.args)).toEqual([["school_id", SCHOOL], ["leave_id", "her-leave"]]);
    // A leave the database shows no plan of: none is read.
    const none = actor({ ...(await row()), "rpc.long_leave_i_plan_from": { data: null } });
    await readLongLeavePlan(none, SHARMA, TODAY, CALENDARS);
    expect(calls(none, "long_leave_plans")).toEqual([]);
  });

  it("a new test leaves who takes each class as it is, and the page says what changed", async () => {
    const page = await open({ ...(await row()), "rpc.long_leave_tests": { data: [] } });
    expect(page.rahat).toMatchObject({ state: "written", stops: [], since: ["events"] });
  });

  it("handing over 3-A by Apply leaves the plan for 3-B standing, and 3-A's paper with whoever has the class", async () => {
    const page = await open({ ...(await row()), ...APPLIED });
    expect(page.rahat).toMatchObject({ state: "written", stops: [], since: [] });
    expect(takers(page)).toEqual(["English, 3-B: Ravi Nair"]);
    expect(page.rahat?.papers.map((p) => `${p.label}: ${p.who}`)).toEqual(["English, 3-A: Ravi Nair", "English, 3-B: Ravi Nair"]);
  });

  it("Mr Nair, who taught 3-A himself on Fridays before, is handed the rest of 3-A: the plan for 3-B stands, and only what was handed over counts as an extra period", async () => {
    const friday = lesson("l7", "nair", "e3a", 5, "p1");
    const before: MockResponses = { "lessons.select": once([...LESSONS, friday]) };
    const kept = await row({ made_from: await madeAt(before) });
    const applied: MockResponses = { ...APPLIED, "lessons.select": (chain) => ({ data: (APPLIED["lessons.select"] as (c: CallRecord[]) => { data: unknown[] })(chain).data.concat((arg(chain, "range")?.[0] ?? 0) === 0 ? [friday] : []) }) };
    const page = await open({ ...kept, ...applied });
    expect(page.rahat).toMatchObject({ state: "written", stops: [], since: [] });
    expect(takers(page)).toEqual(["English, 3-B: Ravi Nair"]);
    const { facts } = (await readLongLeaveFacts(actor(applied), SHARMA, TODAY, CALENDARS))!;
    expect(facts.handed.map((g) => g.slots)).toEqual([[{ weekday: 1, periodId: "p1" }, { weekday: 3, periodId: "p1" }]]);
  });

  it("Mr Verma becomes Class teacher of 5-A on 1 February, saved already: neither plan stands him in for 3-A, and the page doesn't change on that day", async () => {
    const saved: MockResponses = {
      "responsibility_assignments.select": (chain) => {
        const [code, staff] = [arg(chain, "eq", "code")?.[1], arg(chain, "eq", "staff_id")?.[1]];
        const rows = [...DUTIES, { ...held, id: "r9", staff_id: "verma", code: "class_teacher", section_id: "s5a", valid_from: "2027-02-01" }];
        return once(rows.filter((d) => (!code || d.code === code) && (!staff || d.staff_id === staff)))(chain);
      },
    };
    const { facts, from } = (await readLongLeaveFacts(actor(saved), SHARMA, TODAY, CALENDARS))!;
    expect(planText(facts)).toContain("- 3-A. Can stand in:\n  - nobody");
    expect((await open(saved)).plan.classTeacher).toEqual([{ sectionId: "s3a", label: "3-A", standIn: null }]);
    const kept = { ...(await row({ plan: { ...PLAN, posts: [{ section: "s3a", staff: null, reason: "" }] }, made_from: madeFromText(from) })), ...saved };
    for (const day of [TODAY, "2027-01-31", "2027-02-01"]) expect((await open(kept, day)).rahat, day).toMatchObject({ state: "written", stops: [] });
  });

  it("on 10 March the page no longer lists the parents' meeting of 6 February, the exams whose marks were due by 27 February or the January test", async () => {
    const kept = await row();
    expect((await open(kept, "2027-02-24")).rahat).toMatchObject({ events: [], papers: [{ label: "English, 3-A", what: [{ name: "Third term exams" }] }, { label: "English, 3-B" }] });
    expect((await open(kept, "2027-03-10")).rahat).toMatchObject({ state: "written", stops: [], since: [], events: [], papers: [] });
  });

  it("3-A applied by the rules' plan while Rahat wrote, whose plan has nobody for it: its papers go with Mr Nair, who has the class, and the page says what changed", async () => {
    const plan = { ...PLAN, groups: [{ group: "e3a", staff: null, reason: "Nobody is free." }, PLAN.groups[1]], papers: [{ group: "e3a", staff: null, reason: "Goes with the class." }, PLAN.papers[1]] };
    const page = await open({ ...(await row({ plan })), ...APPLIED });
    expect(page.rahat).toMatchObject({ state: "written", stops: [], since: ["handed"], canWrite: true });
    expect(page.rahat?.papers.map((p) => [p.label, p.who, p.reason])).toEqual([["English, 3-A", "Ravi Nair", ""], ["English, 3-B", "Ravi Nair", "Takes the class."]]);
    // The same when the plan gave the class, and its papers with it, to Mrs Rao; someone suggested for the papers alone stays.
    const rao = { ...PLAN, groups: [{ group: "e3a", staff: "rao", reason: "" }, PLAN.groups[1]], papers: [{ group: "e3a", staff: "rao", reason: "" }, PLAN.papers[1]] };
    expect((await open({ ...(await row({ plan: rao })), ...APPLIED })).rahat).toMatchObject({ since: ["handed"], papers: [{ who: "Ravi Nair" }, { who: "Ravi Nair" }] });
    const alone = { ...PLAN, papers: [{ group: "e3a", staff: "rao", reason: "Has marked it before." }, PLAN.papers[1]] };
    expect((await open({ ...(await row({ plan: alone })), ...APPLIED })).rahat).toMatchObject({ since: [], papers: [{ who: "Neha Rao" }, { who: "Ravi Nair" }] });
  });

  it("someone else than the plan's stand-in was made Class teacher of 3-A by Apply: the page says what was handed over changed", async () => {
    const post = (staff: string): MockResponses => ({
      "leave_plan_changes.select": once([{ id: "c2", kind: "class_teacher", teaching_group_id: null, section_id: "s3a", staff_id: staff, from_on: "2027-01-04", to_on: "2027-03-31", applied_by: "verma", applied_at: "2026-12-22T05:30:00+00:00", ended_on: null }]),
    });
    expect((await open({ ...(await row()), ...post("nair") })).rahat).toMatchObject({ state: "written", since: ["handed"] });
    expect((await open({ ...(await row()), ...post("verma") })).rahat).toMatchObject({ state: "written", since: [] });
  });

  it("a plan already out of date as it arrives still says when it was written, so the page knows the writing is over", async () => {
    const page = await open({ ...(await row()), "lessons.select": once([...LESSONS, lesson("l7", "nair", "e6a", 1, "p2")]) });
    expect(page.rahat).toMatchObject({ state: "outdated", writtenAt: "2026-12-22T05:00:00Z" });
  });

  it("check 9: a writing that failed today shows the rules' plan and says so; tomorrow it is written afresh", async () => {
    const failed = await row({ plan: null, made_from: null, made_at: null, tries: 1 });
    const page = await open(failed);
    expect(page.rahat).toMatchObject({ state: "failed", canWrite: true, writtenAt: null });
    expect(takers(page)).toEqual(BY_RULES);
    expect((await open(failed, "2026-12-23")).rahat).toMatchObject({ state: "none", canWrite: true });
  });

  it("nothing written yet, one being written, and six written today", async () => {
    expect((await open({})).rahat).toMatchObject({ state: "none", canWrite: true });
    const empty = { plan: null, made_from: null, made_at: null };
    expect((await open(await row({ ...empty, writing_since: "2026-12-22T05:58:00Z" }))).rahat).toMatchObject({ state: "writing", canWrite: false, writing: true });
    // A writing that never came back holds nothing up after five minutes.
    expect((await open(await row({ ...empty, writing_since: "2026-12-22T05:55:00Z" }))).rahat).toMatchObject({ state: "failed", canWrite: true });
    expect((await open(await row({ ...empty, tries: 6 }))).rahat).toMatchObject({ state: "failed", canWrite: false });
    expect((await open(await row({ ...empty, tries: 6, tries_on: "2026-12-21" }))).rahat).toMatchObject({ canWrite: true });
  });
});
