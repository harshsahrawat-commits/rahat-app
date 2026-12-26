import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { readLongLeavePlan, readLongLeavesIArrange, readLongLeavesIPlan } from "./plan-read";
import { readLongLeavesIApprove, type LongLeave } from "./read";

/**
 * The reads behind the plan for a long leave (docs/leave.md, "The plan for a
 * long leave"). Who reads leave, absences and lessons is the database's
 * rule, proven in the tenant-isolation suite; here, which long leaves the
 * person is shown and what the plan is made from.
 *
 * Mrs Sharma teaches English to 3-A on Monday and Wednesday, Period 1, and is
 * 3-A's Class teacher; her leave runs from 1 December to 31 March. Mr Verma
 * teaches 3-A Maths and is free in her periods; Ms Rao teaches 4-A English
 * on Monday, Period 1; Mr Nair, free, is on leave himself.
 */

const SCHOOL = "00000000-0000-4000-8000-000000000001";
const TODAY = "2026-11-17";

const arg = (chain: CallRecord[], method: string, column?: string) =>
  chain.find((c) => c.method === method && (column === undefined || c.args[0] === column))?.args;

/** One page of rows, then none: readLessons() reads until a page comes back empty. */
const once = (rows: unknown[]) => (chain: CallRecord[]) => ({ data: (arg(chain, "range")?.[0] ?? 0) === 0 ? rows : [] });

/** Mrs Gupta, who approves leave or arranges cover, as each test has it. */
function actor(responses: MockResponses) {
  return { supabase: createMockSupabase({ user: { id: "u" }, responses }) as never, schoolId: SCHOOL, staffId: "gupta" };
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  // The plan by the school's rules; Rahat's own is ./rahat-plan-read.test.ts.
  vi.stubEnv("LONG_LEAVE_PLAN", "off");
  return () => vi.unstubAllEnvs();
});

