import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * The Subjects actions with Supabase mocked. The admin gate is mocked too: its
 * own rules are tested in lib/school/admin-action.test.ts, and the database's
 * rules (who may write, a taught subject cannot be deleted) in the RLS suite.
 * Here: the checks that come first, exactly what is written and where, the
 * events ledger, how each refusal is put into words, and, above all, that a
 * save keeps the rows of subjects still taught and touches no other subject.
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
  addSubjects,
  archiveSubject,
  copyClassSubjects,
  removeSubject,
  restoreSubject,
  saveClassSubjects,
  updateSubject,
} from "./setup-subjects";

const SCHOOL = "school-1";
const STAFF = "staff-admin";
const TRY_AGAIN = "Couldn't save. Try again in a moment.";
const NOT_ADMIN = "Only your school's admin can change this.";

/** A well-formed id, numbered, so tests read as "subject 1", "Class 2". */
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const HINDI = id(1);
const SANSKRIT = id(2);
const ENGLISH = id(3);
const FRENCH = id(4);
const MATHS = id(5);
const SESSION = id(10);
const CLASS_IV = id(20);
const CLASS_V = id(21);
const CLASS_VI = id(22);

function setup(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "admin-user" }, responses });
  mockGateAdmin.mockResolvedValue({
    ok: true,
    actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: STAFF },
  });
  return supabase;
}

/** The calls of one kind (insert, update, delete, in, eq …) made on a table. */
function callsOf(supabase: ReturnType<typeof setup>, table: string, method: string): CallRecord[] {
  return supabase.callsFor(table).filter((c) => c.method === method);
}

