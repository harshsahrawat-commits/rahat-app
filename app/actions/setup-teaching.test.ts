import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * The "Who teaches what" actions with Supabase and the admin gate mocked. The
 * database's own rules (only the admin writes, a custom group has a name, a
 * closed group takes no teacher, dates in order) are proven in the RLS suite;
 * here: the checks that come first, what is written, the events ledger, how
 * each refusal is put into words, and that a failed read answers "couldn't
 * reach" (#142).
 */

const { mockGateAdmin, mockRevalidatePath, mockRecordEvent } = vi.hoisted(() => ({
  mockGateAdmin: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockRecordEvent: vi.fn(),
}));
vi.mock("@/app/[school]/admin/action-gate", () => ({ gateAdmin: mockGateAdmin }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/events", () => ({ recordEvent: mockRecordEvent }));

import { addGroupSection, assignTeacher, closeGroup, createGroup, endAssignment } from "./setup-teaching";

const SCHOOL = "school-1";
const STAFF = "staff-admin";
const NOT_ADMIN = "Only your school's admin can change this.";
const COULDNT_REACH = "Couldn't reach Rahat just now. Try again.";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SESSION = id(1);
const SUBJECT = id(2);
const SECTION_A = id(3);
const SECTION_B = id(4);
const GROUP = id(5);
const PERSON = id(6);
const ROW = id(7);

function setup(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "admin-user" }, responses });
  mockGateAdmin.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: STAFF } });
  return supabase;
}

function callsOf(supabase: ReturnType<typeof setup>, table: string, method: string): CallRecord[] {
  return supabase.callsFor(table).filter((c) => c.method === method);
}

