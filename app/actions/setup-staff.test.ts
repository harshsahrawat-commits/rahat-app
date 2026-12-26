import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { HAND_ON_OPEN } from "@/lib/staff-page/hand-on";
import { DOCUMENTS_WORDS } from "@/lib/documents/words";
import { CERTIFICATE_REQUEST_WORDS } from "@/lib/documents/certificate-requests";
import { relievingLetterTitle } from "@/lib/leaving/relieving-letter";

/**
 * The Staff actions with Supabase, the admin gate, the admin client and the
 * welcome email mocked. The database's own rules (only the admin writes, the
 * role follows the kind, a kind that cannot sign in refuses a login) are
 * proven in the RLS suite; here: the checks that come first, what is written,
 * that a failed row insert undoes a sign-in Rahat created and never one that
 * existed, the events ledger, and how each refusal is put into words.
 */

const { mockGateAdmin, mockRevalidatePath, mockRecordEvent, mockResolve, mockWelcome, mockAdmin, adminClient } = vi.hoisted(() => ({
  mockGateAdmin: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockRecordEvent: vi.fn(),
  mockResolve: vi.fn(),
  mockWelcome: vi.fn(),
  mockAdmin: { rpc: vi.fn(), auth: { admin: { deleteUser: vi.fn() } } },
  // A copy of Rahat with no secret key, whose admin client cannot be made.
  adminClient: { missing: false },
}));
vi.mock("@/app/[school]/admin/action-gate", () => ({ gateAdmin: mockGateAdmin }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/events", () => ({ recordEvent: mockRecordEvent }));
vi.mock("@/lib/auth/resolve-account", () => ({ resolveAccount: mockResolve }));
vi.mock("@/lib/email/staff-welcome", () => ({ sendStaffWelcome: mockWelcome }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => {
    if (adminClient.missing) throw new Error("no secret key");
    return mockAdmin;
  },
}));

import {
  addDesignation,
  addStaffMember,
  removeDesignation,
  removeStaffMember,
  signOutEverywhere,
  updateStaffMember,
} from "./setup-staff";

const SCHOOL = "school-1";
const STAFF = "staff-admin";
const NOT_ADMIN = "Only your school's admin can change this.";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const TEACHER_KIND = id(1);
const SUPPORT_KIND = id(2);
const TGT = id(3);
const PERSON = id(4);
const DRIVER_KIND = id(5);

function setup(responses: MockResponses = {}) {
  // The post title the form sends (TGT) is a Teacher title unless a test says otherwise.
  const supabase = createMockSupabase({
    user: { id: "admin-user" },
    responses: { "staff_designations.select": { data: { kind_id: TEACHER_KIND } }, ...responses },
  });
  mockGateAdmin.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: STAFF } });
  return supabase;
}

function callsOf(supabase: ReturnType<typeof setup>, table: string, method: string): CallRecord[] {
  return supabase.callsFor(table).filter((c) => c.method === method);
}

const teacherKind = { data: { id: TEACHER_KIND, name: "Teacher", status: "active", no_sign_in: false } };
const supportKind = { data: { id: SUPPORT_KIND, name: "Support", status: "active", no_sign_in: true } };
const driverKind = { data: { id: DRIVER_KIND, name: "Driver", built_in_key: "driver", status: "active", no_sign_in: true } };
const input = { name: "Ritu Sharma", email: "Ritu@Example.test", kindId: TEACHER_KIND, designationId: TGT, joinedOn: "2026-04-01" };

beforeEach(() => {
  vi.clearAllMocks();
  adminClient.missing = false;
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockWelcome.mockResolvedValue({ ok: true });
  mockAdmin.auth.admin.deleteUser.mockResolvedValue({ error: null });
});

describe("a post title belongs to its kind (#225)", () => {
  it("refuses a title of another kind when adding or editing, and lets an untied title go with any kind", async () => {
    setup({
      "staff_kinds.select": supportKind,
      "staff_designations.select": { data: { kind_id: TEACHER_KIND } },
    });
    const refused = await addStaffMember("sunrise", { ...input, email: "", kindId: SUPPORT_KIND });
    expect(refused).toMatchObject({ ok: false, field: "designation" });
    expect(mockResolve).not.toHaveBeenCalled();

    setup({ "staff_designations.select": { data: { kind_id: SUPPORT_KIND } } });
    expect(
      await updateStaffMember("sunrise", id(20), { name: "Ritu S", kindId: TEACHER_KIND, designationId: TGT, joinedOn: null, leftOn: null }),
    ).toMatchObject({ ok: false, field: "designation" });

    const untied = setup({
      "staff_designations.select": { data: { kind_id: null } },
      "staff.update": { data: [{ id: id(20) }] },
    });
    expect(
      await updateStaffMember("sunrise", id(20), { name: "Ritu S", kindId: TEACHER_KIND, designationId: TGT, joinedOn: null, leftOn: null }),
    ).toEqual({ ok: true, id: id(20), backWords: null });
    expect(callsOf(untied, "staff", "update")).toHaveLength(1);
  });
});