/** An insert that echoes back ids for the rows it was given. */
function echoInsert(prefix: string) {
  return (chain: CallRecord[]) => ({
    data: (chain[0]!.args[0] as Record<string, unknown>[]).map((r, i) => ({ id: `${prefix}-${i}`, ...r })),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
});

// ─── the list of subjects ────────────────────────────────────────────────────

describe("addSubjects", () => {
  it("checks what was typed before asking the database anything", async () => {
    setup();
    expect(await addSubjects("sunrise", " \n, ")).toEqual({
      ok: false,
      error: "Write at least one subject, such as English.",
      field: "name",
    });
    expect(await addSubjects("sunrise", `English\n${"x".repeat(61)}`)).toMatchObject({ ok: false, field: "name" });
    const many = Array.from({ length: 101 }, (_, i) => `Subject ${i}`).join("\n");
    expect(await addSubjects("sunrise", many)).toMatchObject({ ok: false, error: "Add up to 100 subjects at a time." });
    expect(mockGateAdmin).not.toHaveBeenCalled();
  });

  it("passes on the gate's refusal and writes nothing", async () => {
    const supabase = setup();
    mockGateAdmin.mockResolvedValue({ ok: false, error: NOT_ADMIN });
    expect(await addSubjects("sunrise", "English")).toEqual({ ok: false, error: NOT_ADMIN });
    expect(supabase.calls).toHaveLength(0);
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("adds the new ones in the school, skips and reports the rest, and records each", async () => {
    const supabase = setup({
      "subjects.select": {
        data: [
          { name: "Hindi", archived_at: null },
          { name: "Sanskrit", archived_at: "2026-05-01T00:00:00Z" },
        ],
      },
      "subjects.insert": echoInsert("new"),
    });
    expect(await addSubjects("sunrise", "English, hindi\n  Mathematics \n\nsanskrit, english")).toEqual({
      ok: true,
      added: ["English", "Mathematics"],
      alreadyListed: ["Hindi"],
      noLongerOffered: ["Sanskrit"],
    });
    expect(callsOf(supabase, "subjects", "eq")[0]!.args).toEqual(["school_id", SCHOOL]);
    expect(callsOf(supabase, "subjects", "insert")[0]!.args[0]).toEqual([
      { school_id: SCHOOL, name: "English" },
      { school_id: SCHOOL, name: "Mathematics" },
    ]);
    expect(mockRecordEvent).toHaveBeenCalledTimes(2);
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({
      schoolId: SCHOOL,
      actorId: STAFF,
      entityType: "subject",
      entityId: "new-0",
      action: "subject.created",
      payload: { name: "English" },
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("writes nothing when every name is already there", async () => {
    const supabase = setup({ "subjects.select": { data: [{ name: "Hindi", archived_at: null }] } });
    expect(await addSubjects("sunrise", "HINDI")).toEqual({
      ok: true,
      added: [],
      alreadyListed: ["Hindi"],
      noLongerOffered: [],
    });
    expect(callsOf(supabase, "subjects", "insert")).toHaveLength(0);
    expect(mockRecordEvent).not.toHaveBeenCalled();
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("says so when another tab added one of them a moment ago", async () => {
    setup({
      "subjects.select": { data: [] },
      "subjects.insert": { error: { code: "23505", message: 'duplicate key value violates unique constraint "subjects_name_uq"' } },
    });
    expect(await addSubjects("sunrise", "English")).toEqual({
      ok: false,
      error: "One of these subjects was added a moment ago. Look at your list and try again.",
      field: "name",
    });
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  it("says try again, and logs, when the database fails for another reason", async () => {
    setup({ "subjects.select": { error: { code: "08006", message: "connection failure" } } });
    expect(await addSubjects("sunrise", "English")).toEqual({ ok: false, error: TRY_AGAIN });
    expect(console.error).toHaveBeenCalled();
  });
});

describe("updateSubject", () => {
  it("checks the name and short name before asking the database anything", async () => {
    setup();
    expect(await updateSubject("sunrise", HINDI, { name: "  ", shortName: null })).toMatchObject({ ok: false, field: "name" });
    expect(await updateSubject("sunrise", HINDI, { name: "x".repeat(61), shortName: null })).toMatchObject({
      ok: false,
      error: "That name is too long.",
      field: "name",
    });
    expect(await updateSubject("sunrise", HINDI, { name: "Hindi", shortName: "x".repeat(13) })).toMatchObject({
      ok: false,
      field: "shortName",
    });
    expect(await updateSubject("sunrise", "not-an-id", { name: "Hindi", shortName: null })).toEqual({
      ok: false,
      error: "That subject no longer exists.",
    });
    expect(mockGateAdmin).not.toHaveBeenCalled();
  });

  it("names the other subject that already has the name, offered or not", async () => {
    const supabase = setup({
      "subjects.select": {
        data: [
          { id: HINDI, name: "Hindi", archived_at: null },
          { id: SANSKRIT, name: "Sanskrit", archived_at: "2026-05-01T00:00:00Z" },
          { id: ENGLISH, name: "English", archived_at: null },
        ],
      },
    });
    expect(await updateSubject("sunrise", HINDI, { name: "english", shortName: null })).toEqual({
      ok: false,
      error: "There is already a subject called English.",
      field: "name",
    });
    expect(await updateSubject("sunrise", HINDI, { name: "SANSKRIT", shortName: null })).toEqual({
      ok: false,
      error: "There is already a subject called Sanskrit, under No longer offered.",
      field: "name",
    });
    expect(callsOf(supabase, "subjects", "update")).toHaveLength(0);
  });

  it("renames a subject in the school, not counting it against itself, and records it", async () => {
    const supabase = setup({
      "subjects.select": { data: [{ id: HINDI, name: "Hindi", archived_at: null }] },
      "subjects.update": { data: [{ id: HINDI }] },
    });
    expect(await updateSubject("sunrise", HINDI, { name: " hindi  ", shortName: " Hin " })).toEqual({ ok: true, id: HINDI });
    expect(callsOf(supabase, "subjects", "update")[0]!.args[0]).toEqual({ name: "hindi", short_name: "Hin" });
    const scoped = callsOf(supabase, "subjects", "eq").map((c) => c.args);
    expect(scoped).toContainEqual(["id", HINDI]);
    expect(scoped).toContainEqual(["school_id", SCHOOL]);
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({
      entityType: "subject",
      entityId: HINDI,
      action: "subject.updated",
      payload: { name: "hindi", short_name: "Hin" },
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("stores an empty short name as none", async () => {
    const supabase = setup({ "subjects.select": { data: [] }, "subjects.update": { data: [{ id: HINDI }] } });
    await updateSubject("sunrise", HINDI, { name: "Hindi", shortName: "  " });
    expect(callsOf(supabase, "subjects", "update")[0]!.args[0]).toEqual({ name: "Hindi", short_name: null });
  });

  it("says so when the subject has gone, or the database finds a twin", async () => {
    setup({ "subjects.select": { data: [] }, "subjects.update": { data: [] } });
    expect(await updateSubject("sunrise", HINDI, { name: "Hindi", shortName: null })).toEqual({
      ok: false,
      error: "That subject no longer exists.",
    });
    setup({ "subjects.select": { data: [] }, "subjects.update": { error: { code: "23505", message: "duplicate key" } } });
    expect(await updateSubject("sunrise", HINDI, { name: "Hindi", shortName: null })).toEqual({
      ok: false,
      error: "There is already a subject called Hindi.",
      field: "name",
    });
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });
});

describe("removeSubject", () => {
  it("removes a subject that is taught nowhere, and records its name", async () => {
    const supabase = setup({
      "subjects.select": { data: { id: HINDI, name: "Hindi" } },
      "subjects.delete": { data: [{ id: HINDI, name: "Hindi" }] },
    });
    expect(await removeSubject("sunrise", HINDI)).toEqual({ ok: true });
    const scoped = callsOf(supabase, "subjects", "eq").map((c) => c.args);
    expect(scoped).toContainEqual(["school_id", SCHOOL]);
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "subject.removed", payload: { name: "Hindi" } });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("explains, in the school's own words, that a taught subject stays", async () => {
    setup({
      "subjects.select": { data: { id: HINDI, name: "Hindi" } },
      "subjects.delete": {
        error: { code: "23503", message: 'violates foreign key constraint "class_subjects_subject_id_school_id_fkey"' },
      },
      "school_settings.select": { data: [{ key: "term_for_class", value: "Grade" }] },
    });
    expect(await removeSubject("sunrise", HINDI)).toEqual({
      ok: false,
      error: "Hindi is taught in at least one Grade, so it cannot be removed.",
    });
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  it("says so when the subject has gone, without trying to delete", async () => {
    const supabase = setup({ "subjects.select": { data: null } });
    expect(await removeSubject("sunrise", HINDI)).toEqual({ ok: false, error: "That subject no longer exists." });
    expect(callsOf(supabase, "subjects", "delete")).toHaveLength(0);
    expect(await removeSubject("sunrise", "nope")).toEqual({ ok: false, error: "That subject no longer exists." });
  });
});

describe("archiveSubject", () => {
  const SESSIONS = [
    { id: "s-past", name: "2025-26", starts_on: "2025-04-01", ends_on: "2026-03-31" },
    { id: "s-now", name: "2026-27", starts_on: "2026-04-01", ends_on: "2027-03-31" },
    { id: "s-next", name: "2027-28", starts_on: "2027-04-01", ends_on: "2028-03-31" },
  ];

  function at(iso: string) {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(iso));
  }

  it("refuses while the subject is taught in a session that has not ended, and names it", async () => {
    at("2026-09-22T06:00:00Z");
    const supabase = setup({
      "subjects.select": { data: { id: HINDI, name: "Hindi", archived_at: null } },
      "class_subjects.select": { data: [{ session_id: "s-past" }, { session_id: "s-next" }, { session_id: "s-now" }] },
      "academic_sessions.select": { data: SESSIONS },
    });
    expect(await archiveSubject("sunrise", HINDI)).toEqual({
      ok: false,
      error: "Hindi is still taught in 2026-27 and 2027-28. Set it to Not taught there first.",
    });
    expect(callsOf(supabase, "subjects", "update")).toHaveLength(0);
    expect(callsOf(supabase, "class_subjects", "eq").map((c) => c.args)).toContainEqual(["school_id", SCHOOL]);
  });

  it("stops offering a subject taught only in sessions that have ended", async () => {
    at("2026-09-22T06:00:00Z");
    const supabase = setup({
      "subjects.select": { data: { id: HINDI, name: "Hindi", archived_at: null } },
      "class_subjects.select": { data: [{ session_id: "s-past" }] },
      "academic_sessions.select": { data: SESSIONS },
      "subjects.update": { data: [{ id: HINDI }] },
    });
    expect(await archiveSubject("sunrise", HINDI)).toEqual({ ok: true, id: HINDI });
    const update = callsOf(supabase, "subjects", "update")[0]!.args[0] as { archived_at: string };
    expect(update.archived_at).toBe("2026-09-22T06:00:00.000Z");
    expect(callsOf(supabase, "subjects", "eq").map((c) => c.args)).toContainEqual(["school_id", SCHOOL]);
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "subject.archived", payload: { name: "Hindi" } });
  });

  it("goes by the day in India: a session that ended yesterday there has ended", async () => {
    // 20:00 UTC on 31 March is already 1 April in India.
    at("2026-03-31T20:00:00Z");
    setup({
      "subjects.select": { data: { id: HINDI, name: "Hindi", archived_at: null } },
      "class_subjects.select": { data: [{ session_id: "s-past" }] },
      "academic_sessions.select": { data: SESSIONS },
      "subjects.update": { data: [{ id: HINDI }] },
    });
    expect(await archiveSubject("sunrise", HINDI)).toEqual({ ok: true, id: HINDI });
  });

  it("does nothing more for a subject already stopped, and says when one has gone", async () => {
    const supabase = setup({
      "subjects.select": { data: { id: HINDI, name: "Hindi", archived_at: "2026-05-01T00:00:00Z" } },
      "class_subjects.select": { data: [] },
      "academic_sessions.select": { data: [] },
    });
    expect(await archiveSubject("sunrise", HINDI)).toEqual({ ok: true, id: HINDI });
    expect(callsOf(supabase, "subjects", "update")).toHaveLength(0);
    setup({ "subjects.select": { data: null }, "class_subjects.select": { data: [] }, "academic_sessions.select": { data: [] } });
    expect(await archiveSubject("sunrise", HINDI)).toEqual({ ok: false, error: "That subject no longer exists." });
  });
});

describe("restoreSubject", () => {
  it("offers a subject again, in the school, and records it", async () => {
    const supabase = setup({ "subjects.update": { data: [{ id: HINDI, name: "Hindi" }] } });
    expect(await restoreSubject("sunrise", HINDI)).toEqual({ ok: true, id: HINDI });
    expect(callsOf(supabase, "subjects", "update")[0]!.args[0]).toEqual({ archived_at: null });
    expect(callsOf(supabase, "subjects", "eq").map((c) => c.args)).toContainEqual(["school_id", SCHOOL]);
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "subject.restored", entityId: HINDI });
  });

  it("says so when the subject has gone", async () => {
    setup({ "subjects.update": { data: [] } });
    expect(await restoreSubject("sunrise", HINDI)).toEqual({ ok: false, error: "That subject no longer exists." });
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });
});

// ─── the subjects taught in a Class ──────────────────────────────────────────

describe("saveClassSubjects", () => {
  const OUT_OF_DATE = "This page is out of date. Reload it and try again.";

  it("checks the form before asking the database anything", async () => {
    setup();
    expect(await saveClassSubjects("sunrise", SESSION, CLASS_IV, [{ subjectId: HINDI, taughtTo: "by_choice", choiceName: "  " }])).toEqual({
      ok: false,
      error: "Give the choice a name, such as Second language.",
      subjectId: HINDI,
    });
    expect(
      await saveClassSubjects("sunrise", SESSION, CLASS_IV, [{ subjectId: HINDI, taughtTo: "by_choice", choiceName: "x".repeat(41) }]),
    ).toMatchObject({ ok: false, subjectId: HINDI });
    expect(
      await saveClassSubjects("sunrise", SESSION, CLASS_IV, [{ subjectId: HINDI, taughtTo: "everyone" as never }]),
    ).toEqual({ ok: false, error: OUT_OF_DATE });
    expect(
      await saveClassSubjects("sunrise", SESSION, CLASS_IV, [
        { subjectId: HINDI, taughtTo: null },
        { subjectId: HINDI, taughtTo: "whole_section" },
      ]),
    ).toEqual({ ok: false, error: OUT_OF_DATE });
    expect(await saveClassSubjects("sunrise", SESSION, CLASS_IV, [{ subjectId: "x", taughtTo: null }])).toEqual({
      ok: false,
      error: OUT_OF_DATE,
    });
    expect(await saveClassSubjects("sunrise", "x", CLASS_IV, [])).toEqual({ ok: false, error: OUT_OF_DATE });
    expect(await saveClassSubjects("sunrise", SESSION, CLASS_IV, "nope" as never)).toEqual({ ok: false, error: OUT_OF_DATE });
    expect(mockGateAdmin).not.toHaveBeenCalled();
  });

  it("passes on the gate's refusal and writes nothing", async () => {
    const supabase = setup();
    mockGateAdmin.mockResolvedValue({ ok: false, error: NOT_ADMIN });
    expect(await saveClassSubjects("sunrise", SESSION, CLASS_IV, [{ subjectId: HINDI, taughtTo: "whole_section" }])).toEqual({
      ok: false,
      error: NOT_ADMIN,
    });
    expect(supabase.calls).toHaveLength(0);
  });

  function classResponses(existing: unknown[], extra: MockResponses = {}): MockResponses {
    return {
      "academic_sessions.select": { data: { id: SESSION } },
      "class_levels.select": { data: { id: CLASS_IV, name: "Class IV" } },
      "subjects.select": {
        data: [
          { id: HINDI, name: "Hindi", archived_at: null },
          { id: SANSKRIT, name: "Sanskrit", archived_at: null },
          { id: ENGLISH, name: "English", archived_at: null },
          { id: FRENCH, name: "French", archived_at: null },
        ],
      },
      "class_subjects.select": { data: existing },
      "class_subjects.delete": (chain) => ({
        data: (chain.find((c) => c.method === "in")!.args[1] as string[]).map((rowId) => ({ id: rowId })),
      }),
      "class_subjects.update": { data: [{ id: "updated" }] },
      "class_subjects.insert": echoInsert("new"),
      ...extra,
    };
  }

  const EXISTING = [
    { id: "r-hindi", class_level_id: CLASS_IV, subject_id: HINDI, taught_to: "whole_section", choice_block: null },
    { id: "r-sanskrit", class_level_id: CLASS_IV, subject_id: SANSKRIT, taught_to: "by_choice", choice_block: "Second language" },
    { id: "r-maths", class_level_id: CLASS_IV, subject_id: MATHS, taught_to: "whole_section", choice_block: null },
  ];

  it("changes rows in place, removes only those set to not taught, adds the new, and leaves other subjects alone", async () => {
    const supabase = setup(classResponses(EXISTING));
    expect(
      await saveClassSubjects("sunrise", SESSION, CLASS_IV, [
        { subjectId: HINDI, taughtTo: "by_choice", choiceName: " second  LANGUAGE " },
        { subjectId: SANSKRIT, taughtTo: null },
        { subjectId: ENGLISH, taughtTo: "whole_section", choiceName: "ignored" },
        { subjectId: FRENCH, taughtTo: "by_choice", choiceName: "Second Language" },
      ]),
    ).toEqual({ ok: true, id: CLASS_IV });

    // Everything read and written is scoped to the admin's school.
    for (const table of ["academic_sessions", "class_levels", "subjects", "class_subjects"]) {
      expect(callsOf(supabase, table, "eq").map((c) => c.args), table).toContainEqual(["school_id", SCHOOL]);
    }
    // Sanskrit alone is removed; Mathematics, not on the form, is untouched.
    const deletes = callsOf(supabase, "class_subjects", "delete");
    expect(deletes).toHaveLength(1);
    expect(callsOf(supabase, "class_subjects", "in").map((c) => c.args)).toContainEqual(["id", ["r-sanskrit"]]);
    // Hindi keeps its row and joins the choice under its stored spelling.
    expect(callsOf(supabase, "class_subjects", "update").map((c) => c.args[0])).toEqual([
      { taught_to: "by_choice", choice_block: "Second language" },
    ]);
    expect(callsOf(supabase, "class_subjects", "eq").map((c) => c.args)).toContainEqual(["id", "r-hindi"]);
    expect(callsOf(supabase, "class_subjects", "insert")[0]!.args[0]).toEqual([
      {
        school_id: SCHOOL,
        session_id: SESSION,
        class_level_id: CLASS_IV,
        subject_id: ENGLISH,
        taught_to: "whole_section",
        choice_block: null,
      },
      {
        school_id: SCHOOL,
        session_id: SESSION,
        class_level_id: CLASS_IV,
        subject_id: FRENCH,
        taught_to: "by_choice",
        choice_block: "Second language",
      },
    ]);

    const actions = mockRecordEvent.mock.calls.map((c) => (c[1] as { action: string }).action).sort();
    expect(actions).toEqual([
      "class_subject.created",
      "class_subject.created",
      "class_subject.removed",
      "class_subject.updated",
    ]);
    expect(mockRecordEvent.mock.calls.map((c) => c[1])).toContainEqual(
      expect.objectContaining({ entityType: "class_subject", entityId: "new-0", actorId: STAFF, schoolId: SCHOOL }),
    );
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("writes nothing when nothing changed", async () => {
    const supabase = setup(classResponses(EXISTING));
    expect(
      await saveClassSubjects("sunrise", SESSION, CLASS_IV, [
        { subjectId: HINDI, taughtTo: "whole_section" },
        { subjectId: SANSKRIT, taughtTo: "by_choice", choiceName: "Second language" },
        { subjectId: FRENCH, taughtTo: null },
      ]),
    ).toEqual({ ok: true, id: CLASS_IV });
    for (const method of ["insert", "update", "delete"]) expect(callsOf(supabase, "class_subjects", method)).toHaveLength(0);
    expect(mockRecordEvent).not.toHaveBeenCalled();
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("will not newly set a subject no longer offered, but lets one stay where it is set", async () => {
    const archived = {
      "subjects.select": {
        data: [
          { id: HINDI, name: "Hindi", archived_at: "2026-05-01T00:00:00Z" },
          { id: FRENCH, name: "French", archived_at: "2026-05-01T00:00:00Z" },
        ],
      },
    };
    let supabase = setup(classResponses(EXISTING, archived));
    expect(await saveClassSubjects("sunrise", SESSION, CLASS_IV, [{ subjectId: FRENCH, taughtTo: "whole_section" }])).toEqual({
      ok: false,
      error: "French is no longer offered. Offer it again on the Subjects page first.",
      subjectId: FRENCH,
    });
    expect(callsOf(supabase, "class_subjects", "insert")).toHaveLength(0);

    supabase = setup(classResponses(EXISTING, archived));
    expect(
      await saveClassSubjects("sunrise", SESSION, CLASS_IV, [{ subjectId: HINDI, taughtTo: "by_choice", choiceName: "Elective" }]),
    ).toEqual({ ok: true, id: CLASS_IV });
  });

  it("says the session or the Class has gone, in the school's own words", async () => {
    setup(classResponses(EXISTING, { "academic_sessions.select": { data: null } }));
    expect(await saveClassSubjects("sunrise", SESSION, CLASS_IV, [{ subjectId: HINDI, taughtTo: null }])).toEqual({
      ok: false,
      error: "That session no longer exists.",
    });
    setup(
      classResponses(EXISTING, {
        "class_levels.select": { data: null },
        "school_settings.select": { data: [{ key: "term_for_class", value: "Standard" }] },
      }),
    );
    expect(await saveClassSubjects("sunrise", SESSION, CLASS_IV, [{ subjectId: HINDI, taughtTo: null }])).toEqual({
      ok: false,
      error: "That Standard no longer exists.",
    });
  });

  it("asks for a reload when the subjects changed in another tab", async () => {
    const CHANGED = "These subjects were changed a moment ago. Reload the page and try again.";
    // A subject on the form was removed meanwhile.
    setup(classResponses(EXISTING, { "subjects.select": { data: [] } }));
    expect(await saveClassSubjects("sunrise", SESSION, CLASS_IV, [{ subjectId: HINDI, taughtTo: null }])).toEqual({
      ok: false,
      error: CHANGED,
    });
    // Another tab set English here first.
    setup(classResponses(EXISTING, { "class_subjects.insert": { error: { code: "23505", message: "duplicate key" } } }));
    expect(await saveClassSubjects("sunrise", SESSION, CLASS_IV, [{ subjectId: ENGLISH, taughtTo: "whole_section" }])).toEqual({
      ok: false,
      error: CHANGED,
    });
    // A row to change was removed meanwhile.
    setup(classResponses(EXISTING, { "class_subjects.update": { data: [] } }));
    expect(
      await saveClassSubjects("sunrise", SESSION, CLASS_IV, [{ subjectId: HINDI, taughtTo: "by_choice", choiceName: "Elective" }]),
    ).toEqual({ ok: false, error: CHANGED });
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  it("says a child's later mark holds a Section's group open when a subject stops being taught to the whole Section (#1020)", async () => {
    const MARKS =
      "A child has a mark in a test of one of these subjects dated after today, so that Section's group for it can't close yet. Ask the teacher to correct the test's date or the mark first.";
    // Stopping Hindi in the Class closes its whole-Section groups.
    setup(classResponses(EXISTING, { "class_subjects.delete": { error: { code: "23514", hint: "membership_would_strand_marks" } } }));
    expect(await saveClassSubjects("sunrise", SESSION, CLASS_IV, [{ subjectId: HINDI, taughtTo: null }])).toEqual({
      ok: false,
      error: MARKS,
    });
    // Hindi taught by choice from now on closes them too.
    setup(classResponses(EXISTING, { "class_subjects.update": { error: { code: "23514", hint: "membership_would_strand_marks" } } }));
    expect(
      await saveClassSubjects("sunrise", SESSION, CLASS_IV, [{ subjectId: HINDI, taughtTo: "by_choice", choiceName: "Elective" }]),
    ).toEqual({ ok: false, error: MARKS });
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  it("says try again, and logs, when a write fails for another reason", async () => {
    setup(classResponses(EXISTING, { "class_subjects.delete": { error: { code: "08006", message: "connection failure" } } }));
    expect(await saveClassSubjects("sunrise", SESSION, CLASS_IV, [{ subjectId: HINDI, taughtTo: null }])).toEqual({
      ok: false,
      error: TRY_AGAIN,
    });
    expect(console.error).toHaveBeenCalled();
  });
});

describe("copyClassSubjects", () => {
  const ROWS = [
    // Class IV, the source.
    { id: "iv-hindi", class_level_id: CLASS_IV, subject_id: HINDI, taught_to: "whole_section", choice_block: null },
    { id: "iv-english", class_level_id: CLASS_IV, subject_id: ENGLISH, taught_to: "whole_section", choice_block: null },
    { id: "iv-sanskrit", class_level_id: CLASS_IV, subject_id: SANSKRIT, taught_to: "by_choice", choice_block: "Second language" },
    // Class V has Hindi as a choice and Mathematics; Class VI has nothing.
    { id: "v-hindi", class_level_id: CLASS_V, subject_id: HINDI, taught_to: "by_choice", choice_block: "Elective" },
    { id: "v-maths", class_level_id: CLASS_V, subject_id: MATHS, taught_to: "whole_section", choice_block: null },
  ];

  function copyResponses(extra: MockResponses = {}): MockResponses {
    return {
      "academic_sessions.select": { data: { id: SESSION } },
      "class_levels.select": { data: [{ id: CLASS_IV }, { id: CLASS_V }, { id: CLASS_VI }] },
      "class_subjects.select": { data: ROWS },
      "class_subjects.delete": (chain) => ({
        data: (chain.find((c) => c.method === "in")!.args[1] as string[]).map((rowId) => ({ id: rowId })),
      }),
      "class_subjects.update": { data: [{ id: "updated" }] },
      "class_subjects.insert": echoInsert("new"),
      ...extra,
    };
  }

  it("refuses malformed ids before asking the database anything", async () => {
    setup();
    expect(await copyClassSubjects("sunrise", SESSION, CLASS_IV, ["nope"])).toEqual({
      ok: false,
      error: "This page is out of date. Reload it and try again.",
    });
    expect(await copyClassSubjects("sunrise", SESSION, "x", [CLASS_V])).toMatchObject({ ok: false });
    expect(mockGateAdmin).not.toHaveBeenCalled();
  });

  it("asks for a target, and will not copy a Class onto itself", async () => {
    setup({ "school_settings.select": { data: [{ key: "term_for_class", value: "Grade" }] } });
    expect(await copyClassSubjects("sunrise", SESSION, CLASS_IV, [])).toEqual({
      ok: false,
      error: "Choose at least one Grade to copy to.",
    });
    expect(await copyClassSubjects("sunrise", SESSION, CLASS_IV, [CLASS_V, CLASS_IV])).toEqual({
      ok: false,
      error: "A Grade cannot be copied onto itself.",
    });
  });

  it("gives each target exactly the source's subjects, keeping the rows both have", async () => {
    const supabase = setup(copyResponses());
    expect(await copyClassSubjects("sunrise", SESSION, CLASS_IV, [CLASS_V, CLASS_VI, CLASS_V])).toEqual({ ok: true });

    expect(callsOf(supabase, "class_subjects", "in").map((c) => c.args)).toContainEqual(["id", ["v-maths"]]);
    expect(callsOf(supabase, "class_subjects", "update").map((c) => c.args[0])).toEqual([
      { taught_to: "whole_section", choice_block: null },
    ]);
    expect(callsOf(supabase, "class_subjects", "eq").map((c) => c.args)).toContainEqual(["id", "v-hindi"]);
    const inserted = callsOf(supabase, "class_subjects", "insert")[0]!.args[0] as Record<string, unknown>[];
    expect(inserted.map((r) => [r.class_level_id, r.subject_id, r.taught_to, r.choice_block])).toEqual([
      [CLASS_V, ENGLISH, "whole_section", null],
      [CLASS_V, SANSKRIT, "by_choice", "Second language"],
      [CLASS_VI, HINDI, "whole_section", null],
      [CLASS_VI, ENGLISH, "whole_section", null],
      [CLASS_VI, SANSKRIT, "by_choice", "Second language"],
    ]);
    expect(inserted.every((r) => r.school_id === SCHOOL && r.session_id === SESSION)).toBe(true);

    // One ledger entry per target Class, naming the rows it changed.
    expect(mockRecordEvent).toHaveBeenCalledTimes(2);
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({
      entityType: "class_subject",
      action: "class_subject.copied",
      payload: {
        session_id: SESSION,
        from_class_level_id: CLASS_IV,
        to_class_level_id: CLASS_V,
        created: ["new-0", "new-1"],
        updated: ["v-hindi"],
        removed: ["v-maths"],
      },
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("says so when a row it meant to remove has gone since the page was drawn", async () => {
    // applyChanges counts what the delete actually removed: fewer rows means
    // someone else changed this Class meanwhile, and the admin is told rather
    // than shown a half-applied save.
    setup(copyResponses({ "class_subjects.delete": { data: [] } }));
    expect(await copyClassSubjects("sunrise", SESSION, CLASS_IV, [CLASS_V])).toEqual({
      ok: false,
      error: "These subjects were changed a moment ago. Reload the page and try again.",
    });
    expect(mockRecordEvent).not.toHaveBeenCalled();
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("refuses, and writes nothing, when the source teaches a subject the school no longer offers", async () => {
    // Without this the copy would remove the target's own subjects first and
    // then be refused by the database, leaving that Class with none.
    const archived = {
      "subjects.select": {
        data: [
          { id: HINDI, name: "Hindi", archived_at: null },
          { id: ENGLISH, name: "English", archived_at: null },
          { id: SANSKRIT, name: "Sanskrit", archived_at: "2026-05-01T00:00:00Z" },
          { id: MATHS, name: "Mathematics", archived_at: null },
        ],
      },
    };
    const supabase = setup(copyResponses(archived));
    expect(await copyClassSubjects("sunrise", SESSION, CLASS_IV, [CLASS_V])).toEqual({
      ok: false,
      error: "Sanskrit is no longer offered. Offer it again on the Subjects page first.",
    });
    for (const method of ["insert", "update", "delete"]) {
      expect(callsOf(supabase, "class_subjects", method)).toHaveLength(0);
    }
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  it("still copies when every target already has that subject set", async () => {
    const supabase = setup(
      copyResponses({
        "subjects.select": {
          data: [
            { id: HINDI, name: "Hindi", archived_at: null },
            { id: ENGLISH, name: "English", archived_at: null },
            { id: SANSKRIT, name: "Sanskrit", archived_at: "2026-05-01T00:00:00Z" },
            { id: MATHS, name: "Mathematics", archived_at: null },
          ],
        },
        "class_subjects.select": {
          data: [
            ...ROWS,
            {
              id: "v-sanskrit",
              class_level_id: CLASS_V,
              subject_id: SANSKRIT,
              taught_to: "whole_section",
              choice_block: null,
            },
          ],
        },
      }),
    );
    expect(await copyClassSubjects("sunrise", SESSION, CLASS_IV, [CLASS_V])).toEqual({ ok: true });
    expect(callsOf(supabase, "class_subjects", "update").length).toBeGreaterThan(0);
  });

  it("says the Class has gone when a target is not the school's", async () => {
    setup(copyResponses({ "class_levels.select": { data: [{ id: CLASS_IV }] } }));
    expect(await copyClassSubjects("sunrise", SESSION, CLASS_IV, [CLASS_V])).toEqual({
      ok: false,
      error: "That Class no longer exists.",
    });
  });

  it("writes nothing when the target already matches", async () => {
    const supabase = setup(
      copyResponses({
        "class_subjects.select": {
          data: [
            { id: "iv-hindi", class_level_id: CLASS_IV, subject_id: HINDI, taught_to: "whole_section", choice_block: null },
            { id: "v-hindi", class_level_id: CLASS_V, subject_id: HINDI, taught_to: "whole_section", choice_block: null },
          ],
        },
      }),
    );
    expect(await copyClassSubjects("sunrise", SESSION, CLASS_IV, [CLASS_V])).toEqual({ ok: true });
    for (const method of ["insert", "update", "delete"]) expect(callsOf(supabase, "class_subjects", method)).toHaveLength(0);
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });
});
