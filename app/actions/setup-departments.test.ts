import { beforeEach, describe, expect, it, vi } from "vitest";
import { ADMIN_COPY } from "@/app/[school]/admin/copy";
import { departmentsCopy } from "@/app/[school]/admin/departments/copy";
import { COULDNT_REACH } from "@/lib/supabase/access";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * The Departments actions (School set-up › Departments, D2) with Supabase,
 * the admin gate and the events ledger mocked. The database's own rules
 * (only the admin writes, a switched-on department never has a day with
 * nobody, the Office never off, work goes only to a department that is on)
 * are proven in the RLS suite; here: the checks that come first, what is
 * written, the events ledger, and how each refusal is put into words.
 */

const { mockGateAdmin, mockRevalidatePath, mockRecordEvent } = vi.hoisted(() => ({
  mockGateAdmin: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockRecordEvent: vi.fn(),
}));
vi.mock("@/app/[school]/admin/action-gate", () => ({ gateAdmin: mockGateAdmin }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/events", () => ({ recordEvent: mockRecordEvent }));

import {
  addDepartment,
  addDepartmentJob,
  addDepartmentMember,
  endDepartmentMember,
  giveDepartmentJob,
  removeDepartmentMember,
  retireDepartmentJob,
  setDepartmentAccess,
  setDepartmentHead,
  switchDepartmentOff,
  switchDepartmentOn,
  takeBackDepartmentJob,
} from "./setup-departments";

const E = departmentsCopy().errors;
const SCHOOL = "school-1";
const NOT_ADMIN = "Only your school's admin can change this.";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const FINANCE = id(1);
const OFFICE = id(2);
const HR = id(3);
const PERSON = id(4);
const MEMBER = id(5);
const JOB = id(6);

const refused = (hint: string, details?: object) => ({
  error: { code: "23514", message: "refused", hint, ...(details ? { details: JSON.stringify(details) } : {}) },
});

const departments: Record<string, { id: string; name: string; built_in_key: string | null; is_on: boolean; work_goes_to: string | null }> = {
  [FINANCE]: { id: FINANCE, name: "Finance", built_in_key: "finance", is_on: true, work_goes_to: null },
  [OFFICE]: { id: OFFICE, name: "Office", built_in_key: "office", is_on: true, work_goes_to: null },
  [HR]: { id: HR, name: "HR", built_in_key: "hr", is_on: false, work_goes_to: null },
};

/** The department a read asks for by id, from the table above. */
function departmentRead(chain: CallRecord[]) {
  const asked = chain.find((c) => c.method === "eq" && c.args[0] === "id")?.args[1] as string | undefined;
  return { data: asked ? (departments[asked] ?? null) : null };
}

function setup(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "admin-user" }, responses: { "departments.select": departmentRead, ...responses } });
  mockGateAdmin.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "staff-admin" } });
  return supabase;
}

function callsOf(supabase: ReturnType<typeof setup>, table: string, method: string): CallRecord[] {
  return supabase.callsFor(table).filter((c) => c.method === method);
}

