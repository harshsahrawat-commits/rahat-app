import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * A child's leave on the child's page for staff (docs/children-leave.md), as
 * server actions with Supabase and "who is asking" mocked: the checks before
 * anything is sent, a child and a leave of the school in the address, what
 * the three database functions are asked, their refusals in words, and the
 * child's leaves answered afterwards. Who may record and take back is the
 * database's (migration 20261122060000, the tenant-isolation suite).
 */

const { mockStaffForAction, mockRevalidatePath } = vi.hoisted(() => ({ mockStaffForAction: vi.fn(), mockRevalidatePath: vi.fn() }));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

import { giveChildLeaveReason, recordChildLeave, takeBackChildLeave } from "./child-leave";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const CHILD = id(2);
const ME = id(7);
const USER = id(3);
const LEAVE = id(8);
const KEY = id(9);
const NOW = new Date("2026-11-19T05:00:00Z");

const ROW = {
  id: LEAVE,
  student_id: CHILD,
  starts_on: "2026-11-20",
  ends_on: "2026-11-22",
  ends_on_was: null,
  reason: "family",
  note: "Mother phoned",
  reason_given_at: null,
  reason_given_source: null,
  reason_given_by_user_id: null,
  reason_given_by_name: null,
  reason_note: null,
  source: "school",
  told_by_user_id: USER,
  told_by_name: "Ritu Sharma",
  told_at: "2026-11-19T05:00:00Z",
  withdrawn_at: null,
  shortened_at: null,
  taken_back_source: null,
  taken_back_by_user_id: null,
  taken_back_by_name: null,
};

function setup(responses: MockResponses = {}) {
  const supabase = createMockSupabase({
    user: { id: USER },
    responses: {
      "students.select": { data: { id: CHILD, full_name: "Aarav Mehta" }, error: null },
      "student_leaves.select": (chain) =>
        chain.some((c) => c.method === "maybeSingle") ? { data: { id: LEAVE, students: { full_name: "Aarav Mehta" } }, error: null } : { data: [ROW], error: null },
      "rpc.tell_child_leave": { data: LEAVE, error: null },
      "rpc.give_child_leave_reason": { data: null, error: null },
      "rpc.withdraw_child_leave": { data: null, error: null },
      ...responses,
    },
  });
  mockStaffForAction.mockResolvedValue({
    ok: true,
    actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: ME, userId: USER, role: "teacher", fullName: "Ritu Sharma", codes: [] },
  });
  return supabase;
}

const INPUT = { studentId: CHILD, requestKey: KEY, startsOn: "2026-11-20", endsOn: "2026-11-22", reason: "family", words: " Mother phoned " };
const rpcs = (db: ReturnType<typeof createMockSupabase>) => db.calls.filter((c) => c.method === "rpc").map((c) => [c.table, c.args[0]]);

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
});

