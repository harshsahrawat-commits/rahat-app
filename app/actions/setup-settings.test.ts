import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * The Settings actions with Supabase mocked. The admin gate is mocked too: its
 * own rules are tested in lib/school/admin-action.test.ts, and the database's
 * rules (only the admin writes; values outside the registry are refused) in
 * the RLS suite. Here: the checks that come first, what is written, the
 * renaming of Classes and how it is put back when a write fails, the events
 * ledger, and how each refusal is put into words.
 */

const { mockGateAdmin, mockRevalidatePath, mockRecordEvent } = vi.hoisted(() => ({
  mockGateAdmin: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockRecordEvent: vi.fn(),
}));
vi.mock("@/app/[school]/admin/action-gate", () => ({ gateAdmin: mockGateAdmin }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/events", () => ({ recordEvent: mockRecordEvent }));

import { removePassMark, saveClassWord, saveCoverRules, saveEarlyCollection, saveLateWorkStepDays, saveLongLeavePlanDays, saveNoticePeriod, saveParentsMayMessage, savePassMark, savePrivateVisitsFromAge, savePtmTimes, saveSchoolDetails, saveSectionWord, saveStandingAnswerHours } from "./setup-settings";

const SCHOOL = "school-1";
const STAFF = "staff-admin";
const NOT_ADMIN = "Only your school's admin can change this.";
const TRY_AGAIN = "Couldn't save. Try again in a moment.";

function setup(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "admin-user" }, responses });
  mockGateAdmin.mockResolvedValue({
    ok: true,
    actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: STAFF },
  });
  return supabase;
}

/** The chain's first call of `method`, such as the update's new values. */
function argsOf(chain: CallRecord[], method: string): unknown[] | undefined {
  return chain.find((c) => c.method === method)?.args;
}

/** Each class_levels update in the order made, as [new name, the name it required]. */
function renamesMade(supabase: ReturnType<typeof setup>): [string, string][] {
  const out: [string, string][] = [];
  let current: [string, string] | null = null;
  for (const c of supabase.callsFor("class_levels")) {
    if (c.method === "update") {
      current = [(c.args[0] as { name: string }).name, ""];
      out.push(current);
    } else if (current && c.method === "eq" && c.args[0] === "name") {
      current[1] = c.args[1] as string;
    }
  }
  return out;
}