const group = { sessionId: SESSION, subjectId: SUBJECT, name: "Sanskrit for Class IX", sectionIds: [SECTION_A, SECTION_B] };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("createGroup", () => {
  it("checks the form before asking anything", async () => {
    setup();
    expect(await createGroup("sunrise", { ...group, subjectId: "" })).toMatchObject({ ok: false, field: "subject" });
    expect(await createGroup("sunrise", { ...group, name: "  " })).toMatchObject({ ok: false, field: "name" });
    expect(await createGroup("sunrise", { ...group, name: "x".repeat(61) })).toMatchObject({ ok: false, field: "name" });
    expect(await createGroup("sunrise", { ...group, sectionIds: [] })).toEqual({
      ok: false,
      error: "Choose at least one Section.",
      field: "sections",
    });
    expect(mockGateAdmin).not.toHaveBeenCalled();
  });

  it("makes the group with its Sections, in this school and session, and records it", async () => {
    const supabase = setup({
      "sections.select": { data: [{ id: SECTION_A }, { id: SECTION_B }] },
      "teaching_groups.insert": { data: { id: GROUP } },
    });
    expect(await createGroup("sunrise", { ...group, sectionIds: [SECTION_A, SECTION_B, SECTION_A] })).toEqual({ ok: true, id: GROUP });
    expect(callsOf(supabase, "teaching_groups", "insert")[0]!.args[0]).toEqual({
      school_id: SCHOOL,
      session_id: SESSION,
      subject_id: SUBJECT,
      kind: "custom",
      name: "Sanskrit for Class IX",
    });
    expect(callsOf(supabase, "teaching_group_sections", "insert")[0]!.args[0]).toEqual([
      { school_id: SCHOOL, teaching_group_id: GROUP, session_id: SESSION, section_id: SECTION_A },
      { school_id: SCHOOL, teaching_group_id: GROUP, session_id: SESSION, section_id: SECTION_B },
    ]);
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "teaching_group.created", entityId: GROUP });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("refuses a Section that is not this session's before writing, and answers a failed read with try again", async () => {
    const supabase = setup({ "sections.select": { data: [{ id: SECTION_A }] } });
    expect(await createGroup("sunrise", group)).toMatchObject({ ok: false, field: "sections" });
    expect(callsOf(supabase, "teaching_groups", "insert")).toHaveLength(0);
    setup({ "sections.select": { error: { code: "08006", message: "connection failure" } } });
    expect(await createGroup("sunrise", group)).toEqual({ ok: false, error: COULDNT_REACH });
  });

  it("refuses Sections of two Classes before writing anything (#188)", async () => {
    const supabase = setup({
      "sections.select": { data: [{ id: SECTION_A, class_level_id: "class-ix" }, { id: SECTION_B, class_level_id: "class-x" }] },
    });
    expect(await createGroup("sunrise", group)).toEqual({
      ok: false,
      error: "A group's Sections all come from one Class. Teaching Classes together is not set up in Rahat yet.",
      field: "sections",
    });
    expect(callsOf(supabase, "teaching_groups", "insert")).toHaveLength(0);
  });

  it("closes a half-made group when its Sections are refused", async () => {
    const supabase = setup({
      "sections.select": { data: [{ id: SECTION_A }, { id: SECTION_B }] },
      "teaching_groups.insert": { data: { id: GROUP } },
      "teaching_group_sections.insert": { error: { code: "23503", message: "violates foreign key constraint on section" } },
    });
    expect(await createGroup("sunrise", group)).toMatchObject({ ok: false, field: "sections" });
    expect(callsOf(supabase, "teaching_groups", "update")[0]!.args[0]).toMatchObject({ closed_on: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  it("puts the database's refusals into words", async () => {
    setup({ "sections.select": { data: [{ id: SECTION_A }, { id: SECTION_B }] }, "teaching_groups.insert": { error: { code: "23514", hint: "group_needs_name" } } });
    expect(await createGroup("sunrise", group)).toEqual({ ok: false, error: "Give the group a name.", field: "name" });
    setup({ "sections.select": { data: [{ id: SECTION_A }, { id: SECTION_B }] }, "teaching_groups.insert": { error: { code: "42501" } } });
    expect(await createGroup("sunrise", group)).toEqual({ ok: false, error: NOT_ADMIN });
  });
});

describe("addGroupSection and closeGroup", () => {
  it("adds a Section to an open group of this school, in the group's session", async () => {
    const supabase = setup({
      "teaching_groups.select": { data: { id: GROUP, session_id: SESSION, closed_on: null } },
      "teaching_group_sections.select": { data: [{ sections: { class_level_id: "class-ix" } }] },
      "sections.select": { data: { class_level_id: "class-ix" } },
    });
    expect(await addGroupSection("sunrise", GROUP, SECTION_B)).toEqual({ ok: true, id: GROUP });
    expect(callsOf(supabase, "teaching_group_sections", "insert")[0]!.args[0]).toEqual({
      school_id: SCHOOL,
      teaching_group_id: GROUP,
      session_id: SESSION,
      section_id: SECTION_B,
    });
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "teaching_group.section_added" });
  });

  it("says when the group is gone or closed, when the Section is already in it, and answers a failed read with try again", async () => {
    setup({ "teaching_groups.select": { data: null } });
    expect(await addGroupSection("sunrise", GROUP, SECTION_B)).toEqual({ ok: false, error: "That group is no longer there. Reload the page." });
    setup({ "teaching_groups.select": { data: { id: GROUP, session_id: SESSION, closed_on: "2026-09-30" } } });
    expect(await addGroupSection("sunrise", GROUP, SECTION_B)).toEqual({ ok: false, error: "That group has closed, so it cannot be given a teacher." });
    setup({
      "teaching_groups.select": { data: { id: GROUP, session_id: SESSION, closed_on: null } },
      "sections.select": { data: { class_level_id: "class-ix" } },
      "teaching_group_sections.insert": { error: { code: "23505" } },
    });
    expect(await addGroupSection("sunrise", GROUP, SECTION_B)).toEqual({ ok: false, error: "That Section is already part of the group.", field: "sections" });
    setup({ "teaching_groups.select": { error: { code: "08006", message: "connection failure" } } });
    expect(await addGroupSection("sunrise", GROUP, SECTION_B)).toEqual({ ok: false, error: COULDNT_REACH });
  });

  it("refuses a Section of another Class, before writing and when the database refuses (#188)", async () => {
    const oneClass = "A group's Sections all come from one Class. Teaching Classes together is not set up in Rahat yet.";
    let supabase = setup({
      "teaching_groups.select": { data: { id: GROUP, session_id: SESSION, closed_on: null } },
      "teaching_group_sections.select": { data: [{ sections: { class_level_id: "class-ix" } }] },
      "sections.select": { data: { class_level_id: "class-x" } },
    });
    expect(await addGroupSection("sunrise", GROUP, SECTION_B)).toEqual({ ok: false, error: oneClass, field: "sections" });
    expect(callsOf(supabase, "teaching_group_sections", "insert")).toHaveLength(0);
    supabase = setup({
      "teaching_groups.select": { data: { id: GROUP, session_id: SESSION, closed_on: null } },
      "sections.select": { data: { class_level_id: "class-x" } },
      "teaching_group_sections.insert": { error: { code: "23514", hint: "group_one_class" } },
    });
    expect(await addGroupSection("sunrise", GROUP, SECTION_B)).toEqual({ ok: false, error: oneClass, field: "sections" });
  });

  it("closes a group today, only if it is still open, and records it", async () => {
    const supabase = setup({ "teaching_groups.update": { data: [{ id: GROUP }] } });
    expect(await closeGroup("sunrise", GROUP)).toEqual({ ok: true, id: GROUP });
    expect(callsOf(supabase, "teaching_groups", "update")[0]!.args[0]).toMatchObject({ closed_on: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
    expect(callsOf(supabase, "teaching_groups", "is")[0]!.args).toEqual(["closed_on", null]);
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "teaching_group.closed" });
    setup({ "teaching_groups.update": { data: [] } });
    expect(await closeGroup("sunrise", GROUP)).toEqual({ ok: false, error: "That group is no longer there. Reload the page." });
  });

  it("says a child's mark in a later test holds the group open, rather than try again (#1020)", async () => {
    setup({ "teaching_groups.update": { error: { code: "23514", hint: "membership_would_strand_marks" } } });
    expect(await closeGroup("sunrise", GROUP)).toEqual({
      ok: false,
      error:
        "A child has a mark in a test of this group dated after today, so the group can't close yet. Ask the teacher to correct the test's date or the mark first.",
    });
    expect(mockRecordEvent).not.toHaveBeenCalled();
    expect(console.error).not.toHaveBeenCalled();
  });
});

describe("assignTeacher and endAssignment", () => {
  const input = { groupId: GROUP, staffId: PERSON, from: "2026-04-01" };

  it("checks the form first, then writes the assignment and records it", async () => {
    setup();
    expect(await assignTeacher("sunrise", { ...input, staffId: "" })).toMatchObject({ ok: false, field: "staff" });
    expect(await assignTeacher("sunrise", { ...input, from: "2026-02-30" })).toMatchObject({ ok: false, field: "from" });
    expect(mockGateAdmin).not.toHaveBeenCalled();

    const supabase = setup({ "teaching_assignments.insert": { data: { id: ROW } } });
    expect(await assignTeacher("sunrise", input)).toEqual({ ok: true, id: ROW });
    expect(callsOf(supabase, "teaching_assignments", "insert")[0]!.args[0]).toEqual({
      school_id: SCHOOL,
      staff_id: PERSON,
      teaching_group_id: GROUP,
      valid_from: "2026-04-01",
    });
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "teaching_assignment.created", entityId: ROW });
  });

  it("puts the database's refusals into words", async () => {
    setup({ "teaching_assignments.insert": { error: { code: "23514", hint: "group_closed" } } });
    expect(await assignTeacher("sunrise", input)).toEqual({ ok: false, error: "That group has closed, so it cannot be given a teacher." });
    setup({ "teaching_assignments.insert": { error: { code: "23505" } } });
    expect(await assignTeacher("sunrise", input)).toEqual({ ok: false, error: "They already teach this group.", field: "staff" });
    setup({ "teaching_assignments.insert": { error: { code: "23503", message: "violates foreign key constraint teaching_assignments_staff_id_school_id_fkey" } } });
    expect(await assignTeacher("sunrise", input)).toMatchObject({ ok: false, field: "staff" });
    setup({ "teaching_assignments.insert": { error: { code: "42501" } } });
    expect(await assignTeacher("sunrise", input)).toEqual({ ok: false, error: NOT_ADMIN });
  });

  it("ends an open assignment on a day, only in this school, and says when it is gone or would end before it began", async () => {
    const supabase = setup({ "teaching_assignments.update": { data: [{ id: ROW }] } });
    expect(await endAssignment("sunrise", ROW, "2026-09-30")).toEqual({ ok: true, id: ROW });
    expect(callsOf(supabase, "teaching_assignments", "update")[0]!.args[0]).toEqual({ valid_to: "2026-09-30" });
    expect(callsOf(supabase, "teaching_assignments", "eq").map((c) => c.args)).toEqual([["id", ROW], ["school_id", SCHOOL]]);
    // No last day, or a later one, such as the session's last day an import gives (#647).
    expect(callsOf(supabase, "teaching_assignments", "or").map((c) => c.args)).toEqual([["valid_to.is.null,valid_to.gt.2026-09-30"]]);
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "teaching_assignment.ended", payload: { valid_to: "2026-09-30" } });

    setup({ "teaching_assignments.update": { data: [] } });
    expect(await endAssignment("sunrise", ROW, "2026-09-30")).toEqual({ ok: false, error: "That assignment is no longer there. Reload the page." });
    // It already ends on that day or sooner: an end never moves a last day later.
    mockRecordEvent.mockClear();
    setup({ "teaching_assignments.update": { data: [] }, "teaching_assignments.select": { data: { valid_to: "2026-09-01" } } });
    expect(await endAssignment("sunrise", ROW, "2026-09-30")).toEqual({ ok: false, error: "It already ends on 1 September 2026. To end it sooner, choose an earlier day.", field: "endsOn" });
    expect(mockRecordEvent).not.toHaveBeenCalled();
    setup({ "teaching_assignments.update": { data: [] }, "teaching_assignments.select": { error: { code: "PGRST000" } } });
    expect(await endAssignment("sunrise", ROW, "2026-09-30")).toEqual({ ok: false, error: COULDNT_REACH });
    setup({ "teaching_assignments.update": { error: { code: "23514", message: "teaching_assignments_dates_check" } } });
    expect(await endAssignment("sunrise", ROW, "2026-03-01")).toEqual({ ok: false, error: "It cannot end before it started.", field: "endsOn" });
    setup();
    expect(await endAssignment("sunrise", ROW, "soon")).toMatchObject({ ok: false, field: "endsOn" });
  });
});