describe("the long leaves the person sees a plan for", () => {
  it("whoever approves her leave: leave longer than two weeks, waiting or approved, until it ends or she comes back", async () => {
    const a = actor({
      "rpc.staff_i_approve_leave": { data: ["sharma", "verma", "rao", "das"] },
      "staff.select": {
        data: [
          { id: "sharma", full_name: "Asha Sharma", left_on: null },
          { id: "verma", full_name: "Amit Verma", left_on: null },
          { id: "rao", full_name: "Neha Rao", left_on: null },
          { id: "das", full_name: "Sunil Das", left_on: null },
        ],
      },
      "staff_leaves.select": {
        data: [
          { staff_id: "sharma", starts_on: "2026-12-01", ends_on: "2027-03-31", back_on: null, state: "applied" },
          // Two weeks exactly is not long; a declined leave is no plan.
          { staff_id: "verma", starts_on: "2026-12-01", ends_on: "2026-12-14", back_on: null, state: "approved" },
          { staff_id: "rao", starts_on: "2026-12-01", ends_on: "2027-01-31", back_on: null, state: "declined" },
          // Back on 20 November from a leave that began in October: it ended on the 19th.
          { staff_id: "das", starts_on: "2026-10-01", ends_on: "2027-01-31", back_on: "2026-11-20", state: "approved" },
        ],
      },
    });
    expect(await readLongLeavesIApprove(a, TODAY)).toEqual([
      { staffId: "sharma", name: "Asha Sharma", startsOn: "2026-12-01", endsOn: "2027-03-31", waiting: true },
      { staffId: "das", name: "Sunil Das", startsOn: "2026-10-01", endsOn: "2026-11-19", waiting: false },
    ]);
    // Asked of this school and the people the database says they approve, never the row rule alone.
    const leaves = (a.supabase as unknown as { callsFor: (t: string) => CallRecord[] }).callsFor("staff_leaves");
    expect(leaves).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }));
    expect(leaves).toContainEqual(expect.objectContaining({ method: "in", args: ["staff_id", ["sharma", "verma", "rao", "das"]] }));
  });

  it("whoever arranges cover: approved long leave of a teacher with a lesson in their Sections during it", async () => {
    const a = actor({
      "rpc.sections_i_arrange": { data: ["s3a"] },
      "sections.select": once([{ id: "s3a" }, { id: "s4a" }]),
      "staff_absences.select": once([
        { id: "a1", staff_id: "sharma", starts_on: "2026-12-01", ends_on: "2027-03-31" },
        // Ms Rao teaches only 4-A; Mr Verma's leave is a week; Mrs Gupta's own leave is not hers to plan for.
        { id: "a2", staff_id: "rao", starts_on: "2026-12-01", ends_on: "2027-03-31" },
        { id: "a3", staff_id: "verma", starts_on: "2026-12-01", ends_on: "2026-12-07" },
        { id: "a4", staff_id: "gupta", starts_on: "2026-12-01", ends_on: "2027-03-31" },
      ]),
      "lessons.select": once([
        { staff_id: "sharma", teaching_group_id: "g3a", valid_from: "2026-04-01", valid_to: null },
        { staff_id: "gupta", teaching_group_id: "g3a", valid_from: "2026-04-01", valid_to: null },
        { staff_id: "rao", teaching_group_id: "g4a", valid_from: "2026-04-01", valid_to: null },
      ]),
      "teaching_group_sections.select": once([
        { teaching_group_id: "g3a", section_id: "s3a" },
        { teaching_group_id: "g4a", section_id: "s4a" },
      ]),
      "staff.select": { data: [{ id: "sharma", full_name: "Asha Sharma" }] },
    });
    expect(await readLongLeavesIArrange(a, TODAY)).toEqual([{ staffId: "sharma", name: "Asha Sharma", startsOn: "2026-12-01", endsOn: "2027-03-31", waiting: false }]);
    const absences = (a.supabase as unknown as { callsFor: (t: string) => CallRecord[] }).callsFor("staff_absences");
    expect(absences).toContainEqual(expect.objectContaining({ method: "eq", args: ["source", "leave"] }));
    expect(absences).toContainEqual(expect.objectContaining({ method: "is", args: ["withdrawn_at", null] }));
  });

  it("a long sickness that begins the day a leave was applied for: the page is on the leave applied for, still waiting, as the database has it", async () => {
    const a = actor({
      "rpc.staff_i_approve_leave": { data: ["sharma"] },
      "staff.select": { data: [{ id: "sharma", full_name: "Asha Sharma", left_on: null }] },
      "staff_leaves.select": {
        data: [
          { staff_id: "sharma", starts_on: "2026-12-01", ends_on: "2026-12-31", back_on: null, state: "approved", source: "emergency" },
          { staff_id: "sharma", starts_on: "2026-12-01", ends_on: "2027-03-31", back_on: null, state: "applied", source: "applied" },
        ],
      },
    });
    expect(await readLongLeavesIPlan(a, TODAY)).toEqual([{ staffId: "sharma", name: "Asha Sharma", startsOn: "2026-12-01", endsOn: "2027-03-31", waiting: true, arranges: false }]);
  });

  it("whoever arranges cover keeps a leave once Apply handed over her classes in their Sections, though none of her lessons then runs", async () => {
    const a = actor({
      "rpc.sections_i_arrange": { data: ["s3a"] },
      "sections.select": once([{ id: "s3a" }, { id: "s4a" }]),
      "staff_absences.select": once([
        { id: "a1", staff_id: "sharma", starts_on: "2026-12-01", ends_on: "2027-03-31" },
        { id: "a2", staff_id: "rao", starts_on: "2026-12-01", ends_on: "2027-03-31" },
      ]),
      // Hers end the day before her leave and start again the day after; Ms Rao's 4-A English was handed over too.
      "lessons.select": once([
        { staff_id: "sharma", teaching_group_id: "g3a", valid_from: "2026-04-01", valid_to: "2026-11-30" },
        { staff_id: "sharma", teaching_group_id: "g3a", valid_from: "2027-04-01", valid_to: null },
        { staff_id: "rao", teaching_group_id: "g4a", valid_from: "2026-04-01", valid_to: "2026-11-30" },
      ]),
      "leave_plan_changes.select": once([
        { id: "c1", absence_id: "a1", teaching_group_id: "g3a", section_id: null },
        { id: "c2", absence_id: "a2", teaching_group_id: "g4a", section_id: null },
      ]),
      "teaching_group_sections.select": once([
        { teaching_group_id: "g3a", section_id: "s3a" },
        { teaching_group_id: "g4a", section_id: "s4a" },
      ]),
      "staff.select": { data: [{ id: "sharma", full_name: "Asha Sharma" }] },
    });
    expect(await readLongLeavesIArrange(a, TODAY)).toEqual([{ staffId: "sharma", name: "Asha Sharma", startsOn: "2026-12-01", endsOn: "2027-03-31", waiting: false }]);
    const changes = (a.supabase as unknown as { callsFor: (t: string) => CallRecord[] }).callsFor("leave_plan_changes");
    expect(changes).toContainEqual(expect.objectContaining({ method: "in", args: ["absence_id", ["a1", "a2"]] }));
  });

  it("once Mrs Rao sets a plan from 10 days, Mrs Sharma's 12-day leave is on the list of whoever approves her leave and of whoever arranges her substitutions; a 9-day leave is not", async () => {
    const tenDays = { data: [{ key: "long_leave_plan_days", value: 10 }] };
    const approver = actor({
      "rpc.staff_i_approve_leave": { data: ["sharma", "verma"] },
      "staff.select": {
        data: [
          { id: "sharma", full_name: "Asha Sharma", left_on: null },
          { id: "verma", full_name: "Amit Verma", left_on: null },
        ],
      },
      "staff_leaves.select": {
        data: [
          { staff_id: "sharma", starts_on: "2026-12-01", ends_on: "2026-12-12", back_on: null, state: "approved" },
          { staff_id: "verma", starts_on: "2026-12-01", ends_on: "2026-12-09", back_on: null, state: "approved" },
        ],
      },
      "school_settings.select": tenDays,
    });
    expect(await readLongLeavesIApprove(approver, TODAY)).toEqual([
      { staffId: "sharma", name: "Asha Sharma", startsOn: "2026-12-01", endsOn: "2026-12-12", waiting: false },
    ]);
    const arranger = actor({
      "rpc.sections_i_arrange": { data: ["s3a"] },
      "sections.select": once([{ id: "s3a" }]),
      "staff_absences.select": once([
        { id: "a1", staff_id: "sharma", starts_on: "2026-12-01", ends_on: "2026-12-12" },
        { id: "a2", staff_id: "verma", starts_on: "2026-12-01", ends_on: "2026-12-09" },
      ]),
      "lessons.select": once([
        { staff_id: "sharma", teaching_group_id: "g3a", valid_from: "2026-04-01", valid_to: null },
        { staff_id: "verma", teaching_group_id: "g3a", valid_from: "2026-04-01", valid_to: null },
      ]),
      "teaching_group_sections.select": once([{ teaching_group_id: "g3a", section_id: "s3a" }]),
      "staff.select": { data: [{ id: "sharma", full_name: "Asha Sharma" }] },
      "school_settings.select": tenDays,
    });
    expect(await readLongLeavesIArrange(arranger, TODAY)).toEqual([
      { staffId: "sharma", name: "Asha Sharma", startsOn: "2026-12-01", endsOn: "2026-12-12", waiting: false },
    ]);
    // With the usual setting the same 12 days have no plan.
    const usual = actor({
      "rpc.staff_i_approve_leave": { data: ["sharma"] },
      "staff.select": { data: [{ id: "sharma", full_name: "Asha Sharma", left_on: null }] },
      "staff_leaves.select": { data: [{ staff_id: "sharma", starts_on: "2026-12-01", ends_on: "2026-12-12", back_on: null, state: "approved" }] },
    });
    expect(await readLongLeavesIApprove(usual, TODAY)).toEqual([]);
  });

  it("someone who arranges no cover reads no absences", async () => {
    const a = actor({ "rpc.sections_i_arrange": { data: [] } });
    expect(await readLongLeavesIArrange(a, TODAY)).toEqual([]);
    expect((a.supabase as unknown as { callsFor: (t: string) => CallRecord[] }).callsFor("staff_absences")).toEqual([]);
  });

  it("lists each leave once, an approver's line first since it knows whether it still waits", async () => {
    const a = actor({
      "rpc.staff_i_approve_leave": { data: ["sharma"] },
      "rpc.sections_i_arrange": { data: ["s3a"] },
      "sections.select": once([{ id: "s3a" }]),
      "staff.select": (chain) =>
        arg(chain, "select")?.[0] === "id, full_name, left_on"
          ? { data: [{ id: "sharma", full_name: "Asha Sharma", left_on: null }] }
          : { data: [{ id: "sharma", full_name: "Asha Sharma" }] },
      "staff_leaves.select": { data: [{ staff_id: "sharma", starts_on: "2026-12-01", ends_on: "2027-03-31", back_on: null, state: "approved" }] },
      "staff_absences.select": once([{ id: "a1", staff_id: "sharma", starts_on: "2026-12-01", ends_on: "2027-03-31" }]),
      "lessons.select": once([{ staff_id: "sharma", teaching_group_id: "g3a", valid_from: "2026-04-01", valid_to: null }]),
      "teaching_group_sections.select": once([{ teaching_group_id: "g3a", section_id: "s3a" }]),
    });
    expect(await readLongLeavesIPlan(a, TODAY)).toEqual([
      { staffId: "sharma", name: "Asha Sharma", startsOn: "2026-12-01", endsOn: "2027-03-31", waiting: false, arranges: true },
    ]);
  });
});