describe("addStaffMember", () => {
  it("checks the form before asking anything", async () => {
    setup();
    expect(await addStaffMember("sunrise", { ...input, name: " " })).toMatchObject({ ok: false, field: "name" });
    expect(await addStaffMember("sunrise", { ...input, kindId: "nope" })).toMatchObject({ ok: false, field: "kind" });
    expect(await addStaffMember("sunrise", { ...input, joinedOn: "1/4/2026" })).toMatchObject({ ok: false, field: "joinedOn" });
    expect(mockGateAdmin).not.toHaveBeenCalled();
  });

  it("passes on the gate's refusal", async () => {
    setup();
    mockGateAdmin.mockResolvedValue({ ok: false, error: NOT_ADMIN });
    expect(await addStaffMember("sunrise", input)).toEqual({ ok: false, error: NOT_ADMIN });
    expect(mockResolve).not.toHaveBeenCalled();
  });

  it("needs an email for a kind that signs in, and refuses one for a kind that does not", async () => {
    setup({ "staff_kinds.select": teacherKind });
    expect(await addStaffMember("sunrise", { ...input, email: "" })).toMatchObject({ ok: false, field: "email" });
    expect(await addStaffMember("sunrise", { ...input, email: "not an email" })).toMatchObject({ ok: false, field: "email" });
    setup({ "staff_kinds.select": supportKind });
    expect(await addStaffMember("sunrise", { ...input, kindId: SUPPORT_KIND, designationId: null })).toMatchObject({
      ok: false,
      field: "email",
      error: "This kind of account has no sign-in, so it needs no email address.",
    });
    expect(mockResolve).not.toHaveBeenCalled();
  });

  it("refuses a retired kind before creating any sign-in", async () => {
    setup({ "staff_kinds.select": { data: { ...teacherKind.data, status: "retired" } } });
    expect(await addStaffMember("sunrise", input)).toMatchObject({ ok: false, field: "kind" });
    expect(mockResolve).not.toHaveBeenCalled();
  });

  it("creates the sign-in, inserts the row with the kind, emails the person and records it", async () => {
    const supabase = setup({
      "staff_kinds.select": teacherKind,
      "staff.insert": { data: { id: PERSON } },
      "schools.select": { data: { name: "Sunrise School" } },
    });
    mockResolve.mockResolvedValue({ kind: "created", userId: "user-9" });
    expect(await addStaffMember("sunrise", input)).toEqual({ ok: true, id: PERSON, signIn: "created", emailed: true });
    expect(mockResolve).toHaveBeenCalledWith(mockAdmin, "ritu@example.test");
    expect(callsOf(supabase, "staff", "insert")[0]!.args[0]).toEqual({
      school_id: SCHOOL,
      user_id: "user-9",
      role: "custom",
      kind_id: TEACHER_KIND,
      designation_id: TGT,
      joined_on: "2026-04-01",
      full_name: "Ritu Sharma",
      email: "ritu@example.test",
    });
    expect(mockWelcome).toHaveBeenCalledWith({
      to: "ritu@example.test",
      name: "Ritu Sharma",
      school: "Sunrise School",
      existingAccount: false,
    });
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "staff.created", entityId: PERSON, payload: { sign_in: "created", emailed: true } });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("undoes a sign-in it created when the row is refused, and never one that existed", async () => {
    setup({
      "staff_kinds.select": teacherKind,
      "staff.insert": { error: { code: "23505", message: "duplicate key" } },
    });
    mockResolve.mockResolvedValue({ kind: "created", userId: "user-9" });
    expect(await addStaffMember("sunrise", input)).toEqual({
      ok: false,
      error: "That email address is already on your school's staff.",
      field: "email",
    });
    expect(mockAdmin.auth.admin.deleteUser).toHaveBeenCalledWith("user-9");
    expect(mockWelcome).not.toHaveBeenCalled();

    mockAdmin.auth.admin.deleteUser.mockClear();
    mockResolve.mockResolvedValue({ kind: "existing", userId: "user-1" });
    expect(await addStaffMember("sunrise", input)).toMatchObject({ ok: false, field: "email" });
    expect(mockAdmin.auth.admin.deleteUser).not.toHaveBeenCalled();
  });

  it("says an address that belongs to no school cannot be used, without saying whose it is, and leaves that account alone", async () => {
    setup({
      "staff_kinds.select": teacherKind,
      "staff.insert": { error: { code: "23514", message: "an account on the Rahat team is never a school's or a family's", hint: "rahat_team_account" } },
    });
    mockResolve.mockResolvedValue({ kind: "existing", userId: "team-1" });
    expect(await addStaffMember("sunrise", input)).toEqual({
      ok: false,
      error: "That email address cannot be given a sign-in at a school. Use another address for this person.",
      field: "email",
    });
    expect(mockAdmin.auth.admin.deleteUser).not.toHaveBeenCalled();
    expect(mockWelcome).not.toHaveBeenCalled();
  });

  it("adds a person on a kind with no sign-in without touching auth or email", async () => {
    const supabase = setup({ "staff_kinds.select": supportKind, "staff.insert": { data: { id: PERSON } } });
    expect(await addStaffMember("sunrise", { ...input, kindId: SUPPORT_KIND, email: "", designationId: null })).toEqual({
      ok: true,
      id: PERSON,
      signIn: "none",
      emailed: false,
    });
    expect(mockResolve).not.toHaveBeenCalled();
    expect(mockWelcome).not.toHaveBeenCalled();
    expect(callsOf(supabase, "staff", "insert")[0]!.args[0]).toMatchObject({ user_id: null, email: null, kind_id: SUPPORT_KIND });
  });

  it("puts the database's refusals into words", async () => {
    setup({ "staff_kinds.select": teacherKind, "staff.insert": { error: { code: "23514", hint: "kind_no_sign_in" } } });
    mockResolve.mockResolvedValue({ kind: "existing", userId: "user-1" });
    expect(await addStaffMember("sunrise", input)).toMatchObject({ ok: false, field: "kind" });
    setup({ "staff_kinds.select": teacherKind, "staff.insert": { error: { code: "42501", message: "only an admin may add staff" } } });
    expect(await addStaffMember("sunrise", input)).toEqual({ ok: false, error: NOT_ADMIN });
  });

  it("tells School Two's admin, under the address, that the sign-in found for it was handed on to someone else a moment ago, never that the person left before joining", async () => {
    setup({ "staff_kinds.select": teacherKind, "staff.insert": { error: { code: "23514", hint: "admin_hand_on_moved" } } });
    mockResolve.mockResolvedValue({ kind: "existing", userId: "user-1" });
    const refused = await addStaffMember("sunrise", input);
    expect(refused).toMatchObject({ ok: false, field: "email" });
    expect(refused).toMatchObject({ error: expect.stringMatching(/handed on to someone else/) });
    expect(refused).not.toMatchObject({ error: expect.stringMatching(/leave before they joined/) });
  });
});

