import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * The Classes and Sections actions with Supabase mocked. The admin gate is
 * mocked too: its own rules are tested in lib/school/admin-action.test.ts,
 * and the database's rules (policies, triggers, RESTRICT keys) in the RLS
 * suite. Here: the checks that come first, exactly what is written and in
 * which school, the events ledger, and how each refusal is put into words.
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
  addClass,
  addSection,
  addSectionsToClasses,
  addUsualClasses,
  removeClass,
  removeSection,
  saveClassOrder,
  updateClass,
  updateSection,
} from "./setup-classes";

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

/** A school that calls its Sections Divisions. */
const DIVISIONS = { "school_settings.select": { data: [{ key: "term_for_section", value: "Division" }] } };

const has = (chain: CallRecord[], method: string) => chain.some((c) => c.method === method);
const eqs = (chain: CallRecord[]) => chain.filter((c) => c.method === "eq").map((c) => c.args);
const writes = (supabase: ReturnType<typeof setup>, table: string, method: string) =>
  supabase.callsFor(table).filter((c) => c.method === method);

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

// ─── the usual list ──────────────────────────────────────────────────────────

describe("addUsualClasses", () => {
  const INPUT = { word: "Class", style: "roman_names_number_labels", fromIndex: 0, toIndex: 14 };

  it("checks the choices before asking the database anything", async () => {
    setup();
    for (const bad of [
      { ...INPUT, word: "Form" },
      { ...INPUT, style: "letters" },
      { ...INPUT, fromIndex: -1 },
      { ...INPUT, toIndex: 15 },
      { ...INPUT, fromIndex: 5, toIndex: 4 },
      { ...INPUT, fromIndex: 1.5 },
    ]) {
      expect(await addUsualClasses("sunrise", bad)).toEqual({ ok: false, error: "Choose from the options offered." });
    }
    expect(mockGateAdmin).not.toHaveBeenCalled();
  });

  it("passes on the gate's refusal and writes nothing", async () => {
    const supabase = setup();
    mockGateAdmin.mockResolvedValue({ ok: false, error: NOT_ADMIN });
    expect(await addUsualClasses("sunrise", INPUT)).toEqual({ ok: false, error: NOT_ADMIN });
    expect(supabase.calls).toHaveLength(0);
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("leaves alone the Classes the school already has, and adds the rest after them", async () => {
    const supabase = setup({
      "class_levels.select": {
        data: [{ name: "Pre-Nursery", short_name: "Pre", sort_order: 1 }, { name: "Nursery", short_name: "Nursery", sort_order: 2 }],
      },
      "class_levels.insert": { data: [{ id: "a" }, { id: "b" }] },
    });
    expect(await addUsualClasses("sunrise", { word: "Class", style: "roman", fromIndex: 0, toIndex: 2 })).toEqual({
      ok: true,
      added: 2,
      skipped: ["Nursery"],
    });
    expect(writes(supabase, "class_levels", "insert")[0]!.args[0]).toEqual([
      { school_id: SCHOOL, name: "LKG", short_name: "LKG", standard_level: -1, sort_order: 3 },
      { school_id: SCHOOL, name: "UKG", short_name: "UKG", standard_level: 0, sort_order: 4 },
    ]);
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({
      payload: { usual_list: true, names: ["LKG", "UKG"], skipped: ["Nursery"] },
    });
  });

  it("says so when the school already has all of them", async () => {
    const supabase = setup({
      "class_levels.select": {
        data: [{ name: "Nursery", short_name: "Nursery", sort_order: 1 }],
      },
      ...DIVISIONS,
    });
    expect(await addUsualClasses("sunrise", { word: "Class", style: "roman", fromIndex: 0, toIndex: 0 })).toEqual({
      ok: false,
      error: "Your school already has all of these Classes.",
    });
    expect(writes(supabase, "class_levels", "insert")).toHaveLength(0);
  });

  it("adds the chosen part of the list, numbered from 1, in the admin's school", async () => {
    const supabase = setup({
      "class_levels.select": { data: [] },
      "class_levels.insert": { data: [{ id: "a" }, { id: "b" }, { id: "c" }] },
    });
    expect(await addUsualClasses("sunrise", { word: "Class", style: "roman", fromIndex: 2, toIndex: 4 })).toEqual({
      ok: true,
      added: 3,
      skipped: [],
    });
    expect(writes(supabase, "class_levels", "insert")[0]!.args[0]).toEqual([
      { school_id: SCHOOL, name: "UKG", short_name: "UKG", standard_level: 0, sort_order: 1 },
      { school_id: SCHOOL, name: "Class I", short_name: "I", standard_level: 1, sort_order: 2 },
      { school_id: SCHOOL, name: "Class II", short_name: "II", standard_level: 2, sort_order: 3 },
    ]);
    // The school already says Class: the setting is left alone.
    expect(supabase.callsFor("school_settings").some((c) => c.method === "upsert")).toBe(false);
    expect(mockRecordEvent).toHaveBeenCalledTimes(1);
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({
      schoolId: SCHOOL,
      actorId: STAFF,
      entityType: "class_level",
      action: "class_level.created",
      payload: { usual_list: true, names: ["UKG", "Class I", "Class II"] },
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("makes a new word the school's word for Class, before adding the Classes", async () => {
    const supabase = setup({
      "class_levels.select": { data: [] },
      "class_levels.insert": { data: [{ id: "a" }] },
    });
    expect(await addUsualClasses("sunrise", { word: "Grade", style: "numbers", fromIndex: 11, toIndex: 11 })).toEqual({
      ok: true,
      added: 1,
      skipped: [],
    });
    const upsert = writes(supabase, "school_settings", "upsert")[0]!;
    expect(upsert.args).toEqual([
      { school_id: SCHOOL, key: "term_for_class", value: "Grade" },
      { onConflict: "school_id,key" },
    ]);
    expect(writes(supabase, "class_levels", "insert")[0]!.args[0]).toEqual([
      { school_id: SCHOOL, name: "Grade 9", short_name: "9", standard_level: 9, sort_order: 1 },
    ]);
    const order = supabase.calls.filter((c) => c.method === "upsert" || c.method === "insert").map((c) => c.table);
    expect(order).toEqual(["school_settings", "class_levels"]);
    expect(mockRecordEvent.mock.calls.map((c) => c[1].action)).toEqual([
      "school_setting.updated",
      "class_level.created",
    ]);
  });

  it("says so when Classes arrived a moment ago, and redraws for the word it saved", async () => {
    // The first read finds the default word; once Standard is saved, the next finds it.
    let reads = 0;
    setup({
      "school_settings.select": () => (reads++ === 0 ? { data: [] } : { data: [{ key: "term_for_class", value: "Standard" }] }),
      "class_levels.select": { data: [] },
      "class_levels.insert": { error: { code: "23505", message: 'violates unique constraint "class_levels_name_uq"' } },
    });
    expect(await addUsualClasses("sunrise", { ...INPUT, word: "Standard" })).toMatchObject({
      ok: false,
      error: "Your school already has all of these Standards.",
    });
    expect(mockRevalidatePath).toHaveBeenCalled();
  });

  it("says try again when the word cannot be saved, and adds nothing", async () => {
    const supabase = setup({
      "class_levels.select": { data: [] },
      "school_settings.upsert": { error: { code: "08006", message: "connection failure" } },
    });
    expect(await addUsualClasses("sunrise", { ...INPUT, word: "Grade" })).toEqual({ ok: false, error: TRY_AGAIN });
    expect(writes(supabase, "class_levels", "insert")).toHaveLength(0);
    expect(console.error).toHaveBeenCalled();
  });
});

// ─── one Class ───────────────────────────────────────────────────────────────

const CLASSES = [
  { id: "c3", name: "Class III", short_name: "III", sort_order: 1 },
  { id: "c4", name: "Class IV", short_name: "IV", sort_order: 2 },
  { id: "c5", name: "Class V", short_name: "V", sort_order: 3 },
];

describe("addClass", () => {
  const INPUT = { name: "Class  VI ", shortName: "VI", level: 6, after: "end" };

  it("checks the name, short name and year before asking the database anything", async () => {
    setup();
    expect(await addClass("sunrise", { ...INPUT, name: " " })).toMatchObject({ ok: false, field: "name" });
    expect(await addClass("sunrise", { ...INPUT, name: "x".repeat(41) })).toMatchObject({ ok: false, field: "name" });
    expect(await addClass("sunrise", { ...INPUT, shortName: "" })).toMatchObject({ ok: false, field: "shortName" });
    expect(await addClass("sunrise", { ...INPUT, shortName: "x".repeat(13) })).toMatchObject({
      ok: false,
      field: "shortName",
    });
    expect(await addClass("sunrise", { ...INPUT, level: undefined })).toEqual({
      ok: false,
      error: "Choose which year of school this is, or None of these.",
      field: "level",
    });
    expect(await addClass("sunrise", { ...INPUT, level: 13 })).toMatchObject({ ok: false, field: "level" });
    expect(mockGateAdmin).not.toHaveBeenCalled();
  });

  it("refuses a name or a short name another Class has, whatever its case", async () => {
    setup({ "class_levels.select": { data: CLASSES } });
    expect(await addClass("sunrise", { ...INPUT, name: "class iv" })).toEqual({
      ok: false,
      error: "There is already a Class called Class IV.",
      field: "name",
    });
    expect(await addClass("sunrise", { ...INPUT, shortName: "iv" })).toEqual({
      ok: false,
      error: "Class IV already has the short name IV. Each Class needs its own, so that Section labels differ.",
      field: "shortName",
    });
  });

  it("adds it at the end, in the admin's school, and changes nobody else's number", async () => {
    const supabase = setup({
      "class_levels.select": { data: CLASSES },
      "class_levels.insert": { data: { id: "c6" } },
    });
    expect(await addClass("sunrise", INPUT)).toEqual({ ok: true, id: "c6" });
    expect(writes(supabase, "class_levels", "insert")[0]!.args[0]).toEqual({
      school_id: SCHOOL,
      name: "Class VI",
      short_name: "VI",
      standard_level: 6,
      sort_order: 4,
    });
    expect(writes(supabase, "class_levels", "update")).toHaveLength(0);
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({
      entityType: "class_level",
      entityId: "c6",
      action: "class_level.created",
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("puts it where the admin chose and renumbers the Classes after it", async () => {
    const supabase = setup({
      "class_levels.select": { data: CLASSES },
      "class_levels.insert": { data: { id: "new" } },
      "class_levels.update": { data: [{ id: "x" }] },
    });
    expect(await addClass("sunrise", { name: "Class IV (Hindi)", shortName: "IVH", level: 4, after: "c4" })).toEqual({
      ok: true,
      id: "new",
    });
    expect(writes(supabase, "class_levels", "insert")[0]!.args[0]).toMatchObject({ sort_order: 3 });
    const updates = supabase.calls
      .filter((c) => c.table === "class_levels" && c.method === "update")
      .map((c) => c.args[0]);
    expect(updates).toEqual([{ sort_order: 4 }]);
    const updateEqs = supabase.callsFor("class_levels").filter((c) => c.method === "eq").map((c) => c.args);
    expect(updateEqs).toContainEqual(["id", "c5"]);
    expect(updateEqs).toContainEqual(["school_id", SCHOOL]);
  });

  it("puts it first when asked", async () => {
    const supabase = setup({
      "class_levels.select": { data: CLASSES },
      "class_levels.insert": { data: { id: "new" } },
      "class_levels.update": { data: [{ id: "x" }] },
    });
    await addClass("sunrise", { name: "UKG", shortName: "UKG", level: 0, after: "start" });
    expect(writes(supabase, "class_levels", "insert")[0]!.args[0]).toMatchObject({ sort_order: 1 });
    expect(writes(supabase, "class_levels", "update").map((c) => c.args[0])).toEqual([
      { sort_order: 2 },
      { sort_order: 3 },
      { sort_order: 4 },
    ]);
  });

  it("refuses to put it after a Class that has gone", async () => {
    const supabase = setup({ "class_levels.select": { data: CLASSES } });
    expect(await addClass("sunrise", { ...INPUT, after: "gone" })).toEqual({
      ok: false,
      error: "The Class you chose to put it after no longer exists. Choose again.",
    });
    expect(writes(supabase, "class_levels", "insert")).toHaveLength(0);
  });

  it("tells a taken short name from a taken name by the database's own refusal", async () => {
    setup({
      "class_levels.select": { data: [] },
      "class_levels.insert": {
        error: { code: "23505", message: 'duplicate key value violates unique constraint "class_levels_short_name_uq"' },
      },
    });
    expect(await addClass("sunrise", INPUT)).toMatchObject({ ok: false, field: "shortName" });
    setup({
      "class_levels.select": { data: [] },
      "class_levels.insert": {
        error: { code: "23505", message: 'duplicate key value violates unique constraint "class_levels_name_uq"' },
      },
    });
    expect(await addClass("sunrise", INPUT)).toEqual({
      ok: false,
      error: "There is already a Class called Class VI.",
      field: "name",
    });
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  it("says the Class was added when only its place could not be saved", async () => {
    setup({
      "class_levels.select": { data: CLASSES },
      "class_levels.insert": { data: { id: "new" } },
      "class_levels.update": { error: { code: "08006", message: "connection failure" } },
    });
    expect(await addClass("sunrise", { ...INPUT, after: "start" })).toEqual({
      ok: false,
      error: "Class VI was added, but not in the place you chose. Use Reorder to move it.",
    });
    expect(mockRecordEvent).toHaveBeenCalled();
    expect(mockRevalidatePath).toHaveBeenCalled();
  });

  it("says try again when the Classes cannot be read", async () => {
    setup({ "class_levels.select": { error: { code: "08006", message: "connection failure" } } });
    expect(await addClass("sunrise", INPUT)).toEqual({ ok: false, error: TRY_AGAIN });
  });
});

describe("updateClass", () => {
  const INPUT = { name: "Class 4", shortName: "4", level: 4 };

  it("changes the names and year, in the admin's school, not counting the Class against itself", async () => {
    const supabase = setup({
      "class_levels.select": { data: CLASSES },
      "class_levels.update": { data: [{ id: "c4" }] },
    });
    expect(await updateClass("sunrise", "c4", { name: "Class IV", shortName: "IV", level: null })).toEqual({
      ok: true,
      id: "c4",
    });
    const update = writes(supabase, "class_levels", "update")[0]!;
    expect(update.args[0]).toEqual({ name: "Class IV", short_name: "IV", standard_level: null });
    const scoped = supabase.callsFor("class_levels").filter((c) => c.method === "eq").map((c) => c.args);
    expect(scoped).toContainEqual(["id", "c4"]);
    expect(scoped).toContainEqual(["school_id", SCHOOL]);
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "class_level.updated", entityId: "c4" });
  });

  it("refuses another Class's short name", async () => {
    setup({ "class_levels.select": { data: CLASSES } });
    expect(await updateClass("sunrise", "c4", { ...INPUT, shortName: "V" })).toMatchObject({
      ok: false,
      field: "shortName",
    });
  });

  it("says so when the Class has gone, before or during the write", async () => {
    setup({ "class_levels.select": { data: CLASSES } });
    expect(await updateClass("sunrise", "c9", INPUT)).toEqual({ ok: false, error: "That Class no longer exists." });
    setup({ "class_levels.select": { data: CLASSES }, "class_levels.update": { data: [] } });
    expect(await updateClass("sunrise", "c4", INPUT)).toEqual({ ok: false, error: "That Class no longer exists." });
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  it("puts a policy refusal into words", async () => {
    setup({
      "class_levels.select": { data: CLASSES },
      "class_levels.update": { error: { code: "42501", message: "new row violates row-level security policy" } },
    });
    expect(await updateClass("sunrise", "c4", INPUT)).toEqual({ ok: false, error: NOT_ADMIN });
  });
});

describe("saveClassOrder", () => {
  it("numbers the Classes in the order saved, writes only the ones that move, and records the order", async () => {
    const supabase = setup({
      "class_levels.select": { data: CLASSES },
      "class_levels.update": { data: [{ id: "x" }] },
    });
    expect(await saveClassOrder("sunrise", ["c5", "c3", "c4"])).toEqual({ ok: true });
    const updates = writes(supabase, "class_levels", "update");
    expect(updates.map((c) => c.args[0])).toEqual([{ sort_order: 1 }, { sort_order: 2 }, { sort_order: 3 }]);
    // Each write is scoped to the school, not only to the row.
    expect(eqs(supabase.callsFor("class_levels")).filter(([col]) => col === "school_id")).toHaveLength(4);
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({
      schoolId: SCHOOL,
      actorId: STAFF,
      action: "class_level.reordered",
      payload: { order: ["Class V", "Class III", "Class IV"], renumbered: 3 },
    });
    expect(mockRevalidatePath).toHaveBeenCalled();
  });

  it("does nothing, and records nothing, when the order is the one already saved", async () => {
    const supabase = setup({ "class_levels.select": { data: CLASSES } });
    expect(await saveClassOrder("sunrise", ["c3", "c4", "c5"])).toEqual({ ok: true });
    expect(writes(supabase, "class_levels", "update")).toHaveLength(0);
    expect(mockRecordEvent).not.toHaveBeenCalled();
    expect(mockRevalidatePath).toHaveBeenCalled();
  });

  it("refuses an order that is not every Class of the school once, writes nothing, and redraws", async () => {
    for (const order of [["c3", "c4"], ["c3", "c4", "c4"], ["c3", "c4", "c9"], ["c3", "c4", "c5", "c6"]]) {
      vi.clearAllMocks();
      const supabase = setup({ "class_levels.select": { data: CLASSES }, ...DIVISIONS });
      expect(await saveClassOrder("sunrise", order)).toEqual({
        ok: false,
        error:
          "Your Classes changed somewhere else while you were putting them in order, so nothing was saved. The list now includes that change, with any new Class at the end. Check the order, then save it again.",
      });
      expect(writes(supabase, "class_levels", "update")).toHaveLength(0);
      expect(mockRevalidatePath).toHaveBeenCalled();
    }
  });

  it("refuses an empty or missing order before the gate", async () => {
    setup();
    expect(await saveClassOrder("sunrise", [])).toMatchObject({ ok: false });
    expect(await saveClassOrder("sunrise", undefined as unknown as string[])).toMatchObject({ ok: false });
    expect(mockGateAdmin).not.toHaveBeenCalled();
  });

  it("passes on the gate's refusal and writes nothing", async () => {
    const supabase = setup();
    mockGateAdmin.mockResolvedValue({ ok: false, error: NOT_ADMIN });
    expect(await saveClassOrder("sunrise", ["c3"])).toEqual({ ok: false, error: NOT_ADMIN });
    expect(supabase.calls).toHaveLength(0);
  });

  it("says try again when nothing was written, and says so when the order is part-way", async () => {
    setup({
      "class_levels.select": { data: CLASSES },
      "class_levels.update": { error: { code: "08006", message: "connection failure" } },
    });
    expect(await saveClassOrder("sunrise", ["c5", "c3", "c4"])).toEqual({ ok: false, error: TRY_AGAIN });
    expect(mockRecordEvent).not.toHaveBeenCalled();
    let first = true;
    setup({
      "class_levels.select": { data: CLASSES },
      "class_levels.update": () => {
        const result = first ? { data: [{ id: "x" }] } : { error: { code: "08006", message: "connection failure" } };
        first = false;
        return result;
      },
    });
    expect(await saveClassOrder("sunrise", ["c5", "c3", "c4"])).toEqual({
      ok: false,
      error: "The new order was not fully saved. Check the list, and save the order again.",
    });
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });
});

describe("removeClass", () => {
  it("will not remove a Class that has Sections, in the school's own words", async () => {
    const supabase = setup({
      "class_levels.select": { data: { id: "c4", name: "Class IV" } },
      "sections.select": { data: [{ id: "s1" }] },
      ...DIVISIONS,
    });
    expect(await removeClass("sunrise", "c4")).toEqual({ ok: false, error: "Class IV has Divisions. Remove them first." });
    expect(writes(supabase, "class_levels", "delete")).toHaveLength(0);
  });

  // A job or ability that names a removed Class can't be ended afterwards (#1589).
  it.each([
    ["a job", "responsibility_assignments", "Sunita Test has a job for Class IV. End it first."],
    ["an ability", "staff_abilities", "Sunita Test has an ability for Class IV. End it first, on their Staff page."],
  ])("will not remove a Class that %s without a last day is for", async (_, table, error) => {
    const supabase = setup({
      "class_levels.select": { data: { id: "c4", name: "Class IV" } },
      "sections.select": { data: [] },
      [`${table}.select`]: { data: [{ staff_id: "st1" }] },
      "staff.select": { data: { full_name: "Sunita Test", email: null } },
    });
    expect(await removeClass("sunrise", "c4")).toEqual({ ok: false, error });
    expect(writes(supabase, "class_levels", "delete")).toHaveLength(0);
    const asked = supabase.callsFor(table);
    expect(asked.filter((c) => c.method === "or").map((c) => c.args[0])).toEqual([expect.stringMatching(/^valid_to\.is\.null,valid_to\.gt\.\d{4}-\d{2}-\d{2}$/)]);
    expect(asked.filter((c) => c.method === "contains").map((c) => c.args)).toEqual([["class_level_ids", ["c4"]]]);
  });

  // A job's last day can be moved earlier (#647), and since #1977 an ability's can too.
  it("says from which day the Class can go when an ability for it already has a last day ahead", async () => {
    const supabase = setup({
      "class_levels.select": { data: { id: "c4", name: "Class IV" } },
      "sections.select": { data: [] },
      "staff_abilities.select": { data: [{ staff_id: "st1", valid_to: "2099-03-31" }] },
      "staff.select": { data: { full_name: "Sunita Test", email: null } },
    });
    expect(await removeClass("sunrise", "c4")).toEqual({ ok: false, error: "Sunita Test has an ability for Class IV until 31 Mar 2099. End it on their Staff page, or remove the Class after that." });
    expect(writes(supabase, "class_levels", "delete")).toHaveLength(0);
    // One with no last day is read first: it is the one that can be ended.
    expect(supabase.callsFor("staff_abilities").filter((c) => c.method === "order").map((c) => c.args)).toEqual([["valid_to", { ascending: false, nullsFirst: true }]]);
  });

  it("asks to end a job now even when it already has a last day ahead", async () => {
    const supabase = setup({
      "class_levels.select": { data: { id: "c4", name: "Class IV" } },
      "sections.select": { data: [] },
      "responsibility_assignments.select": { data: [{ staff_id: "st1", valid_to: "2099-03-31" }] },
      "staff.select": { data: { full_name: "Sunita Test", email: null } },
    });
    expect(await removeClass("sunrise", "c4")).toEqual({ ok: false, error: "Sunita Test has a job for Class IV. End it first." });
    expect(writes(supabase, "class_levels", "delete")).toHaveLength(0);
  });

  it("names the job, not Sections, when the database refuses because a job holds the Class", async () => {
    setup({
      "class_levels.select": { data: { id: "c4", name: "Class IV" } },
      "sections.select": { data: [] },
      "class_levels.delete": {
        error: { code: "23503", message: 'violates foreign key constraint "responsibility_assignments_class_level_id_school_id_fkey" on table "responsibility_assignments"' },
      },
    });
    expect(await removeClass("sunrise", "c4")).toEqual({ ok: false, error: "A job was given for Class IV, so it can't be removed." });
  });

  it("says the same when the database's RESTRICT key refuses it", async () => {
    setup({
      "class_levels.select": { data: { id: "c4", name: "Class IV" } },
      "sections.select": { data: [] },
      "class_levels.delete": {
        error: { code: "23503", message: 'violates foreign key constraint "sections_class_level_id_school_id_fkey"' },
      },
    });
    expect(await removeClass("sunrise", "c4")).toEqual({ ok: false, error: "Class IV has Sections. Remove them first." });
  });

  it("says parents have applied when their applications hold it (docs/admissions.md, step 3)", async () => {
    setup({
      "class_levels.select": { data: { id: "c4", name: "Class IV" } },
      "sections.select": { data: [] },
      "class_levels.delete": {
        error: {
          code: "23503",
          message: 'violates foreign key constraint "admission_applications_class_level_id_school_id_fkey" on table "admission_applications"',
        },
      },
    });
    expect(await removeClass("sunrise", "c4")).toEqual({ ok: false, error: "Parents have applied for Class IV, so it can't be removed." });
  });

  it("removes a Class with no Sections, from the admin's school, and records its name", async () => {
    const supabase = setup({
      "class_levels.select": { data: { id: "c4", name: "Class IV" } },
      "sections.select": { data: [] },
      "class_levels.delete": { data: [{ id: "c4", name: "Class IV" }] },
    });
    expect(await removeClass("sunrise", "c4")).toEqual({ ok: true });
    const deleteChain = supabase.callsFor("class_levels").slice(-4);
    expect(eqs(deleteChain)).toEqual([
      ["id", "c4"],
      ["school_id", SCHOOL],
    ]);
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({
      action: "class_level.removed",
      payload: { name: "Class IV" },
    });
  });

  it("says so when the Class has gone", async () => {
    setup({ "class_levels.select": { data: null } });
    expect(await removeClass("sunrise", "c4")).toEqual({ ok: false, error: "That Class no longer exists." });
    setup({
      "class_levels.select": { data: { id: "c4", name: "Class IV" } },
      "sections.select": { data: [] },
      "class_levels.delete": { data: [] },
    });
    expect(await removeClass("sunrise", "c4")).toEqual({ ok: false, error: "That Class no longer exists." });
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });
});

// ─── Sections ────────────────────────────────────────────────────────────────

const SESSION = { id: "s26", name: "2026-27" };
const IV = { id: "c4", name: "Class IV", short_name: "IV" };

describe("addSectionsToClasses", () => {
  it("checks the names before asking the database anything", async () => {
    setup();
    expect(await addSectionsToClasses("sunrise", "s26", ["c4"], ["A", "B", "a"])).toEqual({
      ok: false,
      error: "a is in the list twice.",
      field: "name",
    });
    expect(await addSectionsToClasses("sunrise", "s26", ["c4"], ["x".repeat(21)])).toMatchObject({
      ok: false,
      field: "name",
    });
    expect(await addSectionsToClasses("sunrise", "s26", [], ["A"])).toEqual({
      ok: false,
      error: "Tick at least one Class.",
    });
    expect(mockGateAdmin).not.toHaveBeenCalled();
  });

  it("passes on the gate's refusal and writes nothing", async () => {
    const supabase = setup();
    mockGateAdmin.mockResolvedValue({ ok: false, error: NOT_ADMIN });
    expect(await addSectionsToClasses("sunrise", "s26", ["c4"], ["A"])).toEqual({ ok: false, error: NOT_ADMIN });
    expect(supabase.calls).toHaveLength(0);
  });

  it("gives each Class every name, in one statement, in the admin's school and session", async () => {
    const supabase = setup({
      "academic_sessions.select": { data: SESSION },
      "class_levels.select": { data: [IV, { id: "c5", name: "Class V" }] },
      "sections.select": { data: [] },
      "sections.insert": { data: [{ id: "1" }, { id: "2" }, { id: "3" }, { id: "4" }] },
    });
    expect(await addSectionsToClasses("sunrise", "s26", ["c4", "c5", "c4"], [" A", "B "])).toEqual({ ok: true });
    const inserts = writes(supabase, "sections", "insert");
    expect(inserts).toHaveLength(1);
    expect(inserts[0]!.args[0]).toEqual([
      { school_id: SCHOOL, session_id: "s26", class_level_id: "c4", name: "A" },
      { school_id: SCHOOL, session_id: "s26", class_level_id: "c4", name: "B" },
      { school_id: SCHOOL, session_id: "s26", class_level_id: "c5", name: "A" },
      { school_id: SCHOOL, session_id: "s26", class_level_id: "c5", name: "B" },
    ]);
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({
      entityType: "section",
      action: "section.created",
      payload: { session_id: "s26", class_level_ids: ["c4", "c5"], names: ["A", "B"], count: 4 },
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("gives each Class one Section with no name when no names are given", async () => {
    const supabase = setup({
      "academic_sessions.select": { data: SESSION },
      "class_levels.select": { data: [IV] },
      "sections.select": { data: [] },
      "sections.insert": { data: [{ id: "1" }] },
    });
    expect(await addSectionsToClasses("sunrise", "s26", ["c4"], [])).toEqual({ ok: true });
    expect(writes(supabase, "sections", "insert")[0]!.args[0]).toEqual([
      { school_id: SCHOOL, session_id: "s26", class_level_id: "c4", name: null },
    ]);
  });

  it("refuses a Class that already has Sections in the session, naming it", async () => {
    const supabase = setup({
      "academic_sessions.select": { data: SESSION },
      "class_levels.select": { data: [IV] },
      "sections.select": { data: [{ class_level_id: "c4" }] },
      ...DIVISIONS,
    });
    expect(await addSectionsToClasses("sunrise", "s26", ["c4"], ["A"])).toEqual({
      ok: false,
      error: "Class IV already has Divisions in 2026-27. Untick it, or add its Divisions on its own page.",
    });
    expect(writes(supabase, "sections", "insert")).toHaveLength(0);
  });

  it("says so when the session or a Class has gone", async () => {
    setup({ "academic_sessions.select": { data: null }, "class_levels.select": { data: [IV] } });
    expect(await addSectionsToClasses("sunrise", "s26", ["c4"], ["A"])).toEqual({
      ok: false,
      error: "That session no longer exists.",
    });
    setup({ "academic_sessions.select": { data: SESSION }, "class_levels.select": { data: [IV] } });
    expect(await addSectionsToClasses("sunrise", "s26", ["c4", "c9"], ["A"])).toEqual({
      ok: false,
      error: "One of these Classes no longer exists. Reload the page and try again.",
    });
  });

  it("puts the database's duplicate refusal into words", async () => {
    setup({
      "academic_sessions.select": { data: SESSION },
      "class_levels.select": { data: [IV] },
      "sections.select": { data: [] },
      "sections.insert": { error: { code: "23505", message: 'violates unique constraint "sections_name_uq"' } },
    });
    expect(await addSectionsToClasses("sunrise", "s26", ["c4"], ["A"])).toMatchObject({
      ok: false,
      error: "Some of these Sections already exist in 2026-27.",
    });
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });
});

describe("addSection", () => {
  const context = (siblings: { id: string; name: string | null }[], extra: MockResponses = {}) => ({
    "academic_sessions.select": { data: SESSION },
    "class_levels.select": { data: IV },
    "sections.select": { data: siblings },
    ...extra,
  });

  it("checks the name and capacity before asking the database anything", async () => {
    setup();
    expect(await addSection("sunrise", "s26", "c4", { name: "x".repeat(21), capacity: null })).toMatchObject({
      ok: false,
      field: "name",
    });
    expect(await addSection("sunrise", "s26", "c4", { name: "A", capacity: 1000 })).toEqual({
      ok: false,
      error: "Write the capacity as a whole number from 1 to 999, or leave it empty.",
      field: "capacity",
    });
    expect(await addSection("sunrise", "s26", "c4", { name: "A", capacity: 4.5 })).toMatchObject({
      ok: false,
      field: "capacity",
    });
    expect(mockGateAdmin).not.toHaveBeenCalled();
  });

  it("adds a named Section, with its capacity, to the Class in the session", async () => {
    const supabase = setup(context([{ id: "a", name: "A" }], { "sections.insert": { data: { id: "b" } } }));
    expect(await addSection("sunrise", "s26", "c4", { name: " B ", capacity: 40 })).toEqual({ ok: true, id: "b" });
    expect(writes(supabase, "sections", "insert")[0]!.args[0]).toEqual({
      school_id: SCHOOL,
      session_id: "s26",
      class_level_id: "c4",
      name: "B",
      capacity: 40,
    });
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "section.created", entityId: "b" });
  });

  it("refuses a name the Class already has in the session, by its label", async () => {
    setup(context([{ id: "a", name: "B" }], DIVISIONS));
    expect(await addSection("sunrise", "s26", "c4", { name: "b", capacity: null })).toEqual({
      ok: false,
      error: "There is already a Division called IV-B in 2026-27.",
      field: "name",
    });
  });

  it("allows one Section with no name, and only when it is the only one", async () => {
    setup(context([{ id: "u", name: null }]));
    expect(await addSection("sunrise", "s26", "c4", { name: null, capacity: null })).toEqual({
      ok: false,
      error: "Class IV already has one Section with no name in 2026-27. Give this one a name, such as B.",
      field: "name",
    });
    setup(context([{ id: "a", name: "A" }]));
    expect(await addSection("sunrise", "s26", "c4", { name: " ", capacity: null })).toEqual({
      ok: false,
      error: "Class IV has named Sections, so this one needs a name too.",
      field: "name",
    });
  });

  it("asks for the first Section's name before adding a second", async () => {
    const supabase = setup(context([{ id: "u", name: null }]));
    expect(await addSection("sunrise", "s26", "c4", { name: "B", capacity: null })).toEqual({
      ok: false,
      error: "Your Section is shown as Class IV. Give it a name first, such as A.",
    });
    expect(await addSection("sunrise", "s26", "c4", { name: "B", capacity: null, nameForUnnamed: "b" })).toEqual({
      ok: false,
      error: "Give the two Sections different names.",
    });
    expect(writes(supabase, "sections", "update")).toHaveLength(0);
    expect(writes(supabase, "sections", "insert")).toHaveLength(0);
  });

  it("names the first Section, then adds the second", async () => {
    const supabase = setup(
      context([{ id: "u", name: null }], {
        "sections.update": { data: [{ id: "u" }] },
        "sections.insert": { data: { id: "b" } },
      }),
    );
    expect(await addSection("sunrise", "s26", "c4", { name: "B", capacity: null, nameForUnnamed: " A " })).toEqual({
      ok: true,
      id: "b",
    });
    const update = writes(supabase, "sections", "update")[0]!;
    expect(update.args[0]).toEqual({ name: "A" });
    const writesInOrder = supabase.calls.filter((c) => c.table === "sections" && (c.method === "update" || c.method === "insert"));
    expect(writesInOrder.map((c) => c.method)).toEqual(["update", "insert"]);
    expect(mockRecordEvent.mock.calls.map((c) => c[1].action)).toEqual(["section.updated", "section.created"]);
  });

  it("keeps the name it already gave the first Section when the second is refused", async () => {
    // The rename is committed before the insert is tried, so a refusal leaves
    // the page showing "IV-A" and must be told to redraw; the ledger records
    // only what was written.
    const supabase = setup(
      context([{ id: "u", name: null }], {
        "sections.update": { data: [{ id: "u" }] },
        "sections.insert": { error: { code: "23505", message: 'duplicate key value violates unique constraint "sections_name_uq"' } },
      }),
    );
    expect(await addSection("sunrise", "s26", "c4", { name: "B", capacity: null, nameForUnnamed: "A" })).toEqual({
      ok: false,
      error: "There is already a Section called IV-B in 2026-27.",
      field: "name",
    });
    expect(writes(supabase, "sections", "update")[0]!.args[0]).toEqual({ name: "A" });
    expect(mockRecordEvent.mock.calls.map((c) => c[1].action)).toEqual(["section.updated"]);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("puts the database's rules into words", async () => {
    setup(
      context([], {
        "sections.insert": { error: { code: "23514", message: "name the unnamed first", hint: "name_unnamed_first" } },
      }),
    );
    expect(await addSection("sunrise", "s26", "c4", { name: "B", capacity: null })).toEqual({
      ok: false,
      error: "Your Section is shown as Class IV. Give it a name first, such as A.",
    });
    setup(
      context([], {
        "sections.insert": { error: { code: "23514", message: "unnamed beside named", hint: "unnamed_beside_named" } },
      }),
    );
    expect(await addSection("sunrise", "s26", "c4", { name: null, capacity: null })).toMatchObject({
      ok: false,
      error: "Class IV has named Sections, so this one needs a name too.",
    });
    setup(context([], { "sections.insert": { error: { code: "23505", message: "sections_name_uq" } } }));
    expect(await addSection("sunrise", "s26", "c4", { name: "C", capacity: null })).toMatchObject({
      ok: false,
      error: "There is already a Section called IV-C in 2026-27.",
    });
  });

  it("says so when the session or the Class has gone", async () => {
    setup({ "academic_sessions.select": { data: null }, "class_levels.select": { data: IV }, "sections.select": { data: [] } });
    expect(await addSection("sunrise", "s26", "c4", { name: "A", capacity: null })).toEqual({
      ok: false,
      error: "That session no longer exists.",
    });
    setup({ "academic_sessions.select": { data: SESSION }, "class_levels.select": { data: null }, "sections.select": { data: [] } });
    expect(await addSection("sunrise", "s26", "c4", { name: "A", capacity: null })).toEqual({
      ok: false,
      error: "That Class no longer exists.",
    });
  });
});

describe("updateSection", () => {
  const withSection = (siblings: { id: string; name: string | null }[], extra: MockResponses = {}) => ({
    "academic_sessions.select": { data: SESSION },
    "class_levels.select": { data: IV },
    "sections.select": (chain: CallRecord[]) =>
      has(chain, "maybeSingle") ? { data: { id: "a", session_id: "s26", class_level_id: "c4" } } : { data: siblings },
    ...extra,
  });

  it("renames it and changes its capacity, in the admin's school", async () => {
    const supabase = setup(withSection([{ id: "a", name: "A" }], { "sections.update": { data: [{ id: "a" }] } }));
    expect(await updateSection("sunrise", "a", { name: "Rose", capacity: 35 })).toEqual({ ok: true, id: "a" });
    expect(writes(supabase, "sections", "update")[0]!.args[0]).toEqual({ name: "Rose", capacity: 35 });
    const scoped = supabase.callsFor("sections").filter((c) => c.method === "eq").map((c) => c.args);
    expect(scoped).toContainEqual(["school_id", SCHOOL]);
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "section.updated", entityId: "a" });
  });

  it("lets the only Section lose its name, but not one beside others", async () => {
    setup(withSection([{ id: "a", name: "A" }], { "sections.update": { data: [{ id: "a" }] } }));
    expect(await updateSection("sunrise", "a", { name: null, capacity: null })).toEqual({ ok: true, id: "a" });
    setup(withSection([{ id: "a", name: "A" }, { id: "b", name: "B" }]));
    expect(await updateSection("sunrise", "a", { name: "", capacity: null })).toMatchObject({ ok: false, field: "name" });
  });

  it("refuses another Section's name in the Class and session", async () => {
    setup(withSection([{ id: "a", name: "A" }, { id: "b", name: "B" }]));
    expect(await updateSection("sunrise", "a", { name: "B", capacity: null })).toEqual({
      ok: false,
      error: "There is already a Section called IV-B in 2026-27.",
      field: "name",
    });
  });

  it("says so when the Section has gone", async () => {
    setup({ "sections.select": { data: null } });
    expect(await updateSection("sunrise", "a", { name: "A", capacity: null })).toEqual({
      ok: false,
      error: "That Section no longer exists.",
    });
    setup(withSection([{ id: "a", name: "A" }], { "sections.update": { data: [] } }));
    expect(await updateSection("sunrise", "a", { name: "A", capacity: null })).toEqual({
      ok: false,
      error: "That Section no longer exists.",
    });
  });

  it("puts a move the database refuses into words", async () => {
    setup(
      withSection([{ id: "a", name: "A" }], {
        "sections.update": { error: { code: "23514", message: "a Section cannot move", hint: "section_moves" } },
      }),
    );
    expect(await updateSection("sunrise", "a", { name: "A", capacity: null })).toEqual({
      ok: false,
      error: "A Section stays in its Class and session. Remove it and add it again instead.",
    });
  });
});

describe("removeSection", () => {
  it("removes it from the admin's school and records what it was", async () => {
    const supabase = setup({
      "sections.delete": { data: [{ id: "a", name: "A", session_id: "s26", class_level_id: "c4" }] },
    });
    expect(await removeSection("sunrise", "a")).toEqual({ ok: true });
    expect(eqs(supabase.callsFor("sections"))).toEqual([
      ["id", "a"],
      ["school_id", SCHOOL],
    ]);
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({
      action: "section.removed",
      payload: { name: "A", session_id: "s26", class_level_id: "c4" },
    });
    expect(mockRevalidatePath).toHaveBeenCalled();
  });

  it("says so when it has gone", async () => {
    setup({ "sections.delete": { data: [] } });
    expect(await removeSection("sunrise", "a")).toEqual({ ok: false, error: "That Section no longer exists." });
  });

  it("names a Section that holds records when the database refuses", async () => {
    setup({
      "sections.delete": { error: { code: "23503", message: "violates foreign key constraint" } },
      "sections.select": { data: { name: "B", class_level_id: "c4" } },
      "class_levels.select": { data: { name: "Class IV", short_name: "IV" } },
    });
    expect(await removeSection("sunrise", "a")).toEqual({ ok: false, error: "IV-B holds records, so it cannot be removed." });
  });

  it("says try again, and logs, when the database fails for another reason", async () => {
    setup({ "sections.delete": { error: { code: "08006", message: "connection failure" } } });
    expect(await removeSection("sunrise", "a")).toEqual({ ok: false, error: TRY_AGAIN });
    expect(console.error).toHaveBeenCalled();
  });
});