describe("recording a leave a parent phoned in", () => {
  it("asks tell_child_leave() for the school in the address, and answers the child's leaves as the person reads them", async () => {
    const db = setup();
    const done = await recordChildLeave("sunrise", INPUT);
    expect(done).toMatchObject({ ok: true, leaves: [{ id: LEAVE, studentId: CHILD, source: "school", toldByMe: true, takenBackByMe: false, note: "Mother phoned" }] });
    expect(rpcs(db)).toEqual([
      ["rpc.tell_child_leave", { p_school: SCHOOL, p_student: CHILD, p_starts: "2026-11-20", p_ends: "2026-11-22", p_reason: "family", p_note: "Mother phoned", p_key: KEY }],
    ]);
    expect(db.callsFor("students")).toContainEqual({ table: "students", method: "eq", args: ["school_id", SCHOOL] });
    expect(mockRevalidatePath.mock.calls.map((c) => c[0])).toEqual([`/sunrise/students/${CHILD}`, "/sunrise/your-class"]);
  });

  it("refuses the days, the reason and the words before the database is asked, naming the field and the child", async () => {
    const db = setup();
    expect(await recordChildLeave("sunrise", { ...INPUT, startsOn: "2026-11-18" })).toEqual({
      ok: false,
      error: "Choose days from today on, with the last day on or after the first.",
      field: "startsOn",
    });
    expect(await recordChildLeave("sunrise", { ...INPUT, reason: "other", words: "" })).toEqual({ ok: false, error: "Say why, in up to 500 characters.", field: "words" });
    expect(await recordChildLeave("sunrise", { ...INPUT, reason: "" })).toEqual({
      ok: false,
      error: "Choose a reason. Only a leave that starts today can have its reason told later.",
      field: "reason",
    });
    expect(rpcs(db)).toEqual([]);
  });

  it("refuses a child of another school, a made-up id and a telling with no key", async () => {
    const db = setup({ "students.select": { data: null, error: null } });
    expect(await recordChildLeave("sunrise", INPUT)).toEqual({ ok: false, error: "That child isn't on the school's roll." });
    expect(await recordChildLeave("sunrise", { ...INPUT, studentId: "aarav" })).toEqual({ ok: false, error: "That child isn't on the school's roll." });
    expect(await recordChildLeave("sunrise", { ...INPUT, requestKey: "" })).toEqual({ ok: false, error: "Something went wrong. Reload the page and try again." });
    expect(rpcs(db)).toEqual([]);
  });

  it("says who records a leave when the database refuses the person, and the other refusals in words", async () => {
    setup({ "rpc.tell_child_leave": { data: null, error: { code: "42501", hint: "child_leave_not_yours" } } });
    expect(await recordChildLeave("sunrise", INPUT)).toEqual({ ok: false, error: "Recording a leave is for the child's Class teacher, the office and the admin." });
    setup({ "rpc.tell_child_leave": { data: null, error: { code: "23P01", hint: "child_leave_overlap" } } });
    expect(await recordChildLeave("sunrise", INPUT)).toEqual({
      ok: false,
      error: "The school already holds a leave for Aarav on some of those days. Take that one back first, or choose other days.",
      field: "startsOn",
    });
    setup({ "rpc.tell_child_leave": { data: null, error: { code: "XX000", message: "boom" } } });
    expect(await recordChildLeave("sunrise", INPUT)).toEqual({ ok: false, error: "Couldn't save right now. Try again in a moment." });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("puts the gate's refusals into words", async () => {
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "sign_in" });
    expect(await recordChildLeave("sunrise", INPUT)).toEqual({ ok: false, error: "Sign in again." });
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "not_staff" });
    expect(await recordChildLeave("sunrise", INPUT)).toEqual({ ok: false, error: "Recording a leave is for the child's Class teacher, the office and the admin." });
  });

  it("still answers ok when the leaves cannot be read again, with no list rather than an empty one: the leave is saved", async () => {
    setup({ "student_leaves.select": { data: null, error: { message: "down" } } });
    expect(await recordChildLeave("sunrise", INPUT)).toEqual({ ok: true, leaves: null });
  });

  it("reads a leave as told by a colleague when another sign-in told it", async () => {
    setup({ "student_leaves.select": { data: [{ ...ROW, told_by_user_id: id(4), taken_back_source: "school", taken_back_by_user_id: USER, taken_back_by_name: "Ritu Sharma", withdrawn_at: "2026-11-19T06:00:00Z" }], error: null } });
    expect(await recordChildLeave("sunrise", INPUT)).toMatchObject({ ok: true, leaves: [{ toldByMe: false, takenBackByMe: true }] });
  });
});

