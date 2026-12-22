import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * Abilities for one person, with Supabase and the admin gate mocked. The
 * table's own rules (only the admin writes, never the admin or someone who
 * cannot sign in, this school's Classes and Sections, an end date set once)
 * are proven in the RLS suite; here: the checks that come first, what is
 * written, the ledger, and the words for each refusal.
 */

const { mockGateAdmin, mockRevalidatePath, mockRecordEvent } = vi.hoisted(() => ({
  mockGateAdmin: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockRecordEvent: vi.fn(),
}));
vi.mock("@/app/[school]/admin/action-gate", () => ({ gateAdmin: mockGateAdmin }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/events", () => ({ recordEvent: mockRecordEvent }));

import { endAbility, recordAbility } from "./setup-abilities";

const SCHOOL = "school-1";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const PERSON = id(1);
const CLASS_IV = id(2);
const SECTION = id(3);
const ROW = id(4);

function setup(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "admin-user" }, responses });
  mockGateAdmin.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "staff-admin" } });
  return supabase;
}
function callsOf(supabase: ReturnType<typeof setup>, table: string, method: string): CallRecord[] {
  return supabase.callsFor(table).filter((c) => c.method === method);
}
const health = { staffId: PERSON, code: "health.manage", given: true, scope: "school" as const, from: "2026-10-03" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("recordAbility", () => {
  it("checks the form before asking anything: a real, non-admin ability, and where it applies", async () => {
    setup();
    expect(await recordAbility("sunrise", { ...health, code: "setup.manage" })).toMatchObject({ ok: false, field: "codes" });
    // A feature not built is not an ability (fees.manage became one once payments were built, docs/fees.md part 4,
    // and transport.manage once the Transport pages were, docs/transport.md part 2).
    expect(await recordAbility("sunrise", { ...health, code: "library.manage" })).toMatchObject({ ok: false, field: "codes" });
    expect(await recordAbility("sunrise", { ...health, scope: "classes", classLevelIds: [] })).toMatchObject({ ok: false, field: "classLevel" });
    expect(await recordAbility("sunrise", { ...health, scope: "section", sectionId: null })).toMatchObject({ ok: false, field: "section" });
    expect(await recordAbility("sunrise", { ...health, from: "3/10/2026" })).toMatchObject({ ok: false, field: "from" });
    // Salaries are the whole school's or no one's.
    const pay = { ...health, code: "pay.manage" };
    expect(await recordAbility("sunrise", { ...pay, scope: "section", sectionId: SECTION })).toEqual({
      ok: false,
      error: "This ability is for the whole school, never some of it.",
      field: "classLevel",
    });
    expect(await recordAbility("sunrise", { ...pay, given: false, scope: "classes", classLevelIds: [CLASS_IV] })).toMatchObject({
      ok: false,
      field: "classLevel",
    });
    expect(mockGateAdmin).not.toHaveBeenCalled();
  });

  it("writes a given or taken ability with only the scope's own column, and records it", async () => {
    const supabase = setup({ "staff_abilities.insert": { data: { id: ROW } } });
    expect(await recordAbility("sunrise", { ...health, scope: "classes", classLevelIds: [CLASS_IV, CLASS_IV], sectionId: SECTION })).toEqual({
      ok: true,
      id: ROW,
    });
    expect(callsOf(supabase, "staff_abilities", "insert")[0]!.args[0]).toEqual({
      school_id: SCHOOL,
      staff_id: PERSON,
      code: "health.manage",
      given: true,
      scope: "classes",
      class_level_ids: [CLASS_IV],
      section_id: null,
      valid_from: "2026-10-03",
    });
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "staff_ability.given" });

    const taken = setup({ "staff_abilities.insert": { data: { id: ROW } } });
    await recordAbility("sunrise", { ...health, given: false, scope: "section", sectionId: SECTION });
    expect(callsOf(taken, "staff_abilities", "insert")[0]!.args[0]).toMatchObject({ given: false, class_level_ids: null, section_id: SECTION });
    expect(mockRecordEvent.mock.calls.at(-1)![1]).toMatchObject({ action: "staff_ability.taken_away" });
  });

  it("puts the database's refusals into words", async () => {
    setup({ "staff_abilities.insert": { error: { code: "23514", hint: "ability_not_for_admin" } } });
    expect(await recordAbility("sunrise", health)).toEqual({
      ok: false,
      error: "The Admin's account does what the Admin kind gives; abilities are for other staff.",
      field: "staff",
    });
    setup({ "staff_abilities.insert": { error: { code: "23514", hint: "ability_no_sign_in" } } });
    expect(await recordAbility("sunrise", health)).toMatchObject({ ok: false, field: "staff" });
    setup({ "staff_abilities.insert": { error: { code: "23514", hint: "ability_class_unknown" } } });
    expect(await recordAbility("sunrise", { ...health, scope: "classes", classLevelIds: [CLASS_IV] })).toMatchObject({
      ok: false,
      field: "classLevel",
    });
  });
});

describe("endAbility", () => {
  it("ends an open ability on a day, and says when it has already ended", async () => {
    const supabase = setup({ "staff_abilities.update": { data: [{ id: ROW }] } });
    expect(await endAbility("sunrise", ROW, "2026-12-31")).toEqual({ ok: true, id: ROW });
    expect(callsOf(supabase, "staff_abilities", "update")[0]!.args[0]).toEqual({ valid_to: "2026-12-31" });
    setup({ "staff_abilities.update": { data: [] } });
    expect(await endAbility("sunrise", ROW, "2026-12-31")).toMatchObject({ ok: false });
    expect(await endAbility("sunrise", "nope", "2026-12-31")).toMatchObject({ ok: false });
  });
});
