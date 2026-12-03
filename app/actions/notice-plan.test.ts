import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import type { NoticePlan } from "@/lib/leaving/notice-plan";
import { NOTICE_PLAN_WORDS as W } from "@/lib/leaving/notice-plan-refusals";

/**
 * "Hand these over" on the admin's page of a leaving teacher, as a server
 * action with Supabase, "who is asking" and the plan's read mocked: only the
 * admin, the plan made again and compared with what the admin saw, a swap
 * sent only when the admin approved it, and the database's refusals in
 * words. What apply_notice_plan() hands over, and who may run it, is the
 * database's (migration 20261201120000, the tenant-isolation suite).
 */

const { mockStaffForAction, mockRevalidatePath, mockReadNoticePlan } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockReadNoticePlan: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/attendance/register", () => ({ todayInIndia: () => "2026-11-30" }));
vi.mock("@/app/[school]/calendar-reads", () => ({ schoolCalendars: async () => [] }));
vi.mock("@/app/[school]/admin/staff/[staffId]/notice-plan-read", () => ({ readNoticePlan: mockReadNoticePlan }));

import { applyNoticePlan, giveTheRest } from "./notice-plan";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const GUPTA = id(2);
const VERMA = id(3);
const IYER = id(4);
const G6A = id(10);
const G6C = id(11);
const S6B = id(20);
const IYER_LESSON = id(30);
const P6 = id(40);

// Mr Verma takes 6-A; 6-C is Mrs Iyer's if one of her lessons moves to Period 6 on Monday; Mr Verma stands in for 6-B.
const PLAN = {
  handoverOn: "2027-01-01",
  groups: [
    { groupId: G6A, label: "Hindi, 6-A", periodsAWeek: 6, takenBy: { staffId: VERMA, name: "Mr Verma", knows: "subject" }, subjectId: "h", sectionIds: [], swap: null },
    {
      groupId: G6C,
      label: "Hindi, 6-C",
      periodsAWeek: 6,
      takenBy: null,
      subjectId: "h",
      sectionIds: [],
      swap: { staffId: IYER, name: "Mrs Iyer", moves: [{ lessonId: IYER_LESSON, groupId: id(12), label: "Hindi, 11-B", weekday: 1, fromPeriodId: id(41), toWeekday: 1, toPeriodId: P6 }] },
    },
  ],
  nextClassTeacher: [{ sectionId: S6B, label: "6-B", standIn: { staffId: VERMA, name: "Mr Verma", periodsAWeek: 6 } }],
  weeks: [],
  periodsLeft: 6,
  subjectNames: {},
  sectionLabels: {},
} as unknown as NoticePlan;

const WITHOUT_SWAP = { groups: [{ group: G6A, staff: VERMA, moves: [] }], posts: [{ section: S6B, staff: VERMA }] };
const WITH_SWAP = {
  groups: [...WITHOUT_SWAP.groups, { group: G6C, staff: IYER, moves: [{ lesson: IYER_LESSON, weekday: 1, period: P6 }] }],
  posts: WITHOUT_SWAP.posts,
};

function setup(role = "admin", rpc: { data: unknown; error: unknown } = { data: 3, error: null }) {
  const supabase = createMockSupabase({ user: { id: id(9) }, responses: { "rpc.apply_notice_plan": rpc } });
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: id(8), role, fullName: "Asha Admin", codes: [] } });
  mockReadNoticePlan.mockResolvedValue({ kind: "plan", leftOn: "2026-12-31", session: { name: "2026-27", endsOn: "2027-03-31" }, plan: PLAN, rules: {}, handedOver: [] });
  return supabase;
}