const USUAL = [
  { id: "n", name: "Nursery" },
  { id: "c1", name: "Class I" },
  { id: "c2", name: "Class II" },
  { id: "c3", name: "Class III" },
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("saveClassWord", () => {
  it("checks the word before asking the database anything", async () => {
    setup();
    expect(await saveClassWord("sunrise", "Year", { renameClasses: false })).toEqual({
      ok: false,
      error: "Choose one of the words offered.",
      field: "value",
    });
    expect(await saveClassWord("sunrise", "grade", { renameClasses: false })).toMatchObject({ ok: false });
    expect(mockGateAdmin).not.toHaveBeenCalled();
  });

  it("passes on the gate's refusal and writes nothing", async () => {
    const supabase = setup();
    mockGateAdmin.mockResolvedValue({ ok: false, error: NOT_ADMIN });
    expect(await saveClassWord("sunrise", "Grade", { renameClasses: true })).toEqual({ ok: false, error: NOT_ADMIN });
    expect(supabase.calls).toHaveLength(0);
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("saves the word for the admin's school, records it and redraws the school's pages", async () => {
    const supabase = setup({ "school_settings.upsert": { data: [{ id: "set-1" }] } });
    expect(await saveClassWord("sunrise", " Grade ", { renameClasses: false })).toEqual({
      ok: true,
      id: "set-1",
      renamed: 0,
    });
    const upsert = supabase.callsFor("school_settings").find((c) => c.method === "upsert");
    expect(upsert?.args).toEqual([
      { school_id: SCHOOL, key: "term_for_class", value: "Grade" },
      { onConflict: "school_id,key" },
    ]);
    expect(supabase.callsFor("class_levels")).toHaveLength(0);
    expect(mockRecordEvent).toHaveBeenCalledTimes(1);
    expect(mockRecordEvent.mock.calls[0]![1]).toEqual({
      schoolId: SCHOOL,
      actorId: STAFF,
      entityType: "school_setting",
      entityId: "set-1",
      action: "school_setting.updated",
      payload: { key: "term_for_class", value: "Grade" },
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("renames only the Classes named with the old word, before saving the word", async () => {
    const supabase = setup({
      "class_levels.select": { data: [...USUAL, { id: "x", name: "Classic Montessori" }] },
      "class_levels.update": { data: [{ id: "any" }] },
      "school_settings.upsert": { data: [{ id: "set-1" }] },
    });
    expect(await saveClassWord("sunrise", "Grade", { renameClasses: true })).toEqual({
      ok: true,
      id: "set-1",
      renamed: 3,
    });
    // Each rename requires the Class to still have its old name.
    expect(renamesMade(supabase)).toEqual([
      ["Grade I", "Class I"],
      ["Grade II", "Class II"],
      ["Grade III", "Class III"],
    ]);
    const scoped = supabase.callsFor("class_levels").filter((c) => c.method === "eq").map((c) => c.args);
    expect(scoped).toContainEqual(["school_id", SCHOOL]);
    const firstRename = supabase.calls.findIndex((c) => c.table === "class_levels" && c.method === "update");
    const upsert = supabase.calls.findIndex((c) => c.method === "upsert");
    expect(firstRename).toBeLessThan(upsert);

    const actions = mockRecordEvent.mock.calls.map((c) => c[1].action);
    expect(actions).toEqual([
      "class_level.updated",
      "class_level.updated",
      "class_level.updated",
      "school_setting.updated",
    ]);
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({
      entityType: "class_level",
      entityId: "c1",
      payload: { name: "Grade I", previous_name: "Class I" },
    });
  });

  it("renames from the school's saved word, not from Class", async () => {
    const supabase = setup({
      "school_settings.select": { data: [{ key: "term_for_class", value: "Grade" }] },
      "class_levels.select": { data: [{ id: "g1", name: "Grade 1" }, { id: "c1", name: "Class I" }] },
      "class_levels.update": { data: [{ id: "g1" }] },
      "school_settings.upsert": { data: [{ id: "set-1" }] },
    });
    expect(await saveClassWord("sunrise", "Standard", { renameClasses: true })).toMatchObject({ renamed: 1 });
    expect(renamesMade(supabase)).toEqual([["Standard 1", "Grade 1"]]);
  });

  it("does not read or rename Classes when the word is unchanged", async () => {
    const supabase = setup({ "school_settings.upsert": { data: [{ id: "set-1" }] } });
    expect(await saveClassWord("sunrise", "Class", { renameClasses: true })).toEqual({
      ok: true,
      id: "set-1",
      renamed: 0,
    });
    expect(supabase.callsFor("class_levels")).toHaveLength(0);
  });

  it("refuses a rename onto a name another Class has, in the school's words, before writing anything", async () => {
    const supabase = setup({
      "school_settings.select": { data: [{ key: "term_for_section", value: "Division" }] },
      "class_levels.select": { data: [...USUAL, { id: "g2", name: "Grade II" }] },
    });
    expect(await saveClassWord("sunrise", "Grade", { renameClasses: true })).toEqual({
      ok: false,
      error:
        "There is already a Class called Grade II, so Class II cannot become Grade II. Rename one of them in Classes and Divisions first, or save without renaming.",
    });
    expect(supabase.callsFor("class_levels").some((c) => c.method === "update")).toBe(false);
    expect(supabase.callsFor("school_settings").some((c) => c.method === "upsert")).toBe(false);
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  it("refuses a rename that would make a name too long, before writing anything", async () => {
    const supabase = setup({
      "class_levels.select": { data: [{ id: "c", name: `Class ${"A".repeat(34)}` }] },
    });
    expect(await saveClassWord("sunrise", "Standard", { renameClasses: true })).toEqual({
      ok: false,
      error: `Standard ${"A".repeat(34)} would be too long for a Class's name. Shorten Class ${"A".repeat(34)} in Classes and Sections first, or save without renaming.`,
    });
    expect(supabase.callsFor("class_levels").some((c) => c.method === "update")).toBe(false);
  });

  it("can save the word and keep every Class's name", async () => {
    const supabase = setup({
      "class_levels.select": { data: USUAL },
      "school_settings.upsert": { data: [{ id: "set-1" }] },
    });
    expect(await saveClassWord("sunrise", "Grade", { renameClasses: false })).toMatchObject({ ok: true, renamed: 0 });
    expect(supabase.callsFor("class_levels")).toHaveLength(0);
  });

  it("skips, and does not count, a Class renamed or removed a moment ago", async () => {
    setup({
      "class_levels.select": { data: USUAL },
      "class_levels.update": (chain) =>
        (argsOf(chain, "update")?.[0] as { name: string }).name === "Grade II" ? { data: [] } : { data: [{ id: "x" }] },
      "school_settings.upsert": { data: [{ id: "set-1" }] },
    });
    expect(await saveClassWord("sunrise", "Grade", { renameClasses: true })).toMatchObject({ ok: true, renamed: 2 });
    const renamed = mockRecordEvent.mock.calls.filter((c) => c[1].action === "class_level.updated");
    expect(renamed.map((c) => c[1].entityId)).toEqual(["c1", "c3"]);
  });

  it("puts back the renames already made when another Class takes a new name first", async () => {
    const supabase = setup({
      "class_levels.select": { data: USUAL },
      "class_levels.update": (chain) =>
        (argsOf(chain, "update")?.[0] as { name: string }).name === "Grade II"
          ? { error: { code: "23505", message: 'duplicate key value violates unique constraint "class_levels_name_uq"' } }
          : { data: [{ id: "x" }] },
    });
    expect(await saveClassWord("sunrise", "Grade", { renameClasses: true })).toEqual({
      ok: false,
      error:
        "There is already a Class called Grade II, so Class II cannot become Grade II. Rename one of them in Classes and Sections first, or save without renaming.",
    });
    expect(renamesMade(supabase)).toEqual([
      ["Grade I", "Class I"],
      ["Grade II", "Class II"],
      // Put back, and only if it still has the name it was given.
      ["Class I", "Grade I"],
    ]);
    expect(supabase.callsFor("school_settings").some((c) => c.method === "upsert")).toBe(false);
    expect(mockRecordEvent).not.toHaveBeenCalled();
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("puts back every rename when the word itself cannot be saved", async () => {
    const supabase = setup({
      "class_levels.select": { data: USUAL },
      "class_levels.update": { data: [{ id: "x" }] },
      "school_settings.upsert": { error: { code: "08006", message: "connection failure" } },
    });
    expect(await saveClassWord("sunrise", "Grade", { renameClasses: true })).toEqual({ ok: false, error: TRY_AGAIN });
    expect(renamesMade(supabase).slice(3)).toEqual([
      ["Class III", "Grade III"],
      ["Class II", "Grade II"],
      ["Class I", "Grade I"],
    ]);
    expect(mockRecordEvent).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalled();
  });

  it("says try again when the school's settings cannot be read", async () => {
    const supabase = setup({ "school_settings.select": { error: { message: "timeout" } } });
    expect(await saveClassWord("sunrise", "Grade", { renameClasses: true })).toEqual({ ok: false, error: TRY_AGAIN });
    expect(supabase.callsFor("class_levels")).toHaveLength(0);
  });

  it("says try again when the Classes cannot be read, and writes nothing", async () => {
    const supabase = setup({ "class_levels.select": { error: { message: "timeout" } } });
    expect(await saveClassWord("sunrise", "Grade", { renameClasses: true })).toEqual({ ok: false, error: TRY_AGAIN });
    expect(supabase.callsFor("school_settings").some((c) => c.method === "upsert")).toBe(false);
  });

  it("puts the database's refusal of the word into words", async () => {
    setup({ "school_settings.upsert": { error: { code: "23514", message: "violates check constraint" } } });
    expect(await saveClassWord("sunrise", "Grade", { renameClasses: false })).toEqual({
      ok: false,
      error: "Choose one of the words offered.",
      field: "value",
    });
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });
});

describe("saveSectionWord", () => {
  it("checks the word before asking the database anything", async () => {
    setup();
    expect(await saveSectionWord("sunrise", "Group")).toEqual({
      ok: false,
      error: "Choose one of the words offered.",
      field: "value",
    });
    expect(await saveSectionWord("sunrise", "Grade")).toMatchObject({ ok: false, field: "value" });
    expect(mockGateAdmin).not.toHaveBeenCalled();
  });

  it("passes on the gate's refusal and writes nothing", async () => {
    const supabase = setup();
    mockGateAdmin.mockResolvedValue({ ok: false, error: NOT_ADMIN });
    expect(await saveSectionWord("sunrise", "Division")).toEqual({ ok: false, error: NOT_ADMIN });
    expect(supabase.calls).toHaveLength(0);
  });

  it("saves the word, records it and redraws the school's pages", async () => {
    const supabase = setup({ "school_settings.upsert": { data: [{ id: "set-2" }] } });
    expect(await saveSectionWord("sunrise", "Division")).toEqual({ ok: true, id: "set-2" });
    expect(supabase.callsFor("school_settings").find((c) => c.method === "upsert")?.args).toEqual([
      { school_id: SCHOOL, key: "term_for_section", value: "Division" },
      { onConflict: "school_id,key" },
    ]);
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({
      entityType: "school_setting",
      entityId: "set-2",
      action: "school_setting.updated",
      payload: { key: "term_for_section", value: "Division" },
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("says only the admin can change it when the policy refuses", async () => {
    setup({ "school_settings.upsert": { error: { code: "42501", message: "new row violates row-level security policy" } } });
    expect(await saveSectionWord("sunrise", "Division")).toEqual({ ok: false, error: NOT_ADMIN });
  });

  it("says try again, and logs, when the database fails for another reason", async () => {
    setup({ "school_settings.upsert": { error: { code: "08006", message: "connection failure" } } });
    expect(await saveSectionWord("sunrise", "Division")).toEqual({ ok: false, error: TRY_AGAIN });
    expect(console.error).toHaveBeenCalled();
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("treats a save that returns no row as a failure, not a success", async () => {
    setup({ "school_settings.upsert": { data: [] } });
    expect(await saveSectionWord("sunrise", "Division")).toEqual({ ok: false, error: TRY_AGAIN });
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });
});

describe("savePassMark", () => {
  it("checks the number before asking the database anything", async () => {
    setup();
    const notWhole = { ok: false, error: "Write the pass mark as a whole number, such as 33.", field: "value" };
    const outOfRange = { ok: false, error: "The pass mark must be from 1 to 100.", field: "value" };
    expect(await savePassMark("sunrise", "33.5")).toEqual(notWhole);
    expect(await savePassMark("sunrise", "thirty")).toEqual(notWhole);
    expect(await savePassMark("sunrise", "-5")).toEqual(notWhole);
    expect(await savePassMark("sunrise", "0")).toEqual(outOfRange);
    expect(await savePassMark("sunrise", "101")).toEqual(outOfRange);
    expect(mockGateAdmin).not.toHaveBeenCalled();
  });

  it("saves a whole percentage as a number, with or without the % sign", async () => {
    const supabase = setup({ "school_settings.upsert": { data: [{ id: "set-3" }] } });
    expect(await savePassMark("sunrise", " 33% ")).toEqual({ ok: true, id: "set-3" });
    expect(supabase.callsFor("school_settings").find((c) => c.method === "upsert")?.args[0]).toEqual({
      school_id: SCHOOL,
      key: "pass_mark_percent",
      value: 33,
    });
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({
      action: "school_setting.updated",
      payload: { key: "pass_mark_percent", value: 33 },
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("removes the pass mark when the box is left empty", async () => {
    const supabase = setup({ "school_settings.delete": { data: [{ id: "set-3" }] } });
    expect(await savePassMark("sunrise", "  ")).toEqual({ ok: true });
    const scoped = supabase.callsFor("school_settings").filter((c) => c.method === "eq").map((c) => c.args);
    expect(scoped).toEqual([
      ["school_id", SCHOOL],
      ["key", "pass_mark_percent"],
    ]);
    expect(supabase.callsFor("school_settings").some((c) => c.method === "upsert")).toBe(false);
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({
      entityId: "set-3",
      action: "school_setting.removed",
      payload: { key: "pass_mark_percent", value: null },
    });
  });

  it("puts the database's refusal of the value into words", async () => {
    setup({ "school_settings.upsert": { error: { code: "23514", message: "violates check constraint" } } });
    expect(await savePassMark("sunrise", "33")).toEqual({
      ok: false,
      error: "The pass mark must be from 1 to 100.",
      field: "value",
    });
  });
});

describe("removePassMark", () => {
  it("passes on the gate's refusal and writes nothing", async () => {
    const supabase = setup();
    mockGateAdmin.mockResolvedValue({ ok: false, error: NOT_ADMIN });
    expect(await removePassMark("sunrise")).toEqual({ ok: false, error: NOT_ADMIN });
    expect(supabase.calls).toHaveLength(0);
  });

  it("removes the admin's school's pass mark and records it", async () => {
    const supabase = setup({ "school_settings.delete": { data: [{ id: "set-3" }] } });
    expect(await removePassMark("sunrise")).toEqual({ ok: true });
    expect(supabase.callsFor("school_settings").map((c) => c.method)).toEqual(["delete", "eq", "eq", "select"]);
    expect(mockRecordEvent.mock.calls[0]![1]).toEqual({
      schoolId: SCHOOL,
      actorId: STAFF,
      entityType: "school_setting",
      entityId: "set-3",
      action: "school_setting.removed",
      payload: { key: "pass_mark_percent", value: null },
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("is done already when there is no pass mark, and records nothing", async () => {
    setup({ "school_settings.delete": { data: [] } });
    expect(await removePassMark("sunrise")).toEqual({ ok: true });
    expect(mockRecordEvent).not.toHaveBeenCalled();
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("says only the admin can change it when the policy refuses", async () => {
    setup({ "school_settings.delete": { error: { code: "42501", message: "permission denied" } } });
    expect(await removePassMark("sunrise")).toEqual({ ok: false, error: NOT_ADMIN });
  });

  it("says try again, and logs, when the database fails", async () => {
    setup({ "school_settings.delete": { error: { code: "08006", message: "connection failure" } } });
    expect(await removePassMark("sunrise")).toEqual({ ok: false, error: TRY_AGAIN });
    expect(console.error).toHaveBeenCalled();
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });
});

describe("saveSchoolDetails", () => {
  const SAVED = { name: "My school", board: null, udise_code: null };
  const INPUT = { name: " NextGen  School ", board: "CBSE", udise: "1234 5678 901" };

  it("checks the details before asking the database anything", async () => {
    setup();
    expect(await saveSchoolDetails("sunrise", { ...INPUT, name: " " })).toEqual({
      ok: false,
      error: "Write your school's name.",
      field: "name",
    });
    expect(await saveSchoolDetails("sunrise", { ...INPUT, board: "b".repeat(61) })).toMatchObject({ ok: false, field: "board" });
    expect(await saveSchoolDetails("sunrise", { ...INPUT, udise: "12345" })).toEqual({
      ok: false,
      error: "A UDISE code is 11 digits. Check it, or leave it empty.",
      field: "udise",
    });
    expect(mockGateAdmin).not.toHaveBeenCalled();
  });

  it("writes the school's own row, and records only what changed, with what it was", async () => {
    const supabase = setup({
      "schools.select": { data: SAVED },
      "schools.update": { data: [{ id: SCHOOL }] },
    });
    expect(await saveSchoolDetails("sunrise", INPUT)).toEqual({ ok: true, id: SCHOOL });
    const chain = supabase.callsFor("schools");
    expect(argsOf(chain.slice(chain.findIndex((c) => c.method === "update")), "update")).toEqual([
      { name: "NextGen School", board: "CBSE", udise_code: "12345678901" },
    ]);
    expect(chain.filter((c) => c.method === "eq").map((c) => c.args)).toEqual([
      ["id", SCHOOL],
      ["id", SCHOOL],
    ]);
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({
      schoolId: SCHOOL,
      actorId: STAFF,
      entityType: "school",
      entityId: SCHOOL,
      action: "school.details_updated",
      payload: {
        name: { from: "My school", to: "NextGen School" },
        board: { from: null, to: "CBSE" },
        udise_code: { from: null, to: "12345678901" },
      },
    });
    expect(mockRevalidatePath).toHaveBeenCalled();
  });

  it("writes nothing when nothing changed", async () => {
    const supabase = setup({ "schools.select": { data: { name: "NextGen School", board: "CBSE", udise_code: null } } });
    expect(await saveSchoolDetails("sunrise", { name: "NextGen School", board: "CBSE", udise: "" })).toEqual({
      ok: true,
      id: SCHOOL,
    });
    expect(supabase.callsFor("schools").some((c) => c.method === "update")).toBe(false);
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  it("passes on the gate's refusal and writes nothing", async () => {
    const supabase = setup();
    mockGateAdmin.mockResolvedValue({ ok: false, error: NOT_ADMIN });
    expect(await saveSchoolDetails("sunrise", INPUT)).toEqual({ ok: false, error: NOT_ADMIN });
    expect(supabase.calls).toHaveLength(0);
  });

  it("says not admin when the row's policy refuses, and try again when the database fails", async () => {
    setup({ "schools.select": { data: SAVED }, "schools.update": { data: [] } });
    expect(await saveSchoolDetails("sunrise", INPUT)).toEqual({ ok: false, error: NOT_ADMIN });
    setup({ "schools.select": { data: SAVED }, "schools.update": { error: { code: "42501", message: "denied" } } });
    expect(await saveSchoolDetails("sunrise", INPUT)).toEqual({ ok: false, error: NOT_ADMIN });
    setup({ "schools.select": { data: SAVED }, "schools.update": { error: { code: "08006", message: "connection failure" } } });
    expect(await saveSchoolDetails("sunrise", INPUT)).toEqual({ ok: false, error: TRY_AGAIN });
    setup({ "schools.select": { error: { code: "08006", message: "connection failure" } } });
    expect(await saveSchoolDetails("sunrise", INPUT)).toEqual({ ok: false, error: TRY_AGAIN });
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });
});

describe("saveSchoolDetails and the affiliation number", () => {
  const SAVED = { name: "NextGen School", board: "CBSE", udise_code: null, affiliation_no: null };

  it("saves NextGen's affiliation number 2130456 and records it with what it was", async () => {
    const supabase = setup({ "schools.select": { data: SAVED }, "schools.update": { data: [{ id: SCHOOL }] } });
    expect(await saveSchoolDetails("sunrise", { name: "NextGen School", board: "CBSE", udise: "", affiliation: " 2130456 " })).toEqual({ ok: true, id: SCHOOL });
    const chain = supabase.callsFor("schools");
    expect(argsOf(chain.slice(chain.findIndex((c) => c.method === "update")), "update")).toEqual([
      { name: "NextGen School", board: "CBSE", udise_code: null, affiliation_no: "2130456" },
    ]);
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ payload: { affiliation_no: { from: null, to: "2130456" } } });
  });

  it("a change that sends no affiliation number, such as Rahat changing the board, leaves it as it is", async () => {
    const supabase = setup({ "schools.select": { data: { ...SAVED, affiliation_no: "2130456" } }, "schools.update": { data: [{ id: SCHOOL }] } });
    expect(await saveSchoolDetails("sunrise", { name: "NextGen School", board: "ICSE", udise: "" })).toEqual({ ok: true, id: SCHOOL });
    const chain = supabase.callsFor("schools");
    expect(argsOf(chain.slice(chain.findIndex((c) => c.method === "update")), "update")).toEqual([{ name: "NextGen School", board: "ICSE", udise_code: null }]);
  });

  it("refuses one longer than 40 letters before asking the database anything", async () => {
    setup();
    expect(await saveSchoolDetails("sunrise", { name: "NextGen School", board: "", udise: "", affiliation: "1".repeat(41) })).toMatchObject({ ok: false, field: "affiliation" });
    expect(mockGateAdmin).not.toHaveBeenCalled();
  });
});

describe("saveParentsMayMessage", () => {
  it("checks the choice before asking the database anything", async () => {
    setup();
    expect(await saveParentsMayMessage("sunrise", "everyone")).toEqual({ ok: false, error: "Choose one of the words offered.", field: "value" });
    expect(mockGateAdmin).not.toHaveBeenCalled();
  });

  it("saves whom parents may write to for the admin's school, records it and redraws the school's pages", async () => {
    const supabase = setup({ "school_settings.upsert": { data: [{ id: "set-5" }] } });
    expect(await saveParentsMayMessage("sunrise", "child_staff")).toEqual({ ok: true, id: "set-5" });
    expect(supabase.callsFor("school_settings").find((c) => c.method === "upsert")?.args[0]).toEqual({
      school_id: SCHOOL,
      key: "parents_may_message",
      value: "child_staff",
    });
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "school_setting.updated", payload: { key: "parents_may_message", value: "child_staff" } });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("passes on the gate's refusal and writes nothing", async () => {
    const supabase = setup();
    mockGateAdmin.mockResolvedValue({ ok: false, error: NOT_ADMIN });
    expect(await saveParentsMayMessage("sunrise", "all_staff")).toEqual({ ok: false, error: NOT_ADMIN });
    expect(supabase.calls).toHaveLength(0);
  });
});

describe("saveEarlyCollection: the admin names who may collect a child early (audit F-012 c, F-100 c)", () => {
  it("refuses a choice that is not one of the three before asking the database anything", async () => {
    setup();
    expect(await saveEarlyCollection("sunrise", "anyone", "")).toEqual({ ok: false, error: "Choose one of the words offered.", field: "value" });
    expect(await saveEarlyCollection("sunrise", "office_list", "anyone")).toEqual({ ok: false, error: "Choose one of the words offered.", field: "value" });
    expect(mockGateAdmin).not.toHaveBeenCalled();
  });

  it("saves the office's list as the school's rule, records it and redraws the school's pages", async () => {
    const supabase = setup({ "school_settings.upsert": { data: [{ id: "set-9" }] } });
    expect(await saveEarlyCollection("sunrise", "office_list", "")).toEqual({ ok: true, id: "set-9" });
    expect(supabase.callsFor("school_settings").find((c) => c.method === "upsert")?.args[0]).toEqual({
      school_id: SCHOOL,
      key: "early_collection",
      value: "office_list",
    });
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "school_setting.updated", payload: { key: "early_collection", value: "office_list" } });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("turns early collection off again when Off is chosen, by removing the school's row", async () => {
    const supabase = setup({
      "school_settings.select": { data: { value: "parents_only" }, error: null },
      "school_settings.delete": { data: [{ id: "set-9" }] },
    });
    expect(await saveEarlyCollection("sunrise", "", "parents_only")).toEqual({ ok: true });
    // The present choice is read first, then the row removed: both this school's early collection row alone.
    expect(supabase.callsFor("school_settings").filter((c) => c.method === "eq").map((c) => c.args)).toEqual([
      ["school_id", SCHOOL],
      ["key", "early_collection"],
      ["school_id", SCHOOL],
      ["key", "early_collection"],
    ]);
    expect(supabase.callsFor("school_settings").some((c) => c.method === "upsert")).toBe(false);
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "school_setting.removed", payload: { key: "early_collection", value: null } });
  });

  it("passes on the gate's refusal and writes nothing for anyone but the admin", async () => {
    const supabase = setup();
    mockGateAdmin.mockResolvedValue({ ok: false, error: NOT_ADMIN });
    expect(await saveEarlyCollection("sunrise", "parents_only", "")).toEqual({ ok: false, error: NOT_ADMIN });
    expect(supabase.calls).toHaveLength(0);
  });

  it("saves nothing when another admin chose Family list since Anita's page opened on Parents only, and tells her page Family list, so her Save to Office list asks first", async () => {
    const supabase = setup({ "school_settings.select": { data: { value: "family_list" }, error: null } });
    expect(await saveEarlyCollection("sunrise", "office_list", "parents_only")).toEqual({
      ok: false,
      error: "Nothing was saved: this changed since the page opened, and it is now Family list. Save again if you still want your choice.",
      present: "family_list",
    });
    expect(supabase.callsFor("school_settings").some((c) => c.method === "upsert" || c.method === "delete")).toBe(false);
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  it("saves nothing when early collection was turned off since Anita's page opened on Office list, and tells her page Off", async () => {
    setup({ "school_settings.select": { data: null, error: null } });
    expect(await saveEarlyCollection("sunrise", "family_list", "office_list")).toMatchObject({ ok: false, present: null });
  });

  it("says try again and saves nothing when the present choice cannot be read", async () => {
    const supabase = setup({ "school_settings.select": { data: null, error: { message: "timeout" } } });
    expect(await saveEarlyCollection("sunrise", "office_list", "")).toEqual({ ok: false, error: "Couldn't save. Try again in a moment." });
    expect(supabase.callsFor("school_settings").some((c) => c.method === "upsert")).toBe(false);
  });
});

describe("saveStandingAnswerHours", () => {
  it("checks the hours before asking the database anything, in the hours' own words", async () => {
    setup();
    const notWhole = { ok: false, error: "Write the hours as a whole number, such as 36.", field: "value" };
    const outOfRange = { ok: false, error: "The hours must be from 0 to 168.", field: "value" };
    expect(await saveStandingAnswerHours("sunrise", "1.5")).toEqual(notWhole);
    expect(await saveStandingAnswerHours("sunrise", "a day")).toEqual(notWhole);
    expect(await saveStandingAnswerHours("sunrise", "169")).toEqual(outOfRange);
    expect(mockGateAdmin).not.toHaveBeenCalled();
  });

  it("saves a whole number of hours, 0 meaning never", async () => {
    const supabase = setup({ "school_settings.upsert": { data: [{ id: "set-6" }] } });
    expect(await saveStandingAnswerHours("sunrise", " 0 ")).toEqual({ ok: true, id: "set-6" });
    expect(supabase.callsFor("school_settings").find((c) => c.method === "upsert")?.args[0]).toEqual({
      school_id: SCHOOL,
      key: "standing_answer_hours",
      value: 0,
    });
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "school_setting.updated", payload: { key: "standing_answer_hours", value: 0 } });
  });

  it("goes back to Rahat's 36 when the box is left empty, by removing the school's row", async () => {
    const supabase = setup({ "school_settings.delete": { data: [{ id: "set-6" }] } });
    expect(await saveStandingAnswerHours("sunrise", "")).toEqual({ ok: true });
    expect(supabase.callsFor("school_settings").filter((c) => c.method === "eq").map((c) => c.args)).toEqual([
      ["school_id", SCHOOL],
      ["key", "standing_answer_hours"],
    ]);
    expect(supabase.callsFor("school_settings").some((c) => c.method === "upsert")).toBe(false);
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "school_setting.removed", payload: { key: "standing_answer_hours", value: null } });
  });

  it("puts the database's refusal of the value into the hours' words", async () => {
    setup({ "school_settings.upsert": { error: { code: "23514", message: "violates check constraint" } } });
    expect(await saveStandingAnswerHours("sunrise", "36")).toEqual({ ok: false, error: "The hours must be from 0 to 168.", field: "value" });
  });
});

describe("saveCoverRules", () => {
  const MAX_WRONG = { ok: false, error: "Write a whole number from 1 to 8, or leave it empty for 2.", field: "value" };

  it("checks every value before asking the database anything", async () => {
    setup();
    expect(await saveCoverRules("sunrise", { maxADay: "9", principal: "never", order: "knows_the_class" })).toEqual(MAX_WRONG);
    expect(await saveCoverRules("sunrise", { maxADay: "two", principal: "never", order: "knows_the_class" })).toEqual(MAX_WRONG);
    expect(await saveCoverRules("sunrise", { maxADay: "2", principal: "always", order: "knows_the_class" })).toMatchObject({ ok: false });
    expect(await saveCoverRules("sunrise", { maxADay: "2", principal: "never", order: "random" })).toMatchObject({ ok: false });
    expect(mockGateAdmin).not.toHaveBeenCalled();
  });

  it("saves the three settings, records each and redraws the school's pages", async () => {
    const supabase = setup({ "school_settings.upsert": { data: [{ id: "set-9" }] } });
    expect(await saveCoverRules("sunrise", { maxADay: " 3 ", principal: "last", order: "fewest_covers" })).toEqual({ ok: true });
    const written = supabase.callsFor("school_settings").filter((c) => c.method === "upsert").map((c) => c.args[0]);
    expect(written).toEqual([
      { school_id: SCHOOL, key: "cover_max_a_day", value: 3 },
      { school_id: SCHOOL, key: "cover_principal", value: "last" },
      { school_id: SCHOOL, key: "cover_order", value: "fewest_covers" },
    ]);
    expect(mockRecordEvent).toHaveBeenCalledTimes(3);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("puts the most a day back to Rahat's 2 when the box is left empty", async () => {
    const supabase = setup({ "school_settings.delete": { data: [{ id: "set-9" }] }, "school_settings.upsert": { data: [{ id: "set-10" }] } });
    expect(await saveCoverRules("sunrise", { maxADay: "", principal: "never", order: "knows_the_class" })).toEqual({ ok: true });
    expect(supabase.callsFor("school_settings").some((c) => c.method === "delete")).toBe(true);
    const keys = supabase.callsFor("school_settings").filter((c) => c.method === "upsert").map((c) => (c.args[0] as { key: string }).key);
    expect(keys).toEqual(["cover_principal", "cover_order"]);
  });

  it("passes on the gate's refusal and writes nothing", async () => {
    const supabase = setup();
    mockGateAdmin.mockResolvedValue({ ok: false, error: NOT_ADMIN });
    expect(await saveCoverRules("sunrise", { maxADay: "2", principal: "never", order: "knows_the_class" })).toEqual({ ok: false, error: NOT_ADMIN });
    expect(supabase.calls).toHaveLength(0);
  });

  it("puts the database's refusal of the most a day into the box's own words", async () => {
    setup({ "school_settings.upsert": { error: { code: "23514", message: "violates check constraint" } } });
    expect(await saveCoverRules("sunrise", { maxADay: "4", principal: "never", order: "knows_the_class" })).toEqual(MAX_WRONG);
  });
});

describe("saveLateWorkStepDays", () => {
  it("checks the school days before asking the database anything, in their own words", async () => {
    setup();
    const notWhole = { ok: false, error: "Write the school days as a whole number, such as 2.", field: "value" };
    const outOfRange = { ok: false, error: "The school days must be from 1 to 5.", field: "value" };
    expect(await saveLateWorkStepDays("sunrise", "1.5")).toEqual(notWhole);
    expect(await saveLateWorkStepDays("sunrise", "two")).toEqual(notWhole);
    expect(await saveLateWorkStepDays("sunrise", "0")).toEqual(outOfRange);
    expect(await saveLateWorkStepDays("sunrise", "6")).toEqual(outOfRange);
    expect(mockGateAdmin).not.toHaveBeenCalled();
  });

  it("saves a whole number of school days and records it", async () => {
    const supabase = setup({ "school_settings.upsert": { data: [{ id: "set-9" }] } });
    expect(await saveLateWorkStepDays("sunrise", " 2 ")).toEqual({ ok: true, id: "set-9" });
    expect(supabase.callsFor("school_settings").find((c) => c.method === "upsert")?.args[0]).toEqual({
      school_id: SCHOOL,
      key: "late_work_step_days",
      value: 2,
    });
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "school_setting.updated", payload: { key: "late_work_step_days", value: 2 } });
  });

  it("goes back to Rahat's 1 when the box is left empty, by removing the school's row", async () => {
    const supabase = setup({ "school_settings.delete": { data: [{ id: "set-9" }] } });
    expect(await saveLateWorkStepDays("sunrise", "")).toEqual({ ok: true });
    expect(supabase.callsFor("school_settings").filter((c) => c.method === "eq").map((c) => c.args)).toEqual([
      ["school_id", SCHOOL],
      ["key", "late_work_step_days"],
    ]);
  });
});

describe("private visits to the medical room: the school chooses the age (Harsh, 22 December 2026)", () => {
  it("takes a whole age from 10 to 18 only, in its own words, before asking the database anything", async () => {
    setup();
    const notWhole = { ok: false, error: "Write the age as a whole number, such as 13.", field: "value" };
    const outOfRange = { ok: false, error: "The age must be from 10 to 18.", field: "value" };
    expect(await savePrivateVisitsFromAge("sunrise", "Class 8")).toEqual(notWhole);
    expect(await savePrivateVisitsFromAge("sunrise", "12.5")).toEqual(notWhole);
    expect(await savePrivateVisitsFromAge("sunrise", "9")).toEqual(outOfRange);
    expect(await savePrivateVisitsFromAge("sunrise", "19")).toEqual(outOfRange);
    expect(mockGateAdmin).not.toHaveBeenCalled();
  });

  it("Anita (admin) allows private visits from 13, and it is recorded", async () => {
    const supabase = setup({ "school_settings.upsert": { data: [{ id: "set-13" }] } });
    expect(await savePrivateVisitsFromAge("sunrise", " 13 ")).toEqual({ ok: true, id: "set-13" });
    expect(supabase.callsFor("school_settings").find((c) => c.method === "upsert")?.args[0]).toEqual({ school_id: SCHOOL, key: "private_visits_from_age", value: 13 });
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "school_setting.updated", payload: { key: "private_visits_from_age", value: 13 } });
  });

  it("Priya (principal) can't choose the age or stop private visits: only the admin can, and nothing is written", async () => {
    const supabase = setup();
    mockGateAdmin.mockResolvedValue({ ok: false, error: NOT_ADMIN });
    expect(await savePrivateVisitsFromAge("sunrise", "13")).toEqual({ ok: false, error: NOT_ADMIN });
    expect(await savePrivateVisitsFromAge("sunrise", "")).toEqual({ ok: false, error: NOT_ADMIN });
    expect(supabase.callsFor("school_settings")).toEqual([]);
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  it("an empty box stops private visits, by removing the school's row, so every family is told of every visit again", async () => {
    const supabase = setup({ "school_settings.delete": { data: [{ id: "set-13" }] } });
    expect(await savePrivateVisitsFromAge("sunrise", "")).toEqual({ ok: true });
    expect(supabase.callsFor("school_settings").filter((c) => c.method === "eq").map((c) => c.args)).toEqual([
      ["school_id", SCHOOL],
      ["key", "private_visits_from_age"],
    ]);
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "school_setting.removed", payload: { key: "private_visits_from_age", value: null } });
  });
});

describe("the notice period: Greenfield School asks for 30 days' notice (the leaving plan, Part 1)", () => {
  it("checks both boxes before asking the database anything, in their own words", async () => {
    setup();
    expect(await saveNoticePeriod("sunrise", { staff: "thirty", family: "", leaver: "" })).toEqual({
      ok: false,
      error: "Write the days as a whole number, such as 30.",
      field: "staff",
    });
    expect(await saveNoticePeriod("sunrise", { staff: "181", family: "", leaver: "" })).toEqual({
      ok: false,
      error: "A member of staff's notice must be from 0 to 180 days.",
      field: "staff",
    });
    expect(await saveNoticePeriod("sunrise", { staff: "", family: "61", leaver: "" })).toEqual({
      ok: false,
      error: "A family's notice must be from 0 to 60 days: the office records a leaving at most 60 days ahead.",
      field: "family",
    });
    expect(mockGateAdmin).not.toHaveBeenCalled();
  });

  it("saves 45 days for staff and records it, and an empty family box goes back to Rahat's 30 by removing the row", async () => {
    const supabase = setup({ "school_settings.upsert": { data: [{ id: "set-3" }] }, "school_settings.delete": { data: [] } });
    expect(await saveNoticePeriod("sunrise", { staff: " 45 ", family: "", leaver: "" })).toEqual({ ok: true });
    expect(supabase.callsFor("school_settings").find((c) => c.method === "upsert")?.args[0]).toEqual({
      school_id: SCHOOL,
      key: "staff_notice_days",
      value: 45,
    });
    expect(supabase.callsFor("school_settings").filter((c) => c.method === "eq").map((c) => c.args)).toContainEqual(["key", "family_notice_days"]);
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "school_setting.updated", payload: { key: "staff_notice_days", value: 45 } });
  });

  it("Mr Khan's school keeps a member of staff 5 days after their last day, or 0; 15 is refused in its own words, and an empty box goes back to Rahat's 2 (check 8)", async () => {
    setup();
    expect(await saveNoticePeriod("sunrise", { staff: "", family: "", leaver: "15" })).toEqual({
      ok: false,
      error: "The days after a last day must be from 0 to 14.",
      field: "leaver",
    });
    expect(await saveNoticePeriod("sunrise", { staff: "", family: "", leaver: "two" })).toEqual({
      ok: false,
      error: "Write the days as a whole number, such as 30.",
      field: "leaver",
    });
    expect(mockGateAdmin).not.toHaveBeenCalled();

    for (const days of [5, 0]) {
      const supabase = setup({ "school_settings.upsert": { data: [{ id: "set-4" }] }, "school_settings.delete": { data: [] } });
      expect(await saveNoticePeriod("sunrise", { staff: "", family: "", leaver: String(days) })).toEqual({ ok: true });
      expect(supabase.callsFor("school_settings").filter((c) => c.method === "upsert").map((c) => c.args[0])).toEqual([
        { school_id: SCHOOL, key: "leaver_access_days", value: days },
      ]);
    }

    const cleared = setup({ "school_settings.delete": { data: [] } });
    expect(await saveNoticePeriod("sunrise", { staff: "", family: "", leaver: "" })).toEqual({ ok: true });
    expect(cleared.callsFor("school_settings").filter((c) => c.method === "eq").map((c) => c.args)).toContainEqual(["key", "leaver_access_days"]);
  });

  it("leaves Mr Khan's school's 5 days after a last day as they are when a page open from before the box existed saves only the two notice periods", async () => {
    const supabase = setup({ "school_settings.upsert": { data: [{ id: "set-5" }] }, "school_settings.delete": { data: [] } });
    expect(await saveNoticePeriod("sunrise", { staff: "45", family: "" } as never)).toEqual({ ok: true });
    expect(supabase.callsFor("school_settings").filter((c) => c.method === "eq").map((c) => c.args)).not.toContainEqual(["key", "leaver_access_days"]);
    expect(supabase.callsFor("school_settings").filter((c) => c.method === "upsert").map((c) => c.args[0])).toEqual([
      { school_id: SCHOOL, key: "staff_notice_days", value: 45 },
    ]);
  });

  it("Sunrise School keeps a family 30 days after their child's last day, 0 or a whole year of 365; 366 is refused in its own words, and an empty box over the 30 goes back to Rahat's 90, written down so the day it changed is kept (#1187)", async () => {
    setup();
    expect(await saveNoticePeriod("sunrise", { staff: "", family: "", leaver: "", familyLeaver: "366" })).toEqual({
      ok: false,
      error: "A family's days after their child's last day must be from 0 to 365.",
      field: "familyLeaver",
    });
    expect(await saveNoticePeriod("sunrise", { staff: "", family: "", leaver: "", familyLeaver: "a month" })).toEqual({
      ok: false,
      error: "Write the days as a whole number, such as 30.",
      field: "familyLeaver",
    });
    expect(mockGateAdmin).not.toHaveBeenCalled();

    for (const days of [30, 0, 365]) {
      const supabase = setup({ "school_settings.upsert": { data: [{ id: "set-6" }] }, "school_settings.delete": { data: [] } });
      expect(await saveNoticePeriod("sunrise", { staff: "", family: "", leaver: "", familyLeaver: String(days) })).toEqual({ ok: true });
      expect(supabase.callsFor("school_settings").filter((c) => c.method === "upsert").map((c) => c.args[0])).toEqual([
        { school_id: SCHOOL, key: "family_leaver_access_days", value: days },
      ]);
      expect(mockRecordEvent.mock.calls.at(-1)![1]).toMatchObject({ action: "school_setting.updated", payload: { key: "family_leaver_access_days", value: days } });
    }

    const back = setup({
      "school_settings.select": { data: { value: 30 } },
      "school_settings.upsert": { data: [{ id: "set-6" }] },
      "school_settings.delete": { data: [] },
    });
    expect(await saveNoticePeriod("sunrise", { staff: "", family: "", leaver: "", familyLeaver: "" })).toEqual({ ok: true });
    expect(back.callsFor("school_settings").filter((c) => c.method === "upsert").map((c) => c.args[0])).toEqual([
      { school_id: SCHOOL, key: "family_leaver_access_days", value: 90 },
    ]);
    expect(back.callsFor("school_settings").filter((c) => c.method === "delete")).toHaveLength(3);
    expect(mockRecordEvent.mock.calls.at(-1)![1]).toMatchObject({ action: "school_setting.updated", payload: { key: "family_leaver_access_days", value: 90 } });
  });

  it("Sunrise School never chose a number for families: the admin changing only the staff notice to 60 days writes no Family access row and records no change to it, so no family's erasure waits a week for nothing (#1572 review)", async () => {
    const supabase = setup({
      "school_settings.select": { data: null },
      "school_settings.upsert": { data: [{ id: "set-8" }] },
      "school_settings.delete": { data: [] },
    });
    expect(await saveNoticePeriod("sunrise", { staff: "60", family: "", leaver: "", familyLeaver: "" })).toEqual({ ok: true });
    expect(supabase.callsFor("school_settings").filter((c) => c.method === "upsert").map((c) => c.args[0])).toEqual([
      { school_id: SCHOOL, key: "staff_notice_days", value: 60 },
    ]);
    expect(supabase.callsFor("school_settings").filter((c) => c.method === "eq").map((c) => c.args)).toContainEqual(["school_id", SCHOOL]);
    expect(mockRecordEvent.mock.calls.map((c) => (c[1] as { payload: { key: string } }).payload.key)).not.toContain("family_leaver_access_days");
  });

  it("Sunrise School already back on 90 days for families: an empty box writes nothing again and records no change (#1572 review)", async () => {
    const supabase = setup({
      "school_settings.select": { data: { value: 90 } },
      "school_settings.upsert": { data: [{ id: "set-9" }] },
      "school_settings.delete": { data: [] },
    });
    expect(await saveNoticePeriod("sunrise", { staff: "", family: "", leaver: "", familyLeaver: "" })).toEqual({ ok: true });
    expect(supabase.callsFor("school_settings").filter((c) => c.method === "upsert")).toEqual([]);
    expect(mockRecordEvent.mock.calls.map((c) => (c[1] as { payload: { key: string } }).payload.key)).not.toContain("family_leaver_access_days");
  });

  it("refuses to save the Notice period card when the school's Family access row cannot be read, rather than guessing (#1572 review)", async () => {
    const supabase = setup({
      "school_settings.select": { error: { message: "boom", code: "XX000" } },
      "school_settings.upsert": { data: [{ id: "set-10" }] },
    });
    const result = await saveNoticePeriod("sunrise", { staff: "45", family: "", leaver: "", familyLeaver: "" });
    expect(result.ok).toBe(false);
    expect(supabase.callsFor("school_settings").filter((c) => c.method === "upsert")).toEqual([]);
  });

  it("leaves Sunrise School's 30 days for families as they are when a page open from before the family box existed saves the other three boxes", async () => {
    const supabase = setup({ "school_settings.upsert": { data: [{ id: "set-7" }] }, "school_settings.delete": { data: [] } });
    expect(await saveNoticePeriod("sunrise", { staff: "45", family: "", leaver: "" })).toEqual({ ok: true });
    expect(supabase.callsFor("school_settings").filter((c) => c.method === "eq").map((c) => c.args)).not.toContainEqual(["key", "family_leaver_access_days"]);
    expect(supabase.callsFor("school_settings").filter((c) => c.method === "upsert").map((c) => c.args[0])).toEqual([
      { school_id: SCHOOL, key: "staff_notice_days", value: 45 },
    ]);
  });

  it("keeps 0 days: a school may ask for no notice", async () => {
    const supabase = setup({ "school_settings.upsert": { data: [{ id: "set-3" }] }, "school_settings.delete": { data: [] } });
    expect(await saveNoticePeriod("sunrise", { staff: "0", family: "0", leaver: "" })).toEqual({ ok: true });
    expect(supabase.callsFor("school_settings").filter((c) => c.method === "upsert").map((c) => c.args[0])).toEqual([
      { school_id: SCHOOL, key: "staff_notice_days", value: 0 },
      { school_id: SCHOOL, key: "family_notice_days", value: 0 },
    ]);
  });
});

describe("saveLongLeavePlanDays: Mrs Rao (admin) sets how long a leave needs a plan", () => {
  it("refuses anything but a whole number of days from 2 to 90, before asking the database", async () => {
    setup();
    const wrong = { ok: false, error: "Type a whole number of days from 2 to 90.", field: "value" };
    for (const bad of ["1", "91", "2.5", "ten", "-3"]) {
      expect(await saveLongLeavePlanDays("sunrise", bad)).toEqual(wrong);
    }
    expect(mockGateAdmin).not.toHaveBeenCalled();
  });

  it("saves 10 days and records it", async () => {
    const supabase = setup({ "school_settings.upsert": { data: [{ id: "set-7" }] } });
    expect(await saveLongLeavePlanDays("sunrise", " 10 ")).toEqual({ ok: true, id: "set-7" });
    expect(supabase.callsFor("school_settings").find((c) => c.method === "upsert")?.args[0]).toEqual({
      school_id: SCHOOL,
      key: "long_leave_plan_days",
      value: 10,
    });
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({
      action: "school_setting.updated",
      payload: { key: "long_leave_plan_days", value: 10 },
    });
  });

  it("goes back to Rahat's 15 days when the box is left empty, by removing the school's row", async () => {
    const supabase = setup({ "school_settings.delete": { data: [{ id: "set-7" }] } });
    expect(await saveLongLeavePlanDays("sunrise", "")).toEqual({ ok: true });
    expect(supabase.callsFor("school_settings").filter((c) => c.method === "eq").map((c) => c.args)).toEqual([
      ["school_id", SCHOOL],
      ["key", "long_leave_plan_days"],
    ]);
  });

  it("only the admin may change it", async () => {
    setup();
    mockGateAdmin.mockResolvedValue({ ok: false, error: NOT_ADMIN });
    expect(await saveLongLeavePlanDays("sunrise", "10")).toEqual({ ok: false, error: NOT_ADMIN });
  });
});

describe("Parent-teacher meeting times: Mrs Rao (admin) sets 9 am, 15 roll numbers a slot, 60 minutes each (audit F-286)", () => {
  it("checks each box before asking the database anything, in its own words", async () => {
    setup();
    const cases: [{ from: string; perSlot: string; minutes: string }, string, string][] = [
      [{ from: "", perSlot: "15", minutes: "60" }, "Write when the first slot starts.", "from"],
      [{ from: "9 am", perSlot: "15", minutes: "60" }, "Write the time as hours and minutes, such as 09:00.", "from"],
      [{ from: "09:00", perSlot: "", minutes: "60" }, "Write how many roll numbers each slot holds.", "perSlot"],
      [{ from: "09:00", perSlot: "fifteen", minutes: "60" }, "Write a whole number, such as 15.", "perSlot"],
      [{ from: "09:00", perSlot: "101", minutes: "60" }, "A slot holds from 1 to 100 roll numbers.", "perSlot"],
      [{ from: "09:00", perSlot: "15", minutes: "" }, "Write how many minutes each slot lasts.", "minutes"],
      [{ from: "09:00", perSlot: "15", minutes: "4" }, "A slot lasts from 5 to 240 minutes.", "minutes"],
      [{ from: "09:00", perSlot: "15", minutes: "1.5" }, "Write a whole number, such as 15.", "minutes"],
      // Part 67's finding on #1891 (26 Dec 2026): times where no slot ends before midnight give nobody a time.
      [{ from: "23:30", perSlot: "15", minutes: "60" }, "The first slot must end before midnight.", "from"],
    ];
    for (const [input, error, field] of cases) {
      expect(await savePtmTimes("sunrise", input)).toEqual({ ok: false, error, field });
    }
    expect(mockGateAdmin).not.toHaveBeenCalled();
  });

  it("saves the three numbers as one row and records them", async () => {
    const supabase = setup({ "school_settings.upsert": { data: [{ id: "set-8" }] } });
    expect(await savePtmTimes("sunrise", { from: "09:00", perSlot: " 15 ", minutes: "60" })).toEqual({ ok: true });
    expect(supabase.callsFor("school_settings").find((c) => c.method === "upsert")?.args[0]).toEqual({
      school_id: SCHOOL,
      key: "ptm_times",
      value: { from: "09:00", per_slot: 15, minutes: 60 },
    });
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({
      action: "school_setting.updated",
      payload: { key: "ptm_times", value: { from: "09:00", per_slot: 15, minutes: 60 } },
    });
  });

  it("all three boxes empty removes the row, so families are given no time", async () => {
    const supabase = setup({ "school_settings.delete": { data: [{ id: "set-8" }] } });
    expect(await savePtmTimes("sunrise", { from: "", perSlot: "", minutes: "" })).toEqual({ ok: true });
    expect(supabase.callsFor("school_settings").filter((c) => c.method === "eq").map((c) => c.args)).toEqual([
      ["school_id", SCHOOL],
      ["key", "ptm_times"],
    ]);
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "school_setting.removed", payload: { key: "ptm_times", value: null } });
  });

  it("only the admin may change it", async () => {
    setup();
    mockGateAdmin.mockResolvedValue({ ok: false, error: NOT_ADMIN });
    expect(await savePtmTimes("sunrise", { from: "09:00", perSlot: "15", minutes: "60" })).toEqual({ ok: false, error: NOT_ADMIN });
  });
});
