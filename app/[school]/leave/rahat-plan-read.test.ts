import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CalendarDay, DatedCalendar } from "@/lib/calendar/days";
import { itemsToApply } from "@/lib/leave/long-leave-plan";
import { madeFromText, planProblems, type KeptPlan } from "@/lib/leave/rahat-plan";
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

  it("a leave already under way leaves out what is over, and keeps an exam whose marks are still due", async () => {
    const { facts } = (await readLongLeaveFacts(actor(), SHARMA, "2027-02-24", CALENDARS))!;
    expect(facts.events.map((e) => e.id)).toEqual(["exams"]);
    expect(facts.tests).toEqual([]);
  });
});

describe("the kept plan on the page", () => {
  it("switched off, the page is today's: the plan by the school's rules, and the kept plan is never read", async () => {
    vi.stubEnv("LONG_LEAVE_PLAN", "");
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

  it("check 5: 3-B left to a temporary teacher counts its periods a week, and Apply hands nobody that class", async () => {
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

  it("check 8: Mrs Rao goes on leave herself after the plan was written: the page names a colleague's leave", async () => {
    const page = await open({ ...(await row()), "rpc.staff_on_leave": { data: [{ staff_id: "rao", full_name: "Neha Rao", starts_on: "2027-02-01", ends_on: "2027-02-10", half: false }] } });
    expect(page.rahat).toMatchObject({ state: "outdated", stops: ["leave"], canWrite: true });
  });

  it("a new test leaves who takes each class as it is, and the page says what changed", async () => {
    const page = await open({ ...(await row()), "rpc.long_leave_tests": { data: [] } });
    expect(page.rahat).toMatchObject({ state: "written", stops: [], since: ["events"] });
  });

  it("handing over 3-A by Apply leaves the plan for 3-B standing, and 3-A's paper with whoever has the class", async () => {
    // Apply ended her lessons and began Mr Nair's for the leave's days.
    const applied: MockResponses = {
      "lessons.select": once([...LESSONS.slice(2), { ...lesson("n1", "nair", "e3a", 1, "p1"), valid_from: "2027-01-04", valid_to: "2027-03-31" }, { ...lesson("n2", "nair", "e3a", 3, "p1"), valid_from: "2027-01-04", valid_to: "2027-03-31" }]),
      "leave_plan_changes.select": once([
        { id: "c1", kind: "group", teaching_group_id: "e3a", section_id: null, staff_id: "nair", from_on: "2027-01-04", to_on: "2027-03-31", applied_by: "verma", applied_at: "2026-12-22T05:30:00+00:00", ended_on: null },
      ]),
    };
    const page = await open({ ...(await row()), ...applied });
    expect(page.rahat).toMatchObject({ state: "written", stops: [], since: [] });
    expect(takers(page)).toEqual(["English, 3-B: Ravi Nair"]);
    expect(page.rahat?.papers.map((p) => `${p.label}: ${p.who}`)).toEqual(["English, 3-A: Ravi Nair", "English, 3-B: Ravi Nair"]);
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
