import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * The Class teacher and responsibility actions with Supabase and the admin
 * gate mocked. The database's own rules (only the admin writes, a code Rahat
 * or the school knows, a Section for a Class teacher, dates in order) are
 * proven in the RLS suite; here: the checks that come first, what is
 * written, the events ledger, how each refusal is put into words, and that a
 * failed read answers "couldn't reach" (#142).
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
  addResponsibilityKind,
  assignResponsibility,
  endResponsibility,
  removeResponsibilityKind,
  setResponsibilityKindInUse,
} from "./setup-responsibilities";

const SCHOOL = "school-1";
const STAFF = "staff-admin";
const NOT_ADMIN = "Only your school's admin can change this.";
const COULDNT_REACH = "Couldn't reach Rahat just now. Try again.";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const PERSON = id(1);
const SECTION = id(2);
const SUBJECT = id(3);
const ROW = id(4);

function setup(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "admin-user" }, responses });
  mockGateAdmin.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: STAFF } });
  return supabase;
}

function callsOf(supabase: ReturnType<typeof setup>, table: string, method: string): CallRecord[] {
  return supabase.callsFor(table).filter((c) => c.method === method);
}

const classTeacher = { staffId: PERSON, code: "class_teacher", sectionId: SECTION, from: "2026-04-01" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("assignResponsibility", () => {
  it("checks the form before asking anything", async () => {
    setup();
    expect(await assignResponsibility("sunrise", { ...classTeacher, staffId: "nope" })).toMatchObject({ ok: false, field: "staff" });
    expect(await assignResponsibility("sunrise", { ...classTeacher, code: "Head of dept" })).toMatchObject({ ok: false, field: "responsibility" });
    expect(await assignResponsibility("sunrise", { ...classTeacher, from: "1/4/2026" })).toMatchObject({ ok: false, field: "from" });
    // A Class teacher is Class teacher of a Section.
    expect(await assignResponsibility("sunrise", { ...classTeacher, sectionId: null })).toEqual({
      ok: false,
      error: "Choose the Section.",
      field: "section",
    });
    expect(mockGateAdmin).not.toHaveBeenCalled();
  });

  it("passes on the gate's refusal", async () => {
    setup();
    mockGateAdmin.mockResolvedValue({ ok: false, error: NOT_ADMIN });
    expect(await assignResponsibility("sunrise", classTeacher)).toEqual({ ok: false, error: NOT_ADMIN });
  });

  it("writes the assignment for this school and records it", async () => {
    const supabase = setup({ "responsibility_assignments.insert": { data: { id: ROW } } });
    expect(await assignResponsibility("sunrise", classTeacher)).toEqual({ ok: true, id: ROW });
    expect(callsOf(supabase, "responsibility_assignments", "insert")[0]!.args[0]).toEqual({
      school_id: SCHOOL,
      staff_id: PERSON,
      code: "class_teacher",
      section_id: SECTION,
      class_level_id: null,
      subject_id: null,
      class_level_ids: null,
      valid_from: "2026-04-01",
    });
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "responsibility.assigned", entityId: ROW });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("keeps one Class teacher per Section: a Section that has one is refused", async () => {
    const other = id(9);
    const supabase = setup({
      "responsibility_assignments.select": { data: [{ id: ROW, staff_id: other, valid_from: "2026-04-01" }] },
      "staff.select": { data: { full_name: "Ritu Verma", email: null } },
    });
    expect(await assignResponsibility("sunrise", classTeacher)).toEqual({
      ok: false,
      error: "This Section already has a Class teacher, Ritu Verma. A Section has one at a time: use Replace on the Class teachers list.",
      field: "section",
    });
    expect(callsOf(supabase, "responsibility_assignments", "insert")).toHaveLength(0);
  });

  it("records the Classes an in-charge leads, each once", async () => {
    const supabase = setup({ "responsibility_assignments.insert": { data: { id: ROW } } });
    const lvl = id(7);
    expect(
      await assignResponsibility("sunrise", { staffId: PERSON, code: "in_charge", classLevelIds: [lvl, lvl], from: "2026-04-01" }),
    ).toEqual({ ok: true, id: ROW });
    expect(callsOf(supabase, "responsibility_assignments", "insert")[0]!.args[0]).toMatchObject({ code: "in_charge", class_level_ids: [lvl] });
    setup();
    expect(await assignResponsibility("sunrise", { staffId: PERSON, code: "in_charge", classLevelIds: ["nope"], from: "2026-04-01" })).toMatchObject({
      ok: false,
      field: "classLevel",
    });
  });

  it("carries a school responsibility's subject, and no Section", async () => {
    const supabase = setup({ "responsibility_assignments.insert": { data: { id: ROW } } });
    expect(await assignResponsibility("sunrise", { staffId: PERSON, code: "hod", subjectId: SUBJECT, from: "2026-04-01" })).toEqual({ ok: true, id: ROW });
    expect(callsOf(supabase, "responsibility_assignments", "insert")[0]!.args[0]).toMatchObject({ code: "hod", section_id: null, subject_id: SUBJECT });
  });

  it("puts the database's refusals into words", async () => {
    setup({ "responsibility_assignments.insert": { error: { code: "23514", hint: "responsibility_unknown" } } });
    expect(await assignResponsibility("sunrise", { ...classTeacher, code: "hod" })).toEqual({
      ok: false,
      error: "That responsibility is not on your school's list. Reload the page.",
      field: "responsibility",
    });
    setup({ "responsibility_assignments.insert": { error: { code: "23514", hint: "class_teacher_needs_section" } } });
    expect(await assignResponsibility("sunrise", classTeacher)).toMatchObject({ ok: false, field: "section" });
    // Someone became the Section's Class teacher since the page was read.
    setup({ "responsibility_assignments.insert": { error: { code: "23514", hint: "class_teacher_taken" } } });
    expect(await assignResponsibility("sunrise", classTeacher)).toEqual({
      ok: false,
      error: "This Section already has a Class teacher. A Section has one at a time: use Replace on the Class teachers list.",
      field: "section",
    });
    setup({ "responsibility_assignments.insert": { error: { code: "23505" } } });
    expect(await assignResponsibility("sunrise", classTeacher)).toEqual({ ok: false, error: "They already hold this.", field: "staff" });
    setup({ "responsibility_assignments.insert": { error: { code: "42501" } } });
    expect(await assignResponsibility("sunrise", classTeacher)).toEqual({ ok: false, error: NOT_ADMIN });
    setup({ "responsibility_assignments.insert": { error: { code: "08006", message: "connection failure" } } });
    expect(await assignResponsibility("sunrise", classTeacher)).toEqual({ ok: false, error: "Couldn't save. Try again in a moment." });
  });
});

describe("endResponsibility", () => {
  it("ends an open assignment on a day, only in this school, and records it", async () => {
    const supabase = setup({ "responsibility_assignments.update": { data: [{ id: ROW }] } });
    expect(await endResponsibility("sunrise", ROW, "2026-09-30")).toEqual({ ok: true, id: ROW });
    expect(callsOf(supabase, "responsibility_assignments", "update")[0]!.args[0]).toEqual({ valid_to: "2026-09-30" });
    expect(callsOf(supabase, "responsibility_assignments", "eq").map((c) => c.args)).toEqual([["id", ROW], ["school_id", SCHOOL]]);
    expect(callsOf(supabase, "responsibility_assignments", "is")[0]!.args).toEqual(["valid_to", null]);
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "responsibility.ended", payload: { valid_to: "2026-09-30" } });
  });

  it("refuses a bad day first, says when it would end before it began, and when it is gone", async () => {
    setup();
    expect(await endResponsibility("sunrise", ROW, "30/9/2026")).toMatchObject({ ok: false, field: "endsOn" });
    expect(mockGateAdmin).not.toHaveBeenCalled();
    setup({ "responsibility_assignments.update": { error: { code: "23514", message: "responsibility_assignments_dates_check" } } });
    expect(await endResponsibility("sunrise", ROW, "2026-03-01")).toEqual({ ok: false, error: "It cannot end before it started.", field: "from" });
    setup({ "responsibility_assignments.update": { data: [] } });
    expect(await endResponsibility("sunrise", ROW, "2026-09-30")).toEqual({ ok: false, error: "That assignment is no longer there. Reload the page." });
  });
});

