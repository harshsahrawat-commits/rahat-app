import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { nextYearCopy } from "@/app/[school]/next-year/copy";
import { DEFAULT_TERMS } from "@/lib/terms";

/**
 * Next year's Sections as server actions, with Supabase and "who is asking" mocked (the plan's checks 3 to 5 of 22
 * December 2026). Who may arrange a list, and what each change does to a child, is the database's (migration
 * 20261224230000, the tenant-isolation suite): here, what is sent to it and what its refusals say.
 */

const { mockStaffForAction, mockRevalidatePath } = vi.hoisted(() => ({ mockStaffForAction: vi.fn(), mockRevalidatePath: vi.fn() }));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

import { saveNextYearList, setNextYearPlaces, startNextYearList } from "./next-year-sections";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [SCHOOL, FOUR, YEAR, LIST, FOUR_B, ISHAAN, KAVYA, SARA] = [1, 2, 3, 4, 5, 6, 7, 8].map(id) as [string, string, string, string, string, string, string, string];
const w = nextYearCopy(DEFAULT_TERMS).errors;

function setup(responses: MockResponses = {}, codes: string[] = ["pupils.place"]) {
  const supabase = createMockSupabase({
    user: { id: id(20) },
    responses: {
      "class_levels.select": { data: { id: FOUR }, error: null },
      "next_year_lists.select": { data: { id: LIST, class_level_id: FOUR }, error: null },
      "students.select": { data: { full_name: "Sara Khan" }, error: null },
      "school_settings.select": { data: [], error: null },
      ...responses,
    },
  });
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: id(21), role: "teacher", fullName: "Mrs Rao", codes } });
  return supabase;
}
const sent = (db: ReturnType<typeof createMockSupabase>, fn: string) => db.calls.filter((c) => c.table === `rpc.${fn}`).map((c) => c.args[0]);

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("Mrs Rao (teacher; Section allotment for Class IV) arranges Class IV's list for 2027-28", () => {
  it("starts the list, which Rahat fills", async () => {
    const db = setup();
    expect(await startNextYearList("sunrise", { classId: FOUR, yearId: YEAR })).toEqual({ ok: true });
    expect(sent(db, "open_next_year_list")).toEqual([{ p_class_level: FOUR, p_session: YEAR }]);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/sunrise/next-year", "layout");
  });

  it("moves Ishaan and Kavya to 4-B in one press, marks Kavya as repeating and Ishaan as leaving in the next", async () => {
    const db = setup();
    expect(await setNextYearPlaces("sunrise", { listId: LIST, studentIds: [ISHAAN, KAVYA, ISHAAN], outcome: "placed", toSectionId: FOUR_B })).toEqual({ ok: true });
    expect(await setNextYearPlaces("sunrise", { listId: LIST, studentIds: [KAVYA], outcome: "repeats" })).toEqual({ ok: true });
    expect(await setNextYearPlaces("sunrise", { listId: LIST, studentIds: [ISHAAN], outcome: "leaves" })).toEqual({ ok: true });
    expect(sent(db, "set_next_year_place")).toEqual([
      { p_list: LIST, p_student: ISHAAN, p_outcome: "placed", p_to_section: FOUR_B },
      { p_list: LIST, p_student: KAVYA, p_outcome: "placed", p_to_section: FOUR_B },
      { p_list: LIST, p_student: KAVYA, p_outcome: "repeats" },
      { p_list: LIST, p_student: ISHAAN, p_outcome: "leaves" },
    ]);
  });

  it("cannot save while Sara is not yet placed, and is told it is Sara", async () => {
    const db = setup({ "rpc.save_next_year_list": { data: null, error: { code: "23514", hint: "next_year_child_unplaced", details: SARA } } });
    expect(await saveNextYearList("sunrise", LIST)).toEqual({ ok: false, error: w.unplaced("Sara Khan"), studentId: SARA });
    expect(w.unplaced("Sara Khan")).toBe("Sara Khan isn't placed yet. Choose a Section, Repeat or Leaving, then save.");
    expect(sent(db, "save_next_year_list")).toEqual([{ p_list: LIST }]);
  });

  it("saves with no one's approval once every child is placed", async () => {
    setup();
    expect(await saveNextYearList("sunrise", LIST)).toEqual({ ok: true });
  });

  it("is told how many children were changed when the second of two is refused", async () => {
    let n = 0;
    setup({ "rpc.set_next_year_place": () => (++n === 2 ? { data: null, error: { code: "23514", hint: "next_year_not_on_list" } } : { data: null, error: null }) });
    expect(await setNextYearPlaces("sunrise", { listId: LIST, studentIds: [ISHAAN, KAVYA], outcome: "leaves" })).toEqual({
      ok: false,
      error: `${w.notOnList} ${w.someChanged(1)}`,
      studentId: KAVYA,
    });
    expect(mockRevalidatePath).toHaveBeenCalled();
  });
});