describe("updateStaffMember", () => {
  const edit = { name: "Ritu S", kindId: TEACHER_KIND, designationId: null, joinedOn: "2026-04-01", leftOn: null };

  it("refuses a leaving date before the joining date without asking the database", async () => {
    setup();
    expect(await updateStaffMember("sunrise", PERSON, { ...edit, leftOn: "2026-03-01" })).toMatchObject({ ok: false, field: "leftOn" });
    expect(mockGateAdmin).not.toHaveBeenCalled();
  });

  it("writes the kind, designation and dates, and records the change", async () => {
    const supabase = setup({ "staff.update": { data: [{ id: PERSON }] } });
    expect(await updateStaffMember("sunrise", PERSON, edit)).toEqual({ ok: true, id: PERSON, backWords: null });
    expect(callsOf(supabase, "staff", "update")[0]!.args[0]).toEqual({
      full_name: "Ritu S",
      kind_id: TEACHER_KIND,
      designation_id: null,
      joined_on: "2026-04-01",
      left_on: null,
    });
    expect(callsOf(supabase, "staff", "eq").map((c) => c.args)).toEqual([["id", PERSON], ["school_id", SCHOOL]]);
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "staff.updated" });
  });

  it("says what a last day moved later gave back, and what stays ended, from the records of that save (#921)", async () => {
    const AT = "2026-11-23T18:20:00.123456+00:00";
    const supabase = setup({
      "staff.update": { data: [{ id: PERSON, updated_at: AT }] },
      "staff_leaving_ends.select": {
        data: [
          { kind: "department", row_id: "m1", last_change: "back", head_stays_ended: true },
          { kind: "department", row_id: "m2", last_change: "taken", head_stays_ended: false },
        ],
      },
      "department_members.select": {
        data: [
          { id: "m1", departments: { name: "Finance", built_in_key: "finance" } },
          { id: "m2", departments: { name: "Office", built_in_key: "office" } },
        ],
      },
    });
    expect(await updateStaffMember("sunrise", PERSON, { ...edit, leftOn: "2027-03-31" })).toEqual({
      ok: true,
      id: PERSON,
      backWords:
        "Given back: their place in Finance. Their place in Finance came back without the headship, as someone else heads Finance now. Their old place in the Office stays ended, as they were put back in the Office after their last day.",
    });
    // Only the records the save itself changed: by the moment it saved the person.
    expect(callsOf(supabase, "staff_leaving_ends", "eq").map((c) => c.args)).toContainEqual(["changed_at", AT]);
    // A failed read loses only the sentence: the save stands.
    setup({ "staff.update": { data: [{ id: PERSON, updated_at: AT }] }, "staff_leaving_ends.select": { error: { code: "XX000", message: "boom" } } });
    expect(await updateStaffMember("sunrise", PERSON, { ...edit, leftOn: null })).toEqual({ ok: true, id: PERSON, backWords: null });
  });

  it("names a Class teacher post, a department place and a class a last day removed, as they stood, when they stay removed (#995)", async () => {
    const AT = "2026-12-21T10:20:00.123456+00:00";
    setup({
      "staff.update": { data: [{ id: PERSON, updated_at: AT }] },
      "staff_leaving_ends.select": {
        data: [
          {
            kind: "responsibility",
            row_id: "r1",
            last_change: "taken",
            head_stays_ended: false,
            removed_row: {
              row: {
                id: "r1", staff_id: PERSON, code: "class_teacher", section_id: "sec-4a", class_level_id: null,
                subject_id: null, class_level_ids: null, valid_from: "2027-01-23", valid_to: null,
              },
            },
          },
          {
            kind: "department",
            row_id: "m1",
            last_change: "taken",
            head_stays_ended: false,
            removed_row: { row: { id: "m1", department_id: "dep-fin", staff_id: PERSON, valid_from: "2026-11-29" }, jobs: [] },
          },
          // As leaving_put_back() writes a class whose group closed before it was to begin: changed since, with its row.
          {
            kind: "teaching",
            row_id: "t1",
            last_change: "changed_since",
            head_stays_ended: false,
            removed_row: { row: { id: "t1", staff_id: PERSON, teaching_group_id: "grp-eng-4a", valid_from: "2027-01-23", valid_to: null } },
          },
        ],
      },
      "vocab.select": { data: [{ code: "class_teacher", label: "Class teacher", school_id: null, sort_order: 1, meta: null, archived_at: null }] },
      "responsibility_assignments.select": { data: [] },
      "teaching_assignments.select": { data: [] },
      "teaching_groups.select": { data: [{ id: "grp-eng-4a", name: "English 4-A", kind: "subject", subject_id: "sub-eng", closed_on: "2027-01-20" }] },
      "teaching_group_sections.select": { data: [{ teaching_group_id: "grp-eng-4a", section_id: "sec-4a" }] },
      "sections.select": { data: [{ id: "sec-4a", name: "A", class_level_id: "lvl-4" }] },
      "class_levels.select": { data: [{ id: "lvl-4", name: "Class IV", short_name: "4", sort_order: 4 }] },
      "subjects.select": { data: [{ id: "sub-eng", name: "English" }] },
      "department_members.select": { data: [] },
      "departments.select": { data: [{ id: "dep-fin", name: "Finance", built_in_key: "finance" }] },
    });
    // Before, each was named only "a responsibility", "a department" or "a class they teach": the rows themselves are gone.
    expect(await updateStaffMember("sunrise", PERSON, { ...edit, leftOn: null })).toEqual({
      ok: true,
      id: PERSON,
      backWords:
        "Stays ended, as someone else holds it now: Class teacher, 4-A. Their old place in Finance stays ended, as they were put back in Finance after their last day. Left as it was changed after their last day: English, 4-A.",
    });
  });

  it("says when the last admin would be lost", async () => {
    setup({ "staff.update": { error: { code: "42501", message: "a school's last admin cannot be removed" } } });
    expect(await updateStaffMember("sunrise", PERSON, edit)).toEqual({
      ok: false,
      error: "Your school's last admin cannot be removed or changed to another kind.",
    });
  });

  it("says when a post title belongs to another kind (the database's own check)", async () => {
    setup({ "staff.update": { error: { code: "23514", hint: "designation_kind_mismatch" } } });
    expect(await updateStaffMember("sunrise", PERSON, edit)).toEqual({
      ok: false,
      error: "That post title belongs to another kind. Choose one of this kind's titles, or None.",
      field: "designation",
    });
  });

  it("says which department a last day would leave with nobody, and from when (the database's rule, 20261120220000)", async () => {
    const refused = { code: "23514", hint: "department_would_be_empty", message: "Finance would have nobody from 2026-12-12" };
    const leaving = { ...edit, leftOn: "2026-12-11" };
    setup({ "staff.update": { error: { ...refused, details: '{"department_id": "d1", "department": "Finance", "from": "2026-12-12"}' } } });
    expect(await updateStaffMember("sunrise", PERSON, leaving)).toEqual({
      ok: false,
      error:
        "Finance would have nobody in it who can sign in from 12 December 2026. A department that is switched on always has someone in it who can: put someone else in Finance first, or switch it off, on the Departments page.",
      field: "leftOn",
    });
    expect(mockRecordEvent).not.toHaveBeenCalled();
    // The Office, never switched off: the way through is someone else in it, on the Departments page.
    setup({ "staff.update": { error: { ...refused, details: '{"key": "office", "from": "2026-12-01", "department": "Office", "department_id": "d0"}' } } });
    expect(await updateStaffMember("sunrise", PERSON, { ...edit, leftOn: "2026-11-30" })).toEqual({
      ok: false,
      error:
        "The Office would have nobody in it who can sign in from 1 December 2026. The Office always has someone in it who can: put someone else in it first, on the Departments page.",
      field: "leftOn",
    });
    // An Office the school renamed goes by the name it gave it.
    setup({ "staff.update": { error: { ...refused, details: '{"key": "office", "from": "2026-12-01", "department": "Front desk", "department_id": "d0"}' } } });
    expect(await updateStaffMember("sunrise", PERSON, { ...edit, leftOn: "2026-11-30" })).toMatchObject({
      ok: false,
      error: expect.stringMatching(/^Front desk would have nobody in it who can sign in from 1 December 2026\. Front desk always has someone/),
    });
    // With no last day being saved, it was the joining day, moved later, that emptied it.
    setup({ "staff.update": { error: { ...refused, details: '{"department_id": "d1", "department": "Finance", "from": "2026-11-21"}' } } });
    expect(await updateStaffMember("sunrise", PERSON, edit)).toMatchObject({ ok: false, field: "joinedOn" });
    // Without the detail the words still say what is wrong, never "left before they joined".
    setup({ "staff.update": { error: refused } });
    expect(await updateStaffMember("sunrise", PERSON, leaving)).toEqual({
      ok: false,
      error: "A department would be left with nobody in it who can sign in. A department that is switched on always has someone in it who can: put someone else in it first, or switch it off, on the Departments page.",
      field: "leftOn",
    });
  });

  it("puts the words under the kind when a kind with no sign-in would leave a department with nobody who can sign in (#901)", async () => {
    const refused = { code: "23514", hint: "department_would_be_empty", details: '{"department_id": "d1", "department": "Finance", "from": "2026-11-21"}' };
    const toSupport = { ...edit, kindId: SUPPORT_KIND };
    setup({ "staff.update": { error: refused }, "staff.select": { data: { kind_id: TEACHER_KIND } }, "staff_kinds.select": supportKind });
    expect(await updateStaffMember("sunrise", PERSON, toSupport)).toEqual({
      ok: false,
      error:
        "That kind of account can't sign in, and a department that is switched on always has someone in it who can. Finance would have nobody who can sign in from 21 November 2026: put someone else in Finance first, or switch it off, on the Departments page.",
      field: "kind",
    });
    // The Office, never switched off.
    setup({
      "staff.update": { error: { ...refused, details: '{"key": "office", "from": "2026-11-21", "department": "Office", "department_id": "d0"}' } },
      "staff.select": { data: { kind_id: TEACHER_KIND } },
      "staff_kinds.select": supportKind,
    });
    expect(await updateStaffMember("sunrise", PERSON, toSupport)).toMatchObject({
      ok: false,
      error: "That kind of account can't sign in, and a department that is switched on always has someone in it who can. The Office would have nobody who can sign in from 21 November 2026: put someone else in it first, on the Departments page.",
      field: "kind",
    });
    // The kind was not changed, or the new one signs in: the day fields carry the words, as before.
    setup({ "staff.update": { error: refused }, "staff.select": { data: { kind_id: SUPPORT_KIND } }, "staff_kinds.select": supportKind });
    expect(await updateStaffMember("sunrise", PERSON, toSupport)).toMatchObject({ ok: false, field: "joinedOn" });
    setup({ "staff.update": { error: refused }, "staff.select": { data: { kind_id: SUPPORT_KIND } }, "staff_kinds.select": teacherKind });
    expect(await updateStaffMember("sunrise", PERSON, edit)).toMatchObject({ ok: false, field: "joinedOn" });
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  // The words follow whether Hand on reaches schools yet: until then they never point to a button the page does not show
  // (HAND_ON_OPEN off until the leave balance counts from the hand-over, the coordinator, 22 December 2026).
  it("refuses a last day on the only admin account in use and says what to do: make the next person an admin first while Hand on is off, or hand the account on once it is on (the database's rule, audit F-039, 20261223150000)", async () => {
    setup({ "staff.update": { error: { code: "23514", hint: "admin_account_stays", message: "the school's last admin account stays" } } });
    expect(await updateStaffMember("sunrise", PERSON, { ...edit, leftOn: "2026-12-31" })).toEqual({
      ok: false,
      error: HAND_ON_OPEN
        ? "This admin account cannot be given a last day while it is the only one in use. When the person looking after it leaves, the principal hands it on to the next person from its page on People."
        : "This admin account cannot be given a last day while it is the only one in use. Make the next person an admin first, then give this one its last day.",
      field: "leftOn",
    });
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  it("says which open paper stops a joining day moving ahead, who can sign it and who can withdraw it, under Joined on (the database's rule, #1980, 20261227190000)", async () => {
    const refused = { code: "P0001", hint: "joining_day_signing_open", message: "a joining day moves ahead only once no open paper waits on that person" };
    const later = { ...edit, joinedOn: "2027-01-05" };
    // Mr Mehta (office clerk) still signs Aarav Kumar's transfer certificate, which Mrs Kapoor (principal) sent.
    // Mrs Kapoor cannot finish it while his signature is missing (tap_to_complete() refuses, signing_not_ready),
    // so the words send the admin to Mr Mehta to sign, or to Mrs Kapoor to withdraw it.
    setup({
      "staff.update": {
        error: { ...refused, details: '{"person": "Mr Mehta", "title": "Transfer certificate", "about": "Aarav Kumar", "sender": "Mrs Kapoor", "sent": false}' },
      },
    });
    expect(await updateStaffMember("sunrise", PERSON, later)).toEqual({
      ok: false,
      error: "Mr Mehta still signs Aarav Kumar's transfer certificate, which Mrs Kapoor sent. Mr Mehta can sign it, or Mrs Kapoor can withdraw it. Then move Mr Mehta's joining day.",
      field: "joinedOn",
    });
    expect(mockRecordEvent).not.toHaveBeenCalled();
    // Mr Rao (teacher) sent Ms Iyer's relieving letter himself, and it is still being signed.
    setup({
      "staff.update": { error: { ...refused, details: '{"person": "Mr Rao", "title": "Relieving letter", "about": "Ms Iyer", "sender": "Mr Rao", "sent": true}' } },
    });
    expect(await updateStaffMember("sunrise", PERSON, later)).toEqual({
      ok: false,
      error: "Mr Rao sent Ms Iyer's relieving letter, which is still being signed. Mr Rao can finish it once everyone has signed, or withdraw it now. Then move Mr Rao's joining day.",
      field: "joinedOn",
    });
    // A title with a capital after its first letter keeps its letters as typed, a short form or a name alike;
    // a paper about nobody is named by its title as typed.
    setup({
      "staff.update": { error: { ...refused, details: '{"person": "Mr Mehta", "title": "CBSE registration", "about": "Aarav Kumar", "sender": "Mrs Kapoor", "sent": false}' } },
    });
    expect(await updateStaffMember("sunrise", PERSON, later)).toMatchObject({ error: expect.stringMatching(/^Mr Mehta still signs Aarav Kumar's CBSE registration, which Mrs Kapoor sent\./) });
    setup({
      "staff.update": { error: { ...refused, details: '{"person": "Mr Mehta", "title": "Kendriya Vidyalaya transfer form", "about": "Aarav Kumar", "sender": "Mrs Kapoor", "sent": false}' } },
    });
    expect(await updateStaffMember("sunrise", PERSON, later)).toMatchObject({
      error: expect.stringMatching(/^Mr Mehta still signs Aarav Kumar's Kendriya Vidyalaya transfer form, which Mrs Kapoor sent\./),
    });
    setup({
      "staff.update": { error: { ...refused, details: '{"person": "Mr Mehta", "title": "Annual day circular", "about": null, "sender": "Mrs Kapoor", "sent": false}' } },
    });
    expect(await updateStaffMember("sunrise", PERSON, later)).toMatchObject({ error: expect.stringMatching(/^Mr Mehta still signs "Annual day circular", which Mrs Kapoor sent\./) });
    // Without the detail the words still say what to do, and name nobody they were not told.
    setup({ "staff.update": { error: refused } });
    expect(await updateStaffMember("sunrise", PERSON, later)).toEqual({
      ok: false,
      error: "This person still signs, or sent, a paper that is still being signed. Once it is signed and finished, or withdrawn, move the joining day.",
      field: "joinedOn",
    });
  });

  it("names a paper by the title Rahat gave it once, the person first: Aarav Kumar's transfer certificate, not \"Transfer certificate, Aarav Kumar\" again after his name (#1980)", async () => {
    const refused = { code: "P0001", hint: "joining_day_signing_open", message: "a joining day moves ahead only once no open paper waits on that person" };
    const later = { ...edit, joinedOn: "2027-01-05" };
    const refusal = (title: string, about: string | null, sender: string, sent: boolean, person = "Mr Mehta") =>
      setup({ "staff.update": { error: { ...refused, details: JSON.stringify({ person, title, about, sender, sent }) } } });
    // Issue fills the school's transfer certificate for Aarav Kumar and names it after him.
    refusal(DOCUMENTS_WORDS.format.title("Transfer certificate", "Aarav Kumar"), "Aarav Kumar", "Mrs Kapoor", false);
    expect(await updateStaffMember("sunrise", PERSON, later)).toEqual({
      ok: false,
      error: "Mr Mehta still signs Aarav Kumar's transfer certificate, which Mrs Kapoor sent. Mr Mehta can sign it, or Mrs Kapoor can withdraw it. Then move Mr Mehta's joining day.",
      field: "joinedOn",
    });
    // A family asked for a bonafide certificate for Aarav Kumar, made on a blank page.
    refusal(CERTIFICATE_REQUEST_WORDS.title("Bonafide certificate", "Aarav Kumar"), "Aarav Kumar", "Mrs Kapoor", false);
    expect(await updateStaffMember("sunrise", PERSON, later)).toMatchObject({
      error: expect.stringMatching(/^Mr Mehta still signs Aarav Kumar's bonafide certificate, which Mrs Kapoor sent\./),
    });
    // The school's own CBSE form keeps its capitals once the name comes off.
    refusal(DOCUMENTS_WORDS.format.title("CBSE registration", "Aarav Kumar"), "Aarav Kumar", "Mrs Kapoor", false);
    expect(await updateStaffMember("sunrise", PERSON, later)).toMatchObject({
      error: expect.stringMatching(/^Mr Mehta still signs Aarav Kumar's CBSE registration, which Mrs Kapoor sent\./),
    });
    // Mr Rao sent Ms Iyer's relieving letter, titled as relievingLetterTitle() makes it.
    refusal(relievingLetterTitle("Ms Iyer"), "Ms Iyer", "Mr Rao", true, "Mr Rao");
    expect(await updateStaffMember("sunrise", PERSON, later)).toEqual({
      ok: false,
      error: "Mr Rao sent Ms Iyer's relieving letter, which is still being signed. Mr Rao can finish it once everyone has signed, or withdraw it now. Then move Mr Rao's joining day.",
      field: "joinedOn",
    });
    // A title that holds the name somewhere else is named as typed, in quotes, so the name is never said twice.
    refusal("Aarav Kumar's TC for Class 8", "Aarav Kumar", "Mrs Kapoor", false);
    expect(await updateStaffMember("sunrise", PERSON, later)).toMatchObject({
      error: expect.stringMatching(/^Mr Mehta still signs "Aarav Kumar's TC for Class 8", which Mrs Kapoor sent\./),
    });
  });

  it("says whoever signs in Mr Rao's place can sign it when Mr Rao, whose last day has passed, is taken back with a joining day ahead, since he signs nothing until he is back (#1980)", async () => {
    const refused = { code: "P0001", hint: "joining_day_signing_open", message: "a joining day moves ahead only once no open paper waits on that person" };
    const back = { ...edit, joinedOn: "2099-01-05", leftOn: null };
    const details = (left: boolean, sender: string | null = "Mrs Kapoor") =>
      JSON.stringify({ person: "Mr Rao", title: DOCUMENTS_WORDS.format.title("Transfer certificate", "Aarav Kumar"), about: "Aarav Kumar", sender, sent: false, left });
    // Mr Rao (teacher) has left; the database says so, and the save takes him back from a day ahead.
    setup({ "staff.update": { error: { ...refused, details: details(true) } } });
    expect(await updateStaffMember("sunrise", PERSON, back)).toEqual({
      ok: false,
      error:
        "Aarav Kumar's transfer certificate, which Mrs Kapoor sent, still has Mr Rao's place to sign. Whoever signs in Mr Rao's place can sign it, or Mrs Kapoor can withdraw it. Then move Mr Rao's joining day.",
      field: "joinedOn",
    });
    // With no sender named, whoever sent it can withdraw it.
    setup({ "staff.update": { error: { ...refused, details: details(true, null) } } });
    expect(await updateStaffMember("sunrise", PERSON, back)).toMatchObject({
      error: "Aarav Kumar's transfer certificate still has Mr Rao's place to sign. Whoever signs in Mr Rao's place can sign it, or whoever sent it can withdraw it. Then move Mr Rao's joining day.",
    });
    // Still at work (his last day not yet passed), he signs it himself.
    setup({ "staff.update": { error: { ...refused, details: details(false) } } });
    expect(await updateStaffMember("sunrise", PERSON, back)).toMatchObject({ error: expect.stringMatching(/ Mr Rao can sign it, or Mrs Kapoor can withdraw it\./) });
  });

  it("reports a row that is gone", async () => {
    setup({ "staff.update": { data: [] } });
    expect(await updateStaffMember("sunrise", PERSON, edit)).toEqual({ ok: false, error: "That is no longer there. Reload the page." });
  });
});

describe("a driver's or marshal's sign-in to their own bus (Harsh, 22 December 2026)", () => {
  const ramesh = { name: "Ramesh Kumar", email: "Ramesh@Example.test", kindId: DRIVER_KIND, designationId: null, joinedOn: null };
  const edit = { name: "Ramesh Kumar", kindId: DRIVER_KIND, designationId: null, joinedOn: null, leftOn: null };
  const saved = (row: { email: string | null; bus_user_id: string | null; user_id?: string | null }) => ({
    "staff_kinds.select": driverKind,
    "staff.select": { data: { user_id: null, ...row } },
    "staff.update": { data: [{ id: PERSON, updated_at: "2026-12-22T10:00:00Z" }] },
    "schools.select": { data: { name: "Sunrise School" } },
  });

  it("adds Ramesh (driver) with his email address: his sign-in is made, kept apart from the school's own sign-ins, and he is emailed how to use it", async () => {
    const supabase = setup({ "staff_kinds.select": driverKind, "staff.insert": { data: { id: PERSON } }, "schools.select": { data: { name: "Sunrise School" } } });
    mockResolve.mockResolvedValue({ kind: "created", userId: "user-9" });
    expect(await addStaffMember("sunrise", ramesh)).toEqual({ ok: true, id: PERSON, signIn: "created", emailed: true });
    expect(mockResolve).toHaveBeenCalledWith(mockAdmin, "ramesh@example.test");
    expect(callsOf(supabase, "staff", "insert")[0]!.args[0]).toMatchObject({
      user_id: null,
      bus_user_id: "user-9",
      email: "ramesh@example.test",
      kind_id: DRIVER_KIND,
    });
    expect(mockWelcome).toHaveBeenCalledWith({ to: "ramesh@example.test", name: "Ramesh Kumar", school: "Sunrise School", existingAccount: false });
  });

  it("adds a driver without an email address too, on the school's record with no sign-in yet, and refuses one that is not an address", async () => {
    const supabase = setup({ "staff_kinds.select": driverKind, "staff.insert": { data: { id: PERSON } } });
    expect(await addStaffMember("sunrise", { ...ramesh, email: "" })).toEqual({ ok: true, id: PERSON, signIn: "later", emailed: false });
    expect(callsOf(supabase, "staff", "insert")[0]!.args[0]).toMatchObject({ user_id: null, email: null });
    expect(await addStaffMember("sunrise", { ...ramesh, email: "98110 12345" })).toMatchObject({ ok: false, field: "email" });
    expect(mockResolve).not.toHaveBeenCalled();
    expect(mockWelcome).not.toHaveBeenCalled();
  });

  it("undoes a sign-in it created for a driver when the row is refused, and says the address is already on the school's staff", async () => {
    setup({ "staff_kinds.select": driverKind, "staff.insert": { error: { code: "23505" } } });
    mockResolve.mockResolvedValue({ kind: "created", userId: "user-9" });
    expect(await addStaffMember("sunrise", ramesh)).toMatchObject({ ok: false, field: "email", error: "That email address is already on your school's staff." });
    expect(mockAdmin.auth.admin.deleteUser).toHaveBeenCalledWith("user-9");
    expect(mockWelcome).not.toHaveBeenCalled();
  });

  it("gives a driver already on the staff a sign-in when the admin types his email address under Edit, and records it", async () => {
    const supabase = setup(saved({ email: null, bus_user_id: null }));
    mockResolve.mockResolvedValue({ kind: "existing", userId: "user-7" });
    expect(await updateStaffMember("sunrise", PERSON, { ...edit, email: " Ramesh@Example.test " })).toEqual({
      ok: true,
      id: PERSON,
      backWords: null,
      signIn: "existing",
      emailed: true,
    });
    expect(callsOf(supabase, "staff", "update")[0]!.args[0]).toMatchObject({ bus_user_id: "user-7", email: "ramesh@example.test" });
    expect(callsOf(supabase, "staff", "update")[0]!.args[0]).not.toHaveProperty("user_id");
    expect(mockWelcome).toHaveBeenCalledTimes(1);
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "staff.updated", payload: { sign_in: "existing" } });
  });

  it("moves the sign-in to another address, and takes it away when the address is emptied; the same address again changes nothing", async () => {
    const moved = setup(saved({ email: "old@example.test", bus_user_id: "user-1" }));
    mockResolve.mockResolvedValue({ kind: "created", userId: "user-2" });
    expect(await updateStaffMember("sunrise", PERSON, { ...edit, email: "new@example.test" })).toMatchObject({ ok: true, signIn: "created" });
    expect(callsOf(moved, "staff", "update")[0]!.args[0]).toMatchObject({ bus_user_id: "user-2", email: "new@example.test" });

    mockResolve.mockClear();
    mockWelcome.mockClear();
    const taken = setup(saved({ email: "old@example.test", bus_user_id: "user-1" }));
    expect(await updateStaffMember("sunrise", PERSON, { ...edit, email: "" })).toMatchObject({ ok: true, signIn: "taken" });
    expect(callsOf(taken, "staff", "update")[0]!.args[0]).toMatchObject({ bus_user_id: null, email: null });

    const same = setup(saved({ email: "old@example.test", bus_user_id: "user-1" }));
    const again = await updateStaffMember("sunrise", PERSON, { ...edit, email: "Old@example.test" });
    expect(again).toEqual({ ok: true, id: PERSON, backWords: null });
    expect(callsOf(same, "staff", "update")[0]!.args[0]).not.toHaveProperty("bus_user_id");
    expect(mockResolve).not.toHaveBeenCalled();
    expect(mockWelcome).not.toHaveBeenCalled();
  });

  it("says a driver moved to Support can no longer sign in, and takes his address off; a gardener who never signed in is saved as before", async () => {
    const support = { "staff_kinds.select": { data: { ...teacherKind.data, name: "Support", no_sign_in: true } } };
    const toSupport = { ...edit, kindId: TEACHER_KIND };
    const moved = setup({ ...saved({ email: "ramesh@example.test", bus_user_id: "user-1" }), ...support });
    expect(await updateStaffMember("sunrise", PERSON, toSupport)).toEqual({ ok: true, id: PERSON, backWords: null, signIn: "taken" });
    expect(callsOf(moved, "staff", "update")[0]!.args[0]).toMatchObject({ kind_id: TEACHER_KIND, bus_user_id: null, email: null });
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ payload: { sign_in: "taken" } });
    const gardener = setup({ ...saved({ email: null, bus_user_id: null }), ...support });
    expect(await updateStaffMember("sunrise", PERSON, toSupport)).toEqual({ ok: true, id: PERSON, backWords: null });
    expect(callsOf(gardener, "staff", "update")[0]!.args[0]).not.toHaveProperty("bus_user_id");
  });

  it("undoes a sign-in it created under Edit when the change is refused, and asks for none when the address is not one", async () => {
    setup({ ...saved({ email: null, bus_user_id: null }), "staff.update": { error: { code: "23514", hint: "rahat_team_account" } } });
    mockResolve.mockResolvedValue({ kind: "created", userId: "user-9" });
    expect(await updateStaffMember("sunrise", PERSON, { ...edit, email: "ramesh@example.test" })).toMatchObject({ ok: false, field: "email" });
    expect(mockAdmin.auth.admin.deleteUser).toHaveBeenCalledWith("user-9");
    mockResolve.mockClear();
    setup(saved({ email: null, bus_user_id: null }));
    expect(await updateStaffMember("sunrise", PERSON, { ...edit, email: "nope" })).toMatchObject({ ok: false, field: "email" });
    expect(mockResolve).not.toHaveBeenCalled();
  });

  it("never touches a teacher's sign-in: an email address typed for any other kind of account is left out", async () => {
    const supabase = setup({ ...saved({ email: "ritu@example.test", bus_user_id: null, user_id: "user-3" }), "staff_kinds.select": teacherKind });
    expect(await updateStaffMember("sunrise", PERSON, { ...edit, kindId: TEACHER_KIND, email: "other@example.test" })).toEqual({ ok: true, id: PERSON, backWords: null });
    expect(callsOf(supabase, "staff", "update")[0]!.args[0]).not.toHaveProperty("email");
    expect(mockResolve).not.toHaveBeenCalled();
  });

  it("says why a teacher who signs in cannot be made a driver or a marshal", async () => {
    setup({ ...saved({ email: "ritu@example.test", bus_user_id: null, user_id: "user-3" }), "staff.update": { error: { code: "23514", hint: "kind_no_sign_in" } } });
    expect(await updateStaffMember("sunrise", PERSON, { ...edit, email: "ritu@example.test" })).toEqual({
      ok: false,
      field: "kind",
      error: "A driver or marshal signs in to their own bus only, so someone who already signs in to your school's pages cannot be changed to one.",
    });
    expect(mockResolve).not.toHaveBeenCalled();
  });

  it("signs a driver out of every device, and ends his sessions before he is removed", async () => {
    setup({ "staff.select": { data: { id: PERSON, user_id: null, bus_user_id: "user-9" } }, "staff.delete": { data: [{ id: PERSON }] } });
    mockAdmin.rpc.mockResolvedValue({ data: 2, error: null });
    expect(await signOutEverywhere("sunrise", PERSON)).toEqual({ ok: true, sessions: 2 });
    expect(mockAdmin.rpc).toHaveBeenCalledWith("auth_end_sessions", { target: "user-9" });
    expect(await removeStaffMember("sunrise", PERSON)).toEqual({ ok: true, id: PERSON });
    expect(mockAdmin.rpc).toHaveBeenCalledTimes(2);
  });
});

describe("signOutEverywhere and removeStaffMember", () => {
  it("ends the person's sessions through the admin client, only for a person of this school", async () => {
    setup({ "staff.select": { data: { id: PERSON, user_id: "user-9" } } });
    mockAdmin.rpc.mockResolvedValue({ data: 3, error: null });
    expect(await signOutEverywhere("sunrise", PERSON)).toEqual({ ok: true, sessions: 3 });
    expect(mockAdmin.rpc).toHaveBeenCalledWith("auth_end_sessions", { target: "user-9" });
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "staff.signed_out_everywhere", payload: { sessions: 3 } });
  });

  it("does nothing for a person with no sign-in, and reports a person who is not there", async () => {
    setup({ "staff.select": { data: { id: PERSON, user_id: null } } });
    expect(await signOutEverywhere("sunrise", PERSON)).toEqual({ ok: true, sessions: 0 });
    expect(mockAdmin.rpc).not.toHaveBeenCalled();
    setup({ "staff.select": { data: null } });
    expect(await signOutEverywhere("sunrise", PERSON)).toEqual({ ok: false, error: "That is no longer there. Reload the page." });
  });

  it("removes a person first and only then ends their sessions (#900)", async () => {
    const supabase = setup({ "staff.select": { data: { id: PERSON, user_id: "user-9" } }, "staff.delete": { data: [{ id: PERSON }] } });
    let deletedBeforeSignOut = -1;
    mockAdmin.rpc.mockImplementation(async () => {
      deletedBeforeSignOut = callsOf(supabase, "staff", "delete").length;
      return { data: 1, error: null };
    });
    expect(await removeStaffMember("sunrise", PERSON)).toEqual({ ok: true, id: PERSON });
    expect(mockAdmin.rpc).toHaveBeenCalledWith("auth_end_sessions", { target: "user-9" });
    expect(deletedBeforeSignOut).toBe(1);
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "staff.removed", payload: { sessions_ended: 1 } });
    expect(mockRevalidatePath).toHaveBeenCalled();
  });

  // #900 changes what this case expects: the old order ended the sessions first and kept the person when that
  // failed, which signed out anyone whose removal the database then refused. Now the removal stands (done, so a
  // Rahat bar card counts it as carried out), with a note for the admin that Rahat could not sign them out,
  // while the person can no longer open the school's pages.
  it("tells the admin when a removed person could not be signed out, and says the removal stands (#900)", async () => {
    const supabase = setup({ "staff.select": { data: { id: PERSON, user_id: "user-9" } }, "staff.delete": { data: [{ id: PERSON }] } });
    mockAdmin.rpc.mockResolvedValue({ data: null, error: { message: "boom" } });
    expect(await removeStaffMember("sunrise", PERSON)).toEqual({
      ok: true,
      id: PERSON,
      note: "Rahat couldn't sign them out of their devices just now, but they can no longer open your school's pages.",
    });
    expect(callsOf(supabase, "staff", "delete")).toHaveLength(1);
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "staff.removed", payload: { sessions_ended: null } });
    expect(mockRevalidatePath).toHaveBeenCalled();
  });

  it("signs nobody out when the database refuses the removal (#900)", async () => {
    setup({
      "staff.select": { data: { id: PERSON, user_id: "user-9" } },
      "staff.delete": { error: { code: "23514", hint: "department_would_be_empty", details: '{"department": "Finance", "from": "2026-11-21"}' } },
    });
    mockAdmin.rpc.mockResolvedValue({ data: 2, error: null });
    const said = await removeStaffMember("sunrise", PERSON);
    expect(said.ok).toBe(false);
    expect(mockAdmin.rpc).not.toHaveBeenCalled();
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  it("removes nobody who can sign in on a copy of Rahat whose sign-ins are not wired up, as before", async () => {
    const supabase = setup({ "staff.select": { data: { id: PERSON, user_id: "user-9" } }, "staff.delete": { data: [{ id: PERSON }] } });
    adminClient.missing = true;
    expect(await removeStaffMember("sunrise", PERSON)).toEqual({ ok: false, error: "Sign-ins aren't wired up on this copy of Rahat yet." });
    expect(callsOf(supabase, "staff", "delete")).toHaveLength(0);
  });

  it("says which department removing a person would leave with nobody, and removes nobody", async () => {
    setup({
      "staff.select": { data: { id: PERSON, user_id: null } },
      "staff.delete": {
        error: {
          code: "23514",
          hint: "department_would_be_empty",
          details: '{"department_id": "d1", "department": "Medical", "from": "2026-11-21"}',
        },
      },
    });
    expect(await removeStaffMember("sunrise", PERSON)).toEqual({
      ok: false,
      error:
        "Medical would have nobody in it who can sign in from 21 November 2026. A department that is switched on always has someone in it who can: put someone else in Medical first, or switch it off, on the Departments page.",
    });
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });
});

describe("designations", () => {
  it("adds one at the end of the list and records it", async () => {
    const supabase = setup({
      "staff_designations.select": { data: null },
      "staff_designations.insert": { data: { id: TGT } },
    });
    expect(await addDesignation("sunrise", "  TGT ")).toEqual({ ok: true, id: TGT });
    expect(callsOf(supabase, "staff_designations", "insert")[0]!.args[0]).toEqual({ school_id: SCHOOL, name: "TGT", sort_order: 1 });
    expect(await addDesignation("sunrise", "")).toMatchObject({ ok: false, field: "name" });
  });

  it("says when a post title is a repeat, or is still held", async () => {
    setup({ "staff_designations.insert": { error: { code: "23505" } } });
    expect(await addDesignation("sunrise", "TGT")).toEqual({ ok: false, error: "Your school already has that post title.", field: "name" });
    setup({ "staff_designations.delete": { error: { code: "23503" } } });
    expect(await removeDesignation("sunrise", TGT)).toEqual({
      ok: false,
      error: "Someone holds that post title. Change theirs first, or stop using it instead.",
    });
  });
});