describe("taking a leave back", () => {
  const input = { studentId: CHILD, leaveId: LEAVE };

  it("asks withdraw_child_leave() for a leave of this child at this school, with no day", async () => {
    const db = setup();
    expect(await takeBackChildLeave("sunrise", input)).toMatchObject({ ok: true, leaves: [{ id: LEAVE }] });
    expect(rpcs(db)).toEqual([["rpc.withdraw_child_leave", { p_leave: LEAVE }]]);
    const found = db.callsFor("student_leaves").filter((c) => c.method === "eq").map((c) => c.args);
    expect(found).toEqual(expect.arrayContaining([["id", LEAVE], ["school_id", SCHOOL], ["student_id", CHILD]]));
    expect(mockRevalidatePath.mock.calls.map((c) => c[0])).toEqual([`/sunrise/students/${CHILD}`, "/sunrise/your-class"]);
  });

  it("says the leave isn't there for another school's leave, another child's and a made-up id, without asking", async () => {
    const db = setup({ "student_leaves.select": { data: null, error: null } });
    const gone = { ok: false, error: "That leave isn't there any more." };
    expect(await takeBackChildLeave("sunrise", input)).toEqual(gone);
    expect(await takeBackChildLeave("sunrise", { ...input, leaveId: "soon" })).toEqual(gone);
    expect(rpcs(db)).toEqual([]);
  });

  it("puts the database's refusals into words", async () => {
    setup({ "rpc.withdraw_child_leave": { data: null, error: { code: "22023", hint: "child_leave_over" } } });
    expect(await takeBackChildLeave("sunrise", input)).toMatchObject({ ok: false, error: "That leave is over, so there's nothing to take back." });
    setup({ "rpc.withdraw_child_leave": { data: null, error: { code: "42501", hint: "child_leave_unknown" } } });
    expect(await takeBackChildLeave("sunrise", input)).toMatchObject({ ok: false, error: "That leave isn't there any more." });
  });
});

describe("giving the reason of a leave told without one", () => {
  const input = { studentId: CHILD, leaveId: LEAVE, reason: "unwell", words: " Fever since last night " };

  it("asks give_child_leave_reason() for a leave of this child at this school, with the words trimmed", async () => {
    const db = setup();
    expect(await giveChildLeaveReason("sunrise", input)).toMatchObject({ ok: true, leaves: [{ id: LEAVE }] });
    expect(rpcs(db)).toEqual([["rpc.give_child_leave_reason", { p_leave: LEAVE, p_reason: "unwell", p_note: "Fever since last night" }]]);
    const found = db.callsFor("student_leaves").filter((c) => c.method === "eq").map((c) => c.args);
    expect(found).toEqual(expect.arrayContaining([["id", LEAVE], ["school_id", SCHOOL], ["student_id", CHILD]]));
    expect(mockRevalidatePath.mock.calls.map((c) => c[0])).toEqual([`/sunrise/students/${CHILD}`, "/sunrise/your-class"]);
  });

  it("refuses no reason and Other without words before anything is asked", async () => {
    const db = setup();
    expect(await giveChildLeaveReason("sunrise", { ...input, reason: "" })).toMatchObject({ ok: false, field: "reason" });
    expect(await giveChildLeaveReason("sunrise", { ...input, reason: "other", words: "" })).toEqual({ ok: false, error: "Say why, in up to 500 characters.", field: "words" });
    expect(rpcs(db)).toEqual([]);
  });

  it("says the leave isn't there for another school's leave or a made-up id, and puts the database's refusals into words", async () => {
    const db = setup({ "student_leaves.select": { data: null, error: null } });
    expect(await giveChildLeaveReason("sunrise", input)).toEqual({ ok: false, error: "That leave isn't there any more." });
    expect(await giveChildLeaveReason("sunrise", { ...input, leaveId: "soon" })).toEqual({ ok: false, error: "That leave isn't there any more." });
    expect(rpcs(db)).toEqual([]);
    setup({ "rpc.give_child_leave_reason": { data: null, error: { code: "22023", hint: "child_leave_reason_given" } } });
    expect(await giveChildLeaveReason("sunrise", input)).toMatchObject({ ok: false, error: "The school already has the reason for Aarav's leave." });
  });
});