describe("the plan for one long leave", () => {
  const SHARMA: LongLeave = { staffId: "sharma", name: "Asha Sharma", startsOn: "2026-12-01", endsOn: "2027-03-31", waiting: false };
  const lesson = (id: string, staff: string, group: string, weekday: number, period: string) => ({
    id,
    period_id: period,
    weekday,
    teaching_group_id: group,
    staff_id: staff,
    room_id: null,
    valid_from: "2026-04-01",
    valid_to: null,
  });
  const TIMETABLE: MockResponses = {
    "academic_sessions.select": { data: [{ id: "y26", name: "2026-27", starts_on: "2026-04-01", ends_on: "2027-03-31" }] },
    "timetable_periods.select": { data: [{ id: "p1", name: "Period 1", starts_at: "08:00:00", ends_at: "08:40:00" }] },
    "lessons.select": once([
      lesson("l1", "sharma", "g3a", 1, "p1"),
      lesson("l2", "sharma", "g3a", 3, "p1"),
      lesson("l3", "verma", "gm3a", 1, "p2"),
      lesson("l4", "verma", "gm3a", 2, "p1"),
      lesson("l5", "rao", "g4a", 1, "p1"),
      lesson("l6", "nair", "g4b", 2, "p2"),
    ]),
    "teaching_groups.select": once([
      { id: "g3a", kind: "whole_section", name: null, subject_id: "english", closed_on: null },
      { id: "gm3a", kind: "whole_section", name: null, subject_id: "maths", closed_on: null },
      { id: "g4a", kind: "whole_section", name: null, subject_id: "english", closed_on: null },
      { id: "g4b", kind: "whole_section", name: null, subject_id: "english", closed_on: null },
    ]),
    "sections.select": once([
      { id: "s3a", name: "A", class_level_id: "c3" },
      { id: "s4a", name: "A", class_level_id: "c4" },
      { id: "s4b", name: "B", class_level_id: "c4" },
    ]),
    "class_levels.select": once([
      { id: "c3", name: "Class 3", short_name: "3" },
      { id: "c4", name: "Class 4", short_name: "4" },
    ]),
    "subjects.select": once([
      { id: "english", name: "English" },
      { id: "maths", name: "Maths" },
    ]),
    "rooms.select": once([]),
    "teaching_group_sections.select": once([
      { teaching_group_id: "g3a", section_id: "s3a" },
      { teaching_group_id: "gm3a", section_id: "s3a" },
      { teaching_group_id: "g4a", section_id: "s4a" },
      { teaching_group_id: "g4b", section_id: "s4b" },
    ]),
    "staff.select": once([
      { id: "sharma", full_name: "Asha Sharma", email: null, role: "teacher", left_on: null },
      { id: "verma", full_name: "Amit Verma", email: null, role: "teacher", left_on: null },
      { id: "rao", full_name: "Neha Rao", email: null, role: "teacher", left_on: null },
      { id: "nair", full_name: "Ravi Nair", email: null, role: "teacher", left_on: null },
      { id: "office", full_name: "Office", email: null, role: "admin", left_on: null },
    ]),
    "responsibility_assignments.select": (chain) =>
      once(arg(chain, "eq", "code")?.[1] === "class_teacher" ? [{ staff_id: "sharma", section_id: "s3a", valid_from: "2026-04-01", valid_to: null }] : [])(chain),
    "rpc.staff_on_leave": { data: [{ staff_id: "nair", full_name: "Ravi Nair", starts_on: "2026-11-20", ends_on: "2027-01-10", half: false }] },
    "substitutions.select": once([]),
    "school_settings.select": { data: [] },
  };

  // The plan reads the arranged substitutions by their lesson, day and substitute; the month's count reads other columns.
  const booked = (lessonId: string): MockResponses => ({
    ...TIMETABLE,
    "substitutions.select": (chain) =>
      once(arg(chain, "select")?.[0] === "id, lesson_id, on_date, staff_id" ? [{ id: "s1", lesson_id: lessonId, on_date: "2026-12-07", staff_id: "verma" }] : [])(chain),
  });
  const taker = async (responses: MockResponses) => {
    const got = await readLongLeavePlan(actor(responses), SHARMA, TODAY, []);
    return got.kind === "plan" ? (got.plan.groups[0]?.takenBy?.staffId ?? null) : "no plan";
  };

  it("suggests Mr Nair again once his own leave, over since 10 January, is behind him", async () => {
    vi.stubEnv("LONG_LEAVE_PLAN", "on");
    // Asked about all of her leave, the database still answers with his.
    const got = async (today: string) => {
      const page = await readLongLeavePlan(actor({ ...TIMETABLE, "lessons.select": once([lesson("l1", "sharma", "g3a", 1, "p1"), lesson("l6", "nair", "g4b", 2, "p2")]) }), SHARMA, today, []);
      return page.kind === "plan" ? (page.plan.groups[0]?.takenBy?.staffId ?? null) : "no plan";
    };
    expect(await got("2027-01-10")).toBeNull();
    expect(await got("2027-01-11")).toBe("nair");
  });

  it("does not suggest Mr Verma for her class when he is booked as a substitute in that period on a day of her leave (#1136)", async () => {
    expect(await taker(booked("l5"))).toBeNull();
  });

  it("still suggests him when the booking is for one of her own classes, which Apply calls off", async () => {
    expect(await taker(booked("l1"))).toBe("verma");
  });

  it("reads the substitutions of the days still to be handed over: from her first day, or from tomorrow once she is away, to her last", async () => {
    const asked = async (today: string) => {
      const a = actor(TIMETABLE);
      await readLongLeavePlan(a, SHARMA, today, []);
      const calls = (a.supabase as unknown as { callsFor: (t: string) => CallRecord[] }).callsFor("substitutions");
      // The plan's own read is the last of the two; the other counts the month's substitutions.
      return ["gte", "lte"].map((m) => calls.filter((c) => c.method === m && c.args[0] === "on_date").at(-1)?.args[1]);
    };
    expect(await asked(TODAY)).toEqual(["2026-12-01", "2027-03-31"]);
    expect(await asked("2027-01-12")).toEqual(["2027-01-13", "2027-03-31"]);
  });

  it("leaves out a substitution that was called off, so it books nobody", async () => {
    const a = actor(TIMETABLE);
    await readLongLeavePlan(a, SHARMA, TODAY, []);
    const calls = (a.supabase as unknown as { callsFor: (t: string) => CallRecord[] }).callsFor("substitutions");
    // Both reads of the table ask for it: the month's count and the plan's own.
    expect(calls.filter((c) => c.method === "is" && c.args[0] === "cancelled_at" && c.args[1] === null)).toHaveLength(2);
  });

  it("gives her class to someone free in its periods who teaches its Section, stands them in as Class teacher, and leaves nothing over", async () => {
    const a = actor(TIMETABLE);
    expect(await readLongLeavePlan(a, SHARMA, TODAY, [])).toEqual({
      kind: "plan",
      leave: SHARMA,
      session: { name: "2026-27", endsOn: "2027-03-31" },
      from: "2026-12-01",
      plan: {
        groups: [{ groupId: "g3a", label: "English, 3-A", periodsAWeek: 2, takenBy: { staffId: "verma", name: "Amit Verma", knows: "section" } }],
        classTeacher: [{ sectionId: "s3a", label: "3-A", standIn: { staffId: "verma", name: "Amit Verma", periodsAWeek: 2 } }],
        periodsLeft: 0,
      },
      partlyFree: [],
      groupWords: { g3a: { subject: "English", sections: "3-A" } },
      groupSections: { g3a: ["s3a"] },
      rules: { maxADay: 2, principal: "never", order: "knows_the_class" },
      applied: [],
      applyFrom: "2026-12-01",
      leavesOn: null,
    });
    // Who else is away is asked for the leave's first 63 days, the most staff_on_leave() answers.
    expect((a.supabase as unknown as { callsFor: (t: string) => CallRecord[] }).callsFor("rpc.staff_on_leave")).toEqual([
      expect.objectContaining({ args: [{ p_school: SCHOOL, p_from: "2026-12-01", p_to: "2027-02-01" }] }),
    ]);
  });

  it("names her last day at the school only when it falls within her leave, since nothing goes back to her after it", async () => {
    const leaving = (leftOn: string) =>
      actor({
        ...TIMETABLE,
        "staff.select": once([
          { id: "sharma", full_name: "Asha Sharma", email: null, role: "teacher", left_on: leftOn },
          { id: "verma", full_name: "Amit Verma", email: null, role: "teacher", left_on: null },
          { id: "rao", full_name: "Neha Rao", email: null, role: "teacher", left_on: null },
        ]),
      });
    expect(await readLongLeavePlan(leaving("2027-02-28"), SHARMA, TODAY, [])).toMatchObject({ kind: "plan", leavesOn: "2027-02-28" });
    expect(await readLongLeavePlan(leaving("2027-03-31"), SHARMA, TODAY, [])).toMatchObject({ kind: "plan", leavesOn: "2027-03-31" });
    expect(await readLongLeavePlan(leaving("2027-04-30"), SHARMA, TODAY, [])).toMatchObject({ kind: "plan", leavesOn: null });
  });

  it("shows what Apply handed over, by whom and when, and plans only the rest", async () => {
    const a = actor({
      ...TIMETABLE,
      "leave_plan_changes.select": once([
        { id: "c2", kind: "class_teacher", teaching_group_id: null, section_id: "s3a", staff_id: "rao", from_on: "2026-12-01", to_on: "2027-03-31", applied_by: "verma", applied_at: "2026-11-21T08:00:00+00:00", ended_on: null },
        { id: "c1", kind: "group", teaching_group_id: "g3a", section_id: null, staff_id: "rao", from_on: "2026-12-01", to_on: "2027-03-31", applied_by: "verma", applied_at: "2026-11-21T08:00:00+00:00", ended_on: null },
      ]),
    });
    const got = await readLongLeavePlan(a, SHARMA, TODAY, []);
    expect(got).toMatchObject({
      kind: "plan",
      plan: { groups: [], classTeacher: [], periodsLeft: 0 },
      groupSections: {},
      applied: [
        { id: "c1", kind: "group", label: "English, 3-A", name: "Neha Rao", fromOn: "2026-12-01", toOn: "2027-03-31", byName: "Amit Verma" },
        { id: "c2", kind: "class_teacher", label: "3-A", name: "Neha Rao", byName: "Amit Verma" },
      ],
    });
    // Her rows that began within the leave's days, so a leave ended early keeps what was handed over until its own last day.
    const calls = (a.supabase as unknown as { callsFor: (t: string) => CallRecord[] }).callsFor("leave_plan_changes");
    expect(calls).toContainEqual(expect.objectContaining({ method: "eq", args: ["leave_staff_id", "sharma"] }));
    expect(calls).toContainEqual(expect.objectContaining({ method: "gte", args: ["from_on", "2026-12-01"] }));
    expect(calls).toContainEqual(expect.objectContaining({ method: "lte", args: ["from_on", "2027-03-31"] }));
    expect(calls).not.toContainEqual(expect.objectContaining({ method: "lte", args: ["to_on", expect.anything()] }));
  });

  it("counts what Apply handed Mrs Rao towards her extra periods on Monday, so she is not suggested for a third (#1598)", async () => {
    const hers = (id: string, group: string, period: string) => ({ ...lesson(id, "rao", group, 1, period), valid_from: "2026-12-01" });
    const change = { kind: "group", section_id: null, staff_id: "rao", from_on: "2026-12-01", to_on: "2027-03-31", applied_by: "verma", applied_at: "2026-11-21T08:00:00+00:00", ended_on: null };
    const handed = ["g3b", "g3c"];
    const got = await readLongLeavePlan(
      actor({
        ...TIMETABLE,
        "lessons.select": once([lesson("l1", "sharma", "g3a", 1, "p1"), hers("x1", "g3b", "p2"), hers("x2", "g3c", "p3")]),
        "teaching_groups.select": once(["g3a", ...handed].map((id) => ({ id, kind: "whole_section", name: null, subject_id: "english", closed_on: null }))),
        "teaching_group_sections.select": once(["g3a", ...handed].map((id) => ({ teaching_group_id: id, section_id: "s3a" }))),
        "leave_plan_changes.select": once(handed.map((id, i) => ({ ...change, id: `c-${id}`, teaching_group_id: id, lesson_ids: [`x${i + 1}`] }))),
        "rpc.handed_over_periods": once(handed.map((id, i) => ({ ...change, leave_staff_id: "sharma", id: `c-${id}`, teaching_group_id: id, lesson_ids: [`x${i + 1}`] }))),
      }),
      SHARMA,
      TODAY,
      [],
    );
    expect(got).toMatchObject({ kind: "plan", plan: { groups: [{ groupId: "g3a", takenBy: null }], periodsLeft: 1 } });
  });

  it("still counts what Apply handed Mrs Rao after a room change, reading the recorded lesson that has ended by its id", async () => {
    const hers = (id: string, group: string, period: string, validFrom: string, validTo: string) => ({ ...lesson(id, "rao", group, 1, period), valid_from: validFrom, valid_to: validTo });
    const change = { kind: "group", section_id: null, staff_id: "rao", from_on: "2026-12-01", to_on: "2027-03-31", applied_by: "verma", applied_at: "2026-11-21T08:00:00+00:00", ended_on: null };
    const running = [lesson("l1", "sharma", "g3a", 1, "p1"), hers("y1", "g3b", "p2", "2027-02-01", "2027-03-31"), hers("x2", "g3c", "p3", "2026-12-01", "2027-03-31")];
    // x1, the lesson Apply gave her, ended on 31 January: the session's lessons from today in February no longer hold it.
    const recorded = [hers("x1", "g3b", "p2", "2026-12-01", "2027-01-31"), running[2]!];
    const a = actor({
      ...TIMETABLE,
      "lessons.select": (chain) => once(arg(chain, "in", "id") ? recorded : running)(chain),
      "teaching_groups.select": once(["g3a", "g3b", "g3c"].map((id) => ({ id, kind: "whole_section", name: null, subject_id: "english", closed_on: null }))),
      "teaching_group_sections.select": once(["g3a", "g3b", "g3c"].map((id) => ({ teaching_group_id: id, section_id: "s3a" }))),
      "leave_plan_changes.select": once([
        { ...change, id: "c1", teaching_group_id: "g3b", lesson_ids: ["x1"] },
        { ...change, id: "c2", teaching_group_id: "g3c", lesson_ids: ["x2"] },
      ]),
      "rpc.handed_over_periods": once([
        { ...change, leave_staff_id: "sharma", id: "c1", teaching_group_id: "g3b", lesson_ids: ["x1"] },
        { ...change, leave_staff_id: "sharma", id: "c2", teaching_group_id: "g3c", lesson_ids: ["x2"] },
      ]),
    });
    expect(await readLongLeavePlan(a, SHARMA, "2027-02-10", [])).toMatchObject({ kind: "plan", plan: { groups: [{ groupId: "g3a", takenBy: null }] } });
    const calls = (a.supabase as unknown as { callsFor: (t: string) => CallRecord[] }).callsFor("lessons");
    expect(calls).toContainEqual(expect.objectContaining({ method: "in", args: ["id", ["x1", "x2"]] }));
  });

  it("counts the classes another teacher's plan gave Mrs Rao for the same weeks towards her extra periods on Monday (#1743)", async () => {
    const hers = (id: string, group: string, period: string) => ({ ...lesson(id, "rao", group, 1, period), valid_from: "2026-12-01", valid_to: "2027-03-31" });
    // Mr Das is on leave too, and Apply on his plan gave Mrs Rao two Monday classes.
    const change = { kind: "group", section_id: null, staff_id: "rao", from_on: "2026-11-25", to_on: "2027-03-31", applied_by: "verma", applied_at: "2026-11-21T08:00:00+00:00", ended_on: null };
    const others = ["g3b", "g3c"].map((id, i) => ({ ...change, id: `c-${id}`, teaching_group_id: id, lesson_ids: [`x${i + 1}`] }));
    const a = actor({
      ...TIMETABLE,
      "lessons.select": once([lesson("l1", "sharma", "g3a", 1, "p1"), hers("x1", "g3b", "p2"), hers("x2", "g3c", "p3")]),
      "teaching_groups.select": once(["g3a", "g3b", "g3c"].map((id) => ({ id, kind: "whole_section", name: null, subject_id: "english", closed_on: null }))),
      "teaching_group_sections.select": once(["g3a", "g3b", "g3c"].map((id) => ({ teaching_group_id: id, section_id: "s3a" }))),
      // Mrs Kapoor (vice principal) approves Mrs Sharma's leave, not Mr Das's, and arranges no substitutions, so the table shows
      // her none of them (#1795); the function counts them for whoever sees a plan.
      "leave_plan_changes.select": once([]),
      "rpc.handed_over_periods": once(others.map((o) => ({ ...o, leave_staff_id: "das" }))),
    });
    expect(await readLongLeavePlan(a, SHARMA, TODAY, [])).toMatchObject({ kind: "plan", plan: { groups: [{ groupId: "g3a", takenBy: null }] }, applied: [] });
    const asked = (a.supabase as unknown as { callsFor: (t: string) => CallRecord[] }).callsFor("rpc.handed_over_periods");
    expect(asked).toContainEqual(expect.objectContaining({ args: [{ p_school: SCHOOL, p_from: "2026-12-01", p_to: "2027-03-31" }] }));
  });

  it("shows a class given back early until the day before it is hers again, and never one given back before it began", async () => {
    const change = { kind: "group", section_id: null, staff_id: "rao", from_on: "2026-12-01", to_on: "2027-03-31", applied_by: "verma", applied_at: "2026-11-21T08:00:00+00:00" };
    const a = actor({
      ...TIMETABLE,
      "leave_plan_changes.select": once([
        { ...change, id: "c1", teaching_group_id: "g3a", ended_on: "2027-02-15" },
        { ...change, id: "c2", kind: "class_teacher", teaching_group_id: null, section_id: "s3a", ended_on: "2026-12-01" },
      ]),
    });
    const got = await readLongLeavePlan(a, SHARMA, TODAY, []);
    expect(got).toMatchObject({ kind: "plan", applied: [{ id: "c1", fromOn: "2026-12-01", toOn: "2027-02-14" }] });
    expect(got.kind === "plan" ? got.applied.length : 0).toBe(1);
  });

  it("plans a leave already under way from today: today's session, Class teachers and who else is away", async () => {
    const a = actor({
      ...TIMETABLE,
      "academic_sessions.select": {
        data: [
          { id: "y27", name: "2027-28", starts_on: "2027-04-01", ends_on: "2028-03-31" },
          { id: "y26", name: "2026-27", starts_on: "2026-04-01", ends_on: "2027-03-31" },
        ],
      },
    });
    const running: LongLeave = { ...SHARMA, startsOn: "2027-03-01", endsOn: "2027-06-30" };
    const got = await readLongLeavePlan(a, running, "2027-05-10", []);
    // Apply would hand over from tomorrow: today's lessons keep their teacher.
    expect(got).toMatchObject({ kind: "plan", session: { name: "2027-28" }, from: "2027-05-10", applyFrom: "2027-05-11" });
    const calls = (a.supabase as unknown as { callsFor: (t: string) => CallRecord[] }).callsFor;
    expect(calls("academic_sessions")).toContainEqual(expect.objectContaining({ method: "lte", args: ["starts_on", "2027-06-30"] }));
    expect(calls("academic_sessions")).toContainEqual(expect.objectContaining({ method: "gte", args: ["ends_on", "2027-05-10"] }));
    expect(calls("responsibility_assignments")).toContainEqual(expect.objectContaining({ method: "lte", args: ["valid_from", "2027-05-10"] }));
    expect(calls("rpc.staff_on_leave")).toEqual([expect.objectContaining({ args: [{ p_school: SCHOOL, p_from: "2027-05-10", p_to: "2027-06-30" }] })]);
  });

  it("says there is nothing to plan when no session reaches her leave", async () => {
    const a = actor({ ...TIMETABLE, "academic_sessions.select": { data: [] } });
    expect(await readLongLeavePlan(a, SHARMA, TODAY, [])).toEqual({ kind: "nothing", leave: SHARMA });
  });
});