const rpcs = (db: ReturnType<typeof createMockSupabase>) => db.calls.filter((c) => c.method === "rpc").map((c) => [c.table, c.args[0]]);

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("handing over a leaving teacher's classes from the admin's page", () => {
  it("hands over what the admin saw, with Mrs Iyer's swap only because the admin approved it, and refreshes the pages", async () => {
    const db = setup();
    expect(await applyNoticePlan("sunrise", { staffId: GUPTA, swaps: [G6C], items: WITH_SWAP })).toEqual({ ok: true, applied: 3 });
    expect(rpcs(db)).toEqual([["rpc.apply_notice_plan", { p_staff: GUPTA, p_groups: WITH_SWAP.groups, p_class_teachers: WITH_SWAP.posts }]]);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("moves none of Mrs Iyer's lessons when the admin did not approve her swap", async () => {
    const db = setup();
    expect(await applyNoticePlan("sunrise", { staffId: GUPTA, swaps: [], items: WITHOUT_SWAP })).toEqual({ ok: true, applied: 3 });
    expect(rpcs(db)).toEqual([["rpc.apply_notice_plan", { p_staff: GUPTA, p_groups: WITHOUT_SWAP.groups, p_class_teachers: WITHOUT_SWAP.posts }]]);
  });

  it("hands over nothing when the plan has changed since the admin opened the page", async () => {
    const db = setup();
    expect(await applyNoticePlan("sunrise", { staffId: GUPTA, swaps: [], items: WITH_SWAP })).toEqual({ ok: false, error: W.changed });
    expect(rpcs(db)).toEqual([]);
  });

  it("is for the school's admin only: a teacher's press sends nothing", async () => {
    const db = setup("teacher");
    expect(await applyNoticePlan("sunrise", { staffId: GUPTA, swaps: [], items: WITHOUT_SWAP })).toEqual({ ok: false, error: W.notAdmin });
    expect(rpcs(db)).toEqual([]);
    expect(mockReadNoticePlan).not.toHaveBeenCalled();
  });

  it("puts the database's refusal into words", async () => {
    setup("admin", { data: null, error: { code: "23514", hint: "notice_plan_applied_already", message: "x" } });
    expect(await applyNoticePlan("sunrise", { staffId: GUPTA, swaps: [], items: WITHOUT_SWAP })).toEqual({ ok: false, error: W.applied });
  });
});

describe("Give her the rest: when the new Hindi teacher joins, the admin gives her everything nobody has taken", () => {
  const ARORA = id(5);
  // After Apply: 6-C and the Class teacher post of 6-B are left (the plan read leaves out what was handed over).
  function restSetup(role = "admin", rpc: { data: unknown; error: unknown } = { data: 2, error: null }) {
    const db = setup(role, rpc);
    const left = { ...PLAN, groups: PLAN.groups.filter((g) => g.groupId === G6C), nextClassTeacher: [{ sectionId: S6B, label: "6-B", standIn: null }] };
    mockReadNoticePlan.mockResolvedValue({ kind: "plan", leftOn: "2026-12-31", session: { name: "2026-27", endsOn: "2027-03-31" }, plan: left, rules: {}, handedOver: [], periodNames: {} });
    return { db };
  }
  const REST = { groups: [G6C], sections: [S6B] };

  it("gives the new teacher each class and Class teacher post left, with no swap, and refreshes the pages", async () => {
    const { db } = restSetup();
    expect(await giveTheRest("sunrise", { staffId: GUPTA, to: ARORA, swaps: [], rest: REST })).toEqual({ ok: true, applied: 2 });
    expect(rpcs(db)).toEqual([
      ["rpc.apply_notice_plan", { p_staff: GUPTA, p_groups: [{ group: G6C, staff: ARORA, moves: [] }], p_class_teachers: [{ section: S6B, staff: ARORA }] }],
    ]);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("gives nothing to a new teacher who joins after this session's timetable ends, and says why", async () => {
    const { db } = restSetup();
    const late = createMockSupabase({ user: { id: id(9) }, responses: { "staff.select": { data: { full_name: "Ms Arora", joined_on: "2027-04-01" }, error: null } } });
    mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase: late, schoolId: SCHOOL, slug: "sunrise", staffId: id(8), role: "admin", fullName: "Asha Admin", codes: [] } });
    void db;
    const result = await giveTheRest("sunrise", { staffId: GUPTA, to: ARORA, swaps: [], rest: REST });
    expect(result).toEqual({ ok: false, error: "Ms Arora joins after this session's timetable ends, so nothing would be left to give by then." });
    expect(late.calls.filter((c) => c.method === "rpc")).toEqual([]);
  });

  it("gives nothing when what is left has changed since the admin opened the page", async () => {
    const { db } = restSetup();
    expect(await giveTheRest("sunrise", { staffId: GUPTA, to: ARORA, swaps: [], rest: { groups: [G6A, G6C], sections: [S6B] } })).toEqual({ ok: false, error: W.changed });
    expect(rpcs(db)).toEqual([]);
  });

  it("is for the school's admin only", async () => {
    const { db } = restSetup("teacher");
    expect(await giveTheRest("sunrise", { staffId: GUPTA, to: ARORA, swaps: [], rest: REST })).toEqual({ ok: false, error: W.notAdmin });
    expect(rpcs(db)).toEqual([]);
  });

  it("never gives her classes back to the leaving teacher herself", async () => {
    const { db } = restSetup();
    expect(await giveTheRest("sunrise", { staffId: GUPTA, to: GUPTA, swaps: [], rest: REST })).toEqual({ ok: false, error: W.colleague });
    expect(rpcs(db)).toEqual([]);
  });

  it("puts the database's refusal into words, such as the new teacher already teaching in one of those periods", async () => {
    restSetup("admin", { data: null, error: { code: "23514", hint: "lesson_teacher_busy", message: "x" } });
    // #1181: Give her the rest has no swap to approve, so the refusal says only to choose someone else.
    expect(await giveTheRest("sunrise", { staffId: GUPTA, to: ARORA, swaps: [], rest: REST })).toEqual({ ok: false, error: W.restBusy });
  });
});