describe("the school's own responsibilities", () => {
  it("adds one from its label, after Rahat's presets and the school's own, and records it", async () => {
    const supabase = setup({
      "vocab.select": { data: [{ sort_order: 10 }, { sort_order: 24 }, { sort_order: 100 }] },
      "vocab.insert": { data: { id: "v2" } },
    });
    expect(await addResponsibilityKind("sunrise", { label: "  Head of   department " })).toEqual({ ok: true, id: "v2" });
    expect(callsOf(supabase, "vocab", "insert")[0]!.args[0]).toEqual({
      school_id: SCHOOL,
      domain: "responsibility",
      code: "head_of_department",
      label: "Head of department",
      sort_order: 101,
    });
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "responsibility_kind.created", payload: { code: "head_of_department" } });
  });

  it("refuses an empty label, Rahat's own Class teacher, and a repeat", async () => {
    setup();
    expect(await addResponsibilityKind("sunrise", { label: " " })).toMatchObject({ ok: false, field: "label" });
    expect(await addResponsibilityKind("sunrise", { label: "Class teacher" })).toEqual({
      ok: false,
      error: "Class teacher is built into Rahat already.",
      field: "label",
    });
    expect(mockGateAdmin).not.toHaveBeenCalled();
    setup({ "vocab.insert": { error: { code: "23505" } } });
    expect(await addResponsibilityKind("sunrise", { label: "Head of department" })).toEqual({
      ok: false,
      error: "Your school already has that responsibility.",
      field: "label",
    });
  });

  it("answers a failed count with try again, never by pretending the list is empty", async () => {
    setup({ "vocab.select": { error: { code: "08006", message: "connection failure" } } });
    expect(await addResponsibilityKind("sunrise", { label: "Coordinator" })).toEqual({ ok: false, error: COULDNT_REACH });
  });

  it("removes one nobody has ever held, and keeps one somebody has", async () => {
    const supabase = setup({ "responsibility_assignments.select": { data: [] }, "vocab.delete": { data: [{ id: "v2" }] } });
    expect(await removeResponsibilityKind("sunrise", "head_of_department")).toEqual({ ok: true, id: "v2" });
    expect(callsOf(supabase, "vocab", "eq").map((c) => c.args)).toEqual([
      ["school_id", SCHOOL],
      ["domain", "responsibility"],
      ["code", "head_of_department"],
    ]);
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "responsibility_kind.removed" });

    const kept = setup({ "responsibility_assignments.select": { data: [{ id: ROW }] } });
    expect(await removeResponsibilityKind("sunrise", "head_of_department")).toEqual({
      ok: false,
      error: "Someone holds or has held that responsibility, so it stays on the list.",
    });
    expect(callsOf(kept, "vocab", "delete")).toHaveLength(0);
  });

  it("says a preset is stopped, not removed, when the database keeps it", async () => {
    setup({ "responsibility_assignments.select": { data: [] }, "vocab.delete": { error: { code: "23514", hint: "responsibility_preset_kept" } } });
    expect(await removeResponsibilityKind("sunrise", "examination_duty")).toEqual({
      ok: false,
      error: "Rahat's usual responsibilities are stopped, not removed. Use Stop using instead.",
    });
  });

  it("stops using a responsibility and uses it again, and records each", async () => {
    const stopped = setup({ "vocab.update": { data: [{ id: "v7" }] } });
    expect(await setResponsibilityKindInUse("sunrise", "examination_duty", false)).toEqual({ ok: true, id: "v7" });
    expect(callsOf(stopped, "vocab", "update")[0]!.args[0]).toEqual({ archived_at: expect.any(String) });
    expect(mockRecordEvent.mock.calls.at(-1)![1]).toMatchObject({ action: "responsibility_kind.stopped" });

    const again = setup({ "vocab.update": { data: [{ id: "v7" }] } });
    expect(await setResponsibilityKindInUse("sunrise", "examination_duty", true)).toEqual({ ok: true, id: "v7" });
    expect(callsOf(again, "vocab", "update")[0]!.args[0]).toEqual({ archived_at: null });
    expect(mockRecordEvent.mock.calls.at(-1)![1]).toMatchObject({ action: "responsibility_kind.used_again" });

    setup();
    expect(await setResponsibilityKindInUse("sunrise", "class_teacher", false)).toMatchObject({ ok: false });
    setup({ "vocab.update": { data: [] } });
    expect(await setResponsibilityKindInUse("sunrise", "examination_duty", false)).toEqual({
      ok: false,
      error: "That is no longer there. Reload the page.",
    });
  });

  it("says a stopped responsibility is not given again", async () => {
    setup({ "responsibility_assignments.insert": { error: { code: "23514", hint: "responsibility_retired" } } });
    expect(
      await assignResponsibility("sunrise", { staffId: PERSON, code: "examination_duty", from: "2026-10-03" }),
    ).toEqual({ ok: false, error: "Your school has stopped using that responsibility. Use it again first.", field: "responsibility" });
  });

  it("never removes Rahat's two, and answers a failed read with try again", async () => {
    setup();
    expect(await removeResponsibilityKind("sunrise", "class_teacher")).toMatchObject({ ok: false });
    expect(mockGateAdmin).not.toHaveBeenCalled();
    setup({ "responsibility_assignments.select": { error: { code: "08006", message: "connection failure" } } });
    expect(await removeResponsibilityKind("sunrise", "hod")).toEqual({ ok: false, error: COULDNT_REACH });
  });
});