const member = (over: object = {}) => ({
  data: {
    id: MEMBER,
    department_id: FINANCE,
    staff_id: PERSON,
    valid_from: "2026-04-01",
    valid_to: null,
    is_head: false,
    head_from: null,
    head_to: null,
    carries_access: true,
    ...over,
  },
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("the checks that come first", () => {
  it("refuses a form that is wrong before asking who is asking", async () => {
    setup();
    expect(await addDepartment("sunrise", { name: " ", purpose: null })).toEqual({ ok: false, error: E.nameMissing, field: "name" });
    expect(await addDepartment("sunrise", { name: "x".repeat(41), purpose: null })).toMatchObject({ ok: false, field: "name" });
    expect(await addDepartment("sunrise", { name: "Hostel", purpose: "x".repeat(201) })).toMatchObject({ ok: false, field: "description" });
    expect(await addDepartmentMember("sunrise", FINANCE, { staffId: "nope", from: "2026-11-21" })).toMatchObject({ ok: false, field: "staff" });
    expect(await addDepartmentMember("sunrise", FINANCE, { staffId: PERSON, from: "21/11/2026" })).toMatchObject({ ok: false, field: "from" });
    expect(await endDepartmentMember("sunrise", MEMBER, "soon")).toMatchObject({ ok: false, field: "endsOn" });
    expect(await addDepartmentJob("sunrise", FINANCE, { name: "" })).toEqual({ ok: false, error: E.jobMissing, field: "name" });
    expect(await takeBackDepartmentJob("sunrise", "nope", JOB)).toEqual({ ok: false, error: E.gone });
    expect(mockGateAdmin).not.toHaveBeenCalled();
  });

  it("passes on the gate's refusal and writes nothing", async () => {
    const supabase = setup();
    mockGateAdmin.mockResolvedValue({ ok: false, error: NOT_ADMIN });
    expect(await switchDepartmentOn("sunrise", HR)).toEqual({ ok: false, error: NOT_ADMIN });
    expect(await setDepartmentHead("sunrise", MEMBER, true)).toEqual({ ok: false, error: NOT_ADMIN });
    expect(await setDepartmentAccess("sunrise", MEMBER, false)).toEqual({ ok: false, error: NOT_ADMIN });
    expect(supabase.calls).toEqual([]);
  });

  it("answers a failed read with couldn't reach, never no longer there, and a department of another school as gone", async () => {
    setup({ "departments.select": { error: { message: "down" } } });
    expect(await switchDepartmentOn("sunrise", HR)).toEqual({ ok: false, error: COULDNT_REACH });
    setup();
    expect(await switchDepartmentOn("sunrise", id(99))).toEqual({ ok: false, error: E.gone });
  });
});

describe("departments", () => {
  it("adds one of the school's own, switched off, last in the list, and records it", async () => {
    const supabase = setup({
      "departments.select": (chain) => (chain.some((c) => c.method === "limit") ? { data: [{ sort_order: 90 }] } : { data: null }),
      "departments.insert": { data: { id: id(10) } },
    });
    expect(await addDepartment("sunrise", { name: "  Hostel ", purpose: "Boarders and the mess" })).toEqual({ ok: true, id: id(10) });
    expect(callsOf(supabase, "departments", "insert")[0]!.args[0]).toEqual({
      school_id: SCHOOL,
      name: "Hostel",
      purpose: "Boarders and the mess",
      sort_order: 100,
    });
    expect(mockRecordEvent).toHaveBeenCalledWith(supabase, expect.objectContaining({ action: "department.added", entityId: id(10) }));
  });

  it("says a name the school already has under the name", async () => {
    setup({ "departments.select": { data: [] }, "departments.insert": { error: { code: "23505", message: "duplicate" } } });
    expect(await addDepartment("sunrise", { name: "Finance", purpose: null })).toEqual({ ok: false, error: E.nameTaken, field: "name" });
  });

  it("switches one on, and says which day it would have nobody when the database refuses", async () => {
    setup({ "departments.update": refused("department_needs_member", { department: "HR", from: "2026-12-01" }) });
    expect(await switchDepartmentOn("sunrise", HR)).toEqual({ ok: false, error: E.needsMember("HR", "1 December 2026") });
    expect(mockRecordEvent).not.toHaveBeenCalled();

    const supabase = setup({ "departments.update": { data: { id: HR } } });
    expect(await switchDepartmentOn("sunrise", HR)).toEqual({ ok: true });
    expect(callsOf(supabase, "departments", "update")[0]!.args[0]).toEqual({ is_on: true });
    expect(mockRecordEvent).toHaveBeenCalledWith(supabase, expect.objectContaining({ action: "department.switched_on" }));
  });

  it("never switches the Office off, and sends work only to a department that is on", async () => {
    const supabase = setup();
    expect(await switchDepartmentOff("sunrise", OFFICE, FINANCE)).toEqual({ ok: false, error: E.officeStaysOn("Office") });
    expect(await switchDepartmentOff("sunrise", FINANCE, HR)).toEqual({ ok: false, error: E.workGoesWhere, field: "value" });
    expect(await switchDepartmentOff("sunrise", FINANCE, FINANCE)).toEqual({ ok: false, error: E.workGoesWhere, field: "value" });
    expect(await switchDepartmentOff("sunrise", FINANCE, "nope")).toEqual({ ok: false, error: E.workGoesWhere, field: "value" });
    expect(callsOf(supabase, "departments", "update")).toEqual([]);
  });

  it("switches one off naming where its work goes, and for one already off records that its work moved", async () => {
    const supabase = setup({ "departments.update": { data: { id: FINANCE } } });
    expect(await switchDepartmentOff("sunrise", FINANCE, OFFICE)).toEqual({ ok: true });
    expect(callsOf(supabase, "departments", "update")[0]!.args[0]).toEqual({ is_on: false, work_goes_to: OFFICE });
    expect(mockRecordEvent).toHaveBeenCalledWith(supabase, expect.objectContaining({ action: "department.switched_off" }));

    const moved = setup({ "departments.update": { data: { id: HR } } });
    expect(await switchDepartmentOff("sunrise", HR, FINANCE)).toEqual({ ok: true });
    expect(mockRecordEvent).toHaveBeenLastCalledWith(moved, expect.objectContaining({ action: "department.work_moved" }));
  });

  it("puts the database's refusals to switch off into words", async () => {
    setup({ "departments.update": refused("department_takes_work") });
    expect(await switchDepartmentOff("sunrise", FINANCE, OFFICE)).toEqual({ ok: false, error: E.takesWork });
    setup({ "departments.update": { error: { code: "XX000", message: "boom" } } });
    expect(await switchDepartmentOff("sunrise", FINANCE, OFFICE)).toEqual({ ok: false, error: ADMIN_COPY.refusals.tryAgain });
  });
});

describe("who is in a department", () => {
  it("puts a member of staff in from a day, and records it", async () => {
    const supabase = setup({
      "staff.select": { data: { id: PERSON, full_name: "Ms Kapoor", email: null } },
      "department_members.insert": { data: { id: MEMBER } },
    });
    expect(await addDepartmentMember("sunrise", FINANCE, { staffId: PERSON, from: "2026-11-21" })).toEqual({ ok: true, id: MEMBER });
    expect(callsOf(supabase, "department_members", "insert")[0]!.args[0]).toEqual({
      school_id: SCHOOL,
      department_id: FINANCE,
      staff_id: PERSON,
      valid_from: "2026-11-21",
    });
    expect(mockRecordEvent).toHaveBeenCalledWith(supabase, expect.objectContaining({ action: "department.member_added" }));
  });

  it("refuses someone no longer on the staff, someone in it already, and a day after their last at the school", async () => {
    setup({ "staff.select": { data: null } });
    expect(await addDepartmentMember("sunrise", FINANCE, { staffId: PERSON, from: "2026-11-21" })).toEqual({
      ok: false,
      error: E.personGone,
      field: "staff",
    });
    setup({ "staff.select": { data: { id: PERSON } }, "department_members.insert": refused("department_member_twice") });
    expect(await addDepartmentMember("sunrise", FINANCE, { staffId: PERSON, from: "2026-11-21" })).toEqual({
      ok: false,
      error: E.memberTwice,
      field: "staff",
    });
    setup({ "staff.select": { data: { id: PERSON } }, "department_members.insert": refused("department_member_left") });
    expect(await addDepartmentMember("sunrise", FINANCE, { staffId: PERSON, from: "2026-11-21" })).toEqual({
      ok: false,
      error: E.memberLeft,
      field: "from",
    });
  });

  // Harsh, 26 December 2026: a person is in only one of the Office, Finance, HR and IT, and a teacher in none of them.
  it("says why a teacher, the admin or a clerk of the Office can't be put in Finance", async () => {
    const add = async (hint: string, details?: string) => {
      setup({ "staff.select": { data: { id: PERSON } }, "department_members.insert": { error: { code: "23514", hint, details } } });
      return addDepartmentMember("sunrise", FINANCE, { staffId: PERSON, from: "2026-11-21" });
    };
    expect(await add("department_not_for_teacher")).toEqual({ ok: false, error: "A teacher can't be in the Office, Finance, HR or IT. They can be in any other department.", field: "staff" });
    expect(await add("department_not_for_admin")).toEqual({
      ok: false,
      error: "The admin can't be in Finance, HR or IT. They can be in the Office and in any other department.",
      field: "staff",
    });
    expect(await add("department_one_of_operations", '{"key": "office", "department": "Office"}')).toEqual({
      ok: false,
      error: "They are in the Office, and a person is in only one of the Office, Finance, HR and IT at a time. End that place first, then put them in this one from the day after.",
      field: "staff",
    });
    // A place there that has not begun can't be ended, only removed.
    expect(await add("department_one_of_operations", '{"key": "office", "department": "Office", "from": "2026-12-01"}')).toEqual({
      ok: false,
      error: "They are to be in the Office from 1 December 2026, and a person is in only one of the Office, Finance, HR and IT at a time. Remove that place first.",
      field: "staff",
    });
    // One that ended already, met by a first day typed before that, or that has a last day to come: nothing to end.
    expect(await add("department_one_of_operations", '{"key": "office", "department": "Office", "to": "2026-11-20"}')).toEqual({
      ok: false,
      error: "They have a place in the Office up to 20 November 2026, and a person is in only one of the Office, Finance, HR and IT at a time. Put them in this one from the day after.",
      field: "staff",
    });
  });

  it("ends a place on its last day, never before it began, and says which day would be left with nobody", async () => {
    setup({ "department_members.select": member() });
    expect(await endDepartmentMember("sunrise", MEMBER, "2026-03-31")).toEqual({ ok: false, error: E.endBeforeStart, field: "endsOn" });
    // A day that is not on the calendar is refused before anything is read, not rolled into the next month.
    for (const bad of ["2026-02-30", "2026-13-01", "2026-11-31", "21-11-2026"]) {
      expect(await endDepartmentMember("sunrise", MEMBER, bad), bad).toEqual({ ok: false, error: E.badDate, field: "endsOn" });
    }

    setup({
      "department_members.select": member(),
      "department_members.update": refused("department_would_be_empty", { department: "Finance", key: "finance", from: "2026-12-12" }),
    });
    expect(await endDepartmentMember("sunrise", MEMBER, "2026-12-11")).toEqual({
      ok: false,
      error: E.wouldBeEmpty("Finance", "12 December 2026"),
      field: "endsOn",
    });
    setup({
      "department_members.select": member({ department_id: OFFICE }),
      "department_members.update": refused("department_would_be_empty", { department: "Office", key: "office", from: "2026-12-12" }),
    });
    expect(await endDepartmentMember("sunrise", MEMBER, "2026-12-11")).toEqual({
      ok: false,
      error: "The Office would have nobody in it who can sign in from 12 December 2026. The Office is always on and always has someone in it who can: put someone else in it first.",
      field: "endsOn",
    });
    // An Office the school renamed goes by the name it gave it.
    setup({
      "department_members.select": member({ department_id: OFFICE }),
      "department_members.update": refused("department_would_be_empty", { department: "Front desk", key: "office", from: "2026-12-12" }),
    });
    expect(await endDepartmentMember("sunrise", MEMBER, "2026-12-11")).toMatchObject({
      ok: false,
      error: expect.stringMatching(/^Front desk would have nobody in it who can sign in from 12 December 2026\. Front desk is always on/),
    });

    const supabase = setup({ "department_members.select": member(), "department_members.update": { data: { id: MEMBER } } });
    expect(await endDepartmentMember("sunrise", MEMBER, "2026-12-11")).toEqual({ ok: true });
    expect(callsOf(supabase, "department_members", "update")[0]!.args[0]).toEqual({ valid_to: "2026-12-11" });
    expect(mockRecordEvent).toHaveBeenCalledWith(
      supabase,
      expect.objectContaining({ action: "department.member_ended", payload: expect.objectContaining({ endsOn: "2026-12-11" }) }),
    );
  });

  it("removes only a place put in by mistake that has not yet begun; one that has stood is ended instead", async () => {
    const started = setup({ "department_members.select": member({ valid_from: "2020-01-01" }) });
    expect(await removeDepartmentMember("sunrise", MEMBER)).toEqual({ ok: false, error: E.startedAlready });
    expect(callsOf(started, "department_members", "delete")).toEqual([]);

    const supabase = setup({
      "department_members.select": member({ valid_from: "2999-01-01" }),
      "department_members.delete": { data: { id: MEMBER } },
    });
    expect(await removeDepartmentMember("sunrise", MEMBER)).toEqual({ ok: true });
    expect(callsOf(supabase, "department_members", "delete")).toHaveLength(1);
    // The database writes the removal's ledger line itself (migration 20261122040000), so the action writes none.
    expect(mockRecordEvent).not.toHaveBeenCalledWith(supabase, expect.objectContaining({ action: "department.member_removed" }));
  });

  it("names a head from today with days of their own, ends a headship on yesterday keeping its record, and does nothing twice", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-21T06:00:00Z"));
    try {
      const ok = { data: { id: MEMBER } };
      const changeOf = (supabase: ReturnType<typeof setup>) => callsOf(supabase, "department_members", "update")[0]!.args[0];

      setup({ "department_members.select": member(), "department_members.update": refused("department_head_taken") });
      expect(await setDepartmentHead("sunrise", MEMBER, true)).toEqual({ ok: false, error: E.headTaken });

      // In Finance since April, head from today: the head's days are their own, not the place's.
      const made = setup({ "department_members.select": member(), "department_members.update": ok });
      expect(await setDepartmentHead("sunrise", MEMBER, true)).toEqual({ ok: true });
      expect(changeOf(made)).toEqual({ is_head: true, head_from: "2026-11-21", head_to: null });
      expect(mockRecordEvent).toHaveBeenCalledWith(made, expect.objectContaining({ action: "department.head_set" }));

      // A place still to begin is head from its first day; one that has ended cannot be head.
      const later = setup({ "department_members.select": member({ valid_from: "2026-12-01" }), "department_members.update": ok });
      expect(await setDepartmentHead("sunrise", MEMBER, true)).toEqual({ ok: true });
      expect(changeOf(later)).toEqual({ is_head: true, head_from: "2026-12-01", head_to: null });
      setup({ "department_members.select": member({ valid_to: "2026-11-20" }) });
      expect(await setDepartmentHead("sunrise", MEMBER, true)).toEqual({ ok: false, error: E.placeEnded });

      // Already head: nothing is written.
      const already = setup({ "department_members.select": member({ is_head: true, head_from: "2026-04-01" }) });
      expect(await setDepartmentHead("sunrise", MEMBER, true)).toEqual({ ok: true });
      expect(callsOf(already, "department_members", "update")).toEqual([]);

      // "No longer head" ends a headship held since April on yesterday, so its record stays and someone can follow today.
      const ended = setup({ "department_members.select": member({ is_head: true, head_from: "2026-04-01" }), "department_members.update": ok });
      expect(await setDepartmentHead("sunrise", MEMBER, false)).toEqual({ ok: true });
      expect(changeOf(ended)).toEqual({ is_head: true, head_from: "2026-04-01", head_to: "2026-11-20" });
      expect(mockRecordEvent).toHaveBeenCalledWith(ended, expect.objectContaining({ action: "department.head_cleared" }));

      // One that begins today was never held, and is taken off.
      const fresh = setup({ "department_members.select": member({ is_head: true, head_from: "2026-11-21" }), "department_members.update": ok });
      expect(await setDepartmentHead("sunrise", MEMBER, false)).toEqual({ ok: true });
      expect(changeOf(fresh)).toEqual({ is_head: false, head_from: null, head_to: null });

      // A headship that ended is no headship today: "no longer head" writes nothing, and head again starts today,
      // with the earlier days kept in the ledger.
      const past = { is_head: true, head_from: "2026-04-01", head_to: "2026-06-30" };
      const idle = setup({ "department_members.select": member(past) });
      expect(await setDepartmentHead("sunrise", MEMBER, false)).toEqual({ ok: true });
      expect(callsOf(idle, "department_members", "update")).toEqual([]);
      const again = setup({ "department_members.select": member(past), "department_members.update": ok });
      expect(await setDepartmentHead("sunrise", MEMBER, true)).toEqual({ ok: true });
      expect(changeOf(again)).toEqual({ is_head: true, head_from: "2026-11-21", head_to: null });
      expect(mockRecordEvent).toHaveBeenCalledWith(
        again,
        expect.objectContaining({ payload: expect.objectContaining({ before: { headFrom: "2026-04-01", headTo: "2026-06-30" } }) }),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("unticks and ticks again the access a place in Finance carries, records it, and does nothing twice (D5)", async () => {
    // A department that carries no access (HR) has nothing to untick.
    const hr = setup({ "department_members.select": member({ department_id: HR }) });
    expect(await setDepartmentAccess("sunrise", MEMBER, false)).toEqual({ ok: false, error: E.noAccess });
    expect(callsOf(hr, "department_members", "update")).toEqual([]);

    // Everyone in the Office admits children, so it has nothing to untick either (Harsh, 26 December 2026).
    const office = setup({ "department_members.select": member({ department_id: OFFICE }) });
    expect(await setDepartmentAccess("sunrise", MEMBER, false)).toEqual({ ok: false, error: E.officeNoTick("Office") });
    expect(callsOf(office, "department_members", "update")).toEqual([]);

    const unticked = setup({ "department_members.select": member(), "department_members.update": { data: { id: MEMBER } } });
    expect(await setDepartmentAccess("sunrise", MEMBER, false)).toEqual({ ok: true });
    expect(callsOf(unticked, "department_members", "update")[0]!.args[0]).toEqual({ carries_access: false });
    expect(mockRecordEvent).toHaveBeenCalledWith(
      unticked,
      expect.objectContaining({
        action: "department.access_set",
        entityId: MEMBER,
        payload: { departmentId: FINANCE, staffId: PERSON, carriesAccess: false },
      }),
    );

    const ticked = setup({ "department_members.select": member({ carries_access: false }), "department_members.update": { data: { id: MEMBER } } });
    expect(await setDepartmentAccess("sunrise", MEMBER, true)).toEqual({ ok: true });
    expect(callsOf(ticked, "department_members", "update")[0]!.args[0]).toEqual({ carries_access: true });

    // Already as asked: nothing is written and nothing recorded.
    vi.clearAllMocks();
    const same = setup({ "department_members.select": member() });
    expect(await setDepartmentAccess("sunrise", MEMBER, true)).toEqual({ ok: true });
    expect(callsOf(same, "department_members", "update")).toEqual([]);
    expect(mockRecordEvent).not.toHaveBeenCalled();

    // A place that went in the meantime is gone, never a quiet success.
    setup({ "department_members.select": member(), "department_members.update": { data: null } });
    expect(await setDepartmentAccess("sunrise", MEMBER, false)).toEqual({ ok: false, error: E.gone });
  });
});

describe("named jobs", () => {
  const job = (over: object = {}) => ({
    data: { id: JOB, department_id: FINANCE, name: "Fee desk", built_in_key: null, retired_at: null, ...over },
  });

  it("keeps Rahat's own in use, and stops using one of the school's own before clearing who held it", async () => {
    setup({ "department_jobs.select": job({ name: "Payslips", built_in_key: "payslips" }) });
    expect(await retireDepartmentJob("sunrise", JOB)).toEqual({ ok: false, error: E.jobRahat });

    const supabase = setup({
      "department_jobs.select": job(),
      "department_jobs.update": { data: { id: JOB } },
      "department_member_jobs.delete": { data: [{ member_id: MEMBER }] },
    });
    expect(await retireDepartmentJob("sunrise", JOB)).toEqual({ ok: true });
    const order = supabase.calls.filter((c) => c.method === "update" || c.method === "delete").map((c) => `${c.table}.${c.method}`);
    expect(order).toEqual(["department_jobs.update", "department_member_jobs.delete"]);
    expect(mockRecordEvent).toHaveBeenCalledWith(
      supabase,
      expect.objectContaining({ action: "department.job_retired", payload: { name: "Fee desk", heldBy: [MEMBER] } }),
    );
  });

  it("records holders it could not clear as not known, never as nobody", async () => {
    const supabase = setup({
      "department_jobs.select": job(),
      "department_jobs.update": { data: { id: JOB } },
      "department_member_jobs.delete": { error: { code: "XX000", message: "boom" } },
    });
    expect(await retireDepartmentJob("sunrise", JOB)).toEqual({ ok: true });
    expect(mockRecordEvent).toHaveBeenCalledWith(
      supabase,
      expect.objectContaining({ action: "department.job_retired", payload: { name: "Fee desk", heldBy: null } }),
    );
  });

  it("gives a job only to someone in its own department, once", async () => {
    setup({ "department_members.select": member({ department_id: HR }), "department_jobs.select": job() });
    expect(await giveDepartmentJob("sunrise", MEMBER, JOB)).toEqual({ ok: false, error: E.jobElsewhere });
    setup({ "department_members.select": member(), "department_jobs.select": job({ retired_at: "2026-11-01T00:00:00Z" }) });
    expect(await giveDepartmentJob("sunrise", MEMBER, JOB)).toEqual({ ok: false, error: E.jobElsewhere });
    setup({
      "department_members.select": member(),
      "department_jobs.select": job(),
      "department_member_jobs.insert": { error: { code: "23505", message: "duplicate" } },
    });
    expect(await giveDepartmentJob("sunrise", MEMBER, JOB)).toEqual({ ok: false, error: E.jobHeld });

    const supabase = setup({
      "department_members.select": member(),
      "department_jobs.select": job(),
      "department_member_jobs.insert": { data: { member_id: MEMBER } },
    });
    expect(await giveDepartmentJob("sunrise", MEMBER, JOB)).toEqual({ ok: true });
    expect(callsOf(supabase, "department_member_jobs", "insert")[0]!.args[0]).toEqual({ school_id: SCHOOL, member_id: MEMBER, job_id: JOB });
  });

  it("says a job's name the department already has under the name", async () => {
    setup({ "department_jobs.insert": { error: { code: "23505", message: "duplicate" } } });
    expect(await addDepartmentJob("sunrise", FINANCE, { name: "Payslips" })).toEqual({ ok: false, error: E.jobTaken, field: "name" });
  });
});