describe("what the actions refuse", () => {
  it("Mrs Rao cannot have Kavya repeat Class III while it has no Sections next year, and is told it is Class III's, not Class IV's", async () => {
    setup({ "rpc.set_next_year_place": { data: null, error: { code: "23514", hint: "next_year_no_sections" } } });
    expect(await setNextYearPlaces("sunrise", { listId: LIST, studentIds: [KAVYA], outcome: "repeats" })).toEqual({ ok: false, error: w.repeatNoSections, studentId: KAVYA });
  });

  it("Mr Khan (office), who places no one, starts, changes and saves nothing", async () => {
    const db = setup({}, ["pupils.admit", "pupils.details"]);
    expect(await startNextYearList("sunrise", { classId: FOUR, yearId: YEAR })).toEqual({ ok: false, error: w.notAllowed });
    expect(await setNextYearPlaces("sunrise", { listId: LIST, studentIds: [ISHAAN], outcome: "leaves" })).toEqual({ ok: false, error: w.notAllowed });
    expect(await saveNextYearList("sunrise", LIST)).toEqual({ ok: false, error: w.notAllowed });
    expect(db.calls.filter((c) => c.method === "rpc")).toEqual([]);
  });

  it("Mrs Rao changing Class VI's list, which is Mr Sen's, is told whose it is", async () => {
    setup({ "rpc.set_next_year_place": { data: null, error: { code: "42501" } }, "rpc.save_next_year_list": { data: null, error: { code: "42501" } } });
    expect(await setNextYearPlaces("sunrise", { listId: LIST, studentIds: [ISHAAN], outcome: "leaves" })).toMatchObject({ ok: false, error: w.notAllowed });
    expect(await saveNextYearList("sunrise", LIST)).toEqual({ ok: false, error: w.notAllowed });
  });

  it("a list or a Class of another school is not found", async () => {
    const db = setup({ "next_year_lists.select": { data: null, error: null }, "class_levels.select": { data: null, error: null } });
    expect(await saveNextYearList("sunrise", LIST)).toEqual({ ok: false, error: w.notAllowed });
    expect(await setNextYearPlaces("sunrise", { listId: LIST, studentIds: [ISHAAN], outcome: "leaves" })).toEqual({ ok: false, error: w.notAllowed });
    expect(await startNextYearList("sunrise", { classId: FOUR, yearId: YEAR })).toEqual({ ok: false, error: w.noSections });
    expect(db.calls.filter((c) => c.method === "rpc")).toEqual([]);
    for (const table of ["next_year_lists", "class_levels"]) {
      expect(db.callsFor(table)).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }));
    }
  });

  it("nothing chosen, a child or Section that is no id, and someone signed out send nothing", async () => {
    const db = setup();
    expect(await setNextYearPlaces("sunrise", { listId: LIST, studentIds: [], outcome: "leaves" })).toEqual({ ok: false, error: w.nothingChosen });
    expect(await setNextYearPlaces("sunrise", { listId: LIST, studentIds: ["x"], outcome: "leaves" })).toEqual({ ok: false, error: w.notOnList });
    expect(await setNextYearPlaces("sunrise", { listId: LIST, studentIds: [ISHAAN], outcome: "placed", toSectionId: "" })).toEqual({ ok: false, error: w.wrongSection });
    expect(db.calls.filter((c) => c.method === "rpc")).toEqual([]);
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "sign_in" });
    expect(await saveNextYearList("sunrise", LIST)).toEqual({ ok: false, error: w.signIn });
  });

  it("a list whose places are made says so, and a failure it does not know asks for another try", async () => {
    setup({ "rpc.save_next_year_list": { data: null, error: { code: "23514", hint: "next_year_list_done" } } });
    expect(await saveNextYearList("sunrise", LIST)).toEqual({ ok: false, error: w.done });
    setup({ "rpc.open_next_year_list": { data: null, error: { code: "XX000" } } });
    expect(await startNextYearList("sunrise", { classId: FOUR, yearId: YEAR })).toEqual({ ok: false, error: w.tryAgain });
  });
});
