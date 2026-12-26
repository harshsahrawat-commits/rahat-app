import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * Abilities for one person, with Supabase and the admin gate mocked. The
 * table's own rules (only the admin writes, never the admin or someone who
 * cannot sign in, this school's Classes and Sections, when a last day may move)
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

import { staffCopy } from "@/app/[school]/admin/staff/copy";
import { todayInIndia } from "@/lib/attendance/register";
import { DEFAULT_TERMS } from "@/lib/terms";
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

afterEach(() => {
  vi.useRealTimers();
});

describe("recordAbility", () => {
  it("checks the form before asking anything: a real, non-admin ability, and where it applies", async () => {
    setup();
    expect(await recordAbility("sunrise", { ...health, code: "setup.manage" })).toMatchObject({ ok: false, field: "codes" });
    // A feature not built is not an ability (fees.manage became one once payments were built, docs/fees.md part 4,
    // transport.manage once the Transport pages were, docs/transport.md part 2, and library.manage once the Library
    // page was, docs/library.md part 2).
    expect(await recordAbility("sunrise", { ...health, code: "documents.capture" })).toMatchObject({ ok: false, field: "codes" });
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

  // Harsh, 26 December 2026: everyone in the Office handles admissions and a child leaving, so taking it away there would
  // do nothing (my_abilities(), migration 20261226120000).
  describe("taking admitting children away from Mrs Gupta (office clerk)", () => {
    const admit = { staffId: PERSON, code: "pupils.admit", given: false, scope: "school" as const, from: "2026-12-26" };
    const place = (over: object = {}, staff: object = {}) => ({
      data: [
        {
          valid_from: "2026-06-01",
          valid_to: null,
          carries_access: true,
          departments: { name: "Office", built_in_key: "office", is_on: true },
          staff: { joined_on: null, left_on: null, ...staff },
          ...over,
        },
      ],
    });
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-26T04:30:00Z") });
    });
    const run = async (places: object, input: object = {}) => {
      const supabase = setup({ "department_members.select": places as never, "staff_abilities.insert": { data: { id: ROW } } });
      const result = await recordAbility("sunrise", { ...admit, ...input });
      return { supabase, result, written: callsOf(supabase, "staff_abilities", "insert").length };
    };

    it("is refused while she is in the Office that day, for the whole school or one Class, and says to end her place there", async () => {
      for (const input of [{}, { scope: "classes", classLevelIds: [CLASS_IV] }]) {
        const { supabase, result, written } = await run(place(), input);
        expect(result).toEqual({
          ok: false,
          error:
            "This person is in the Office, and everyone in the Office admits children and records a child leaving. To stop them, end their place in the Office on the Departments page. If their kind of account or an ability of their own gives it too, also take it away on their Staff page, from the day after their place ends.",
          field: "codes",
        });
        expect(written).toBe(0);
        // Her own places in this school's Office, nobody else's.
        const filters = callsOf(supabase, "department_members", "eq").map((c) => c.args);
        expect(filters).toEqual([["school_id", SCHOOL], ["staff_id", PERSON], ["departments.built_in_key", "office"]]);
      }
    });

    it("is refused from 1 December, before her place in the Office began on 10 December, since today, 26 December, it would do nothing", async () => {
      expect(await run(place({ valid_from: "2026-12-10" }), { from: "2026-12-01" })).toMatchObject({ result: { ok: false, field: "codes" }, written: 0 });
      // Her place ended yesterday: a take-away from an earlier day stops what her kind of account gives.
      expect(await run(place({ valid_to: "2026-12-25" }), { from: "2026-12-01" })).toMatchObject({ result: { ok: true }, written: 1 });
      // Her place ends on 31 December: the take-away begins the day after.
      expect(await run(place({ valid_to: "2026-12-31" }), { from: "2027-01-01" })).toMatchObject({ result: { ok: true }, written: 1 });
    });

    it("is recorded when she is not in the Office, or her place there has ended or not begun that day", async () => {
      for (const places of [{ data: [] }, place({ valid_to: "2026-12-25" }), place({ valid_from: "2026-12-27" }), place({}, { left_on: "2026-12-25" })]) {
        expect(await run(places)).toMatchObject({ result: { ok: true, id: ROW }, written: 1 });
      }
    });

    it("is not recorded when her places cannot be read, and giving it, or taking another ability away, asks nothing of the Office", async () => {
      expect(await run({ error: { message: "down" } })).toMatchObject({ result: { ok: false }, written: 0 });
      expect(await run(place(), { given: true })).toMatchObject({ result: { ok: true }, written: 1 });
      expect(await run(place(), { code: "health.see" })).toMatchObject({ result: { ok: true }, written: 1 });
    });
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
    // The page was open since before "Start 2027-28" (#1741).
    setup({ "staff_abilities.insert": { error: { code: "23514", hint: "ability_session_over" } } });
    expect(await recordAbility("sunrise", { ...health, code: "health.see", scope: "section", sectionId: SECTION })).toEqual({
      ok: false,
      error: "That Section's year is over. Reload the page and choose one of this year's.",
      field: "section",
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

  it("moves a last day that is still ahead earlier, and says so when the day chosen is not earlier (#1977)", async () => {
    const supabase = setup({ "staff_abilities.update": { data: [{ id: ROW }] } });
    expect(await endAbility("sunrise", ROW, "2099-01-10")).toEqual({ ok: true, id: ROW });
    expect(callsOf(supabase, "staff_abilities", "or")[0]!.args).toEqual(["valid_to.is.null,valid_to.gt.2099-01-10"]);
    setup({ "staff_abilities.update": { data: [] }, "staff_abilities.select": { data: { valid_to: "2099-01-31" } } });
    expect(await endAbility("sunrise", ROW, "2099-02-15")).toEqual({ ok: false, error: "It already ends on 31 January 2099. To end it sooner, choose an earlier day.", field: "endsOn" });
  });

  it("a Rahat card made while a permission had no last day does not move one set since", async () => {
    const supabase = setup({ "staff_abilities.update": { data: [] }, "staff_abilities.select": { data: { valid_to: "2099-01-31" } } });
    expect(await endAbility("sunrise", ROW, "2099-01-10", { onlyIfNoLastDay: true })).toEqual({ ok: false, error: "That ability has a last day now. Change it on their page under Staff." });
    expect(callsOf(supabase, "staff_abilities", "is").map((c) => c.args)).toEqual([["valid_to", null]]);
    expect(callsOf(supabase, "staff_abilities", "or")).toHaveLength(0);
  });

  it("does not ask for a later day of a permission already on its last one", async () => {
    setup({ "staff_abilities.update": { error: { code: "23514", hint: "ability_is_dated", message: "dated" } }, "staff_abilities.select": { data: { valid_to: todayInIndia() } } });
    expect(await endAbility("sunrise", ROW, "2020-01-01")).toEqual({ ok: false, error: "It already ends today.", field: "endsOn" });
  });

  it("asks for today or a later day when the database refuses an earlier one for a permission with a last day ahead", async () => {
    setup({ "staff_abilities.update": { error: { code: "23514", hint: "ability_is_dated", message: "dated" } }, "staff_abilities.select": { data: { valid_to: "2099-01-31" } } });
    expect(await endAbility("sunrise", ROW, "2020-01-01")).toEqual({ ok: false, error: "Choose today or a later day.", field: "endsOn" });
  });

  const dated = { error: { code: "23514", hint: "ability_is_dated", message: "dated" } };

  it("says a permission whose last day has passed has already ended", async () => {
    setup({ "staff_abilities.update": dated, "staff_abilities.select": { data: { valid_from: "2020-01-01", valid_to: "2020-02-01" } } });
    expect(await endAbility("sunrise", ROW, "2099-01-10")).toEqual({ ok: false, error: staffCopy(DEFAULT_TERMS).abilities.errors.alreadyEnded });
  });

  it("asks to try again when the permission cannot be read, and says it is no longer there only when it is gone", async () => {
    setup({ "staff_abilities.update": { data: [] }, "staff_abilities.select": { error: { message: "down" } } });
    const unread = await endAbility("sunrise", ROW, "2099-01-10");
    expect(unread).toMatchObject({ ok: false });
    expect(unread).not.toMatchObject({ error: staffCopy(DEFAULT_TERMS).errors.gone });
    expect(unread).not.toMatchObject({ error: staffCopy(DEFAULT_TERMS).abilities.errors.alreadyEnded });
    setup({ "staff_abilities.update": { data: [] }, "staff_abilities.select": { data: null } });
    expect(await endAbility("sunrise", ROW, "2099-01-10")).toEqual({ ok: false, error: staffCopy(DEFAULT_TERMS).errors.gone });
  });

  it("tells a Rahat card for a permission that now ends today that it already ends today", async () => {
    setup({ "staff_abilities.update": { data: [] }, "staff_abilities.select": { data: { valid_from: "2020-01-01", valid_to: todayInIndia() } } });
    expect(await endAbility("sunrise", ROW, "2099-01-10", { onlyIfNoLastDay: true })).toEqual({ ok: false, error: "It already ends today.", field: "endsOn" });
  });

  it("says a permission yet to begin cannot end before it started, never to choose a day it would refuse", async () => {
    setup({ "staff_abilities.update": dated, "staff_abilities.select": { data: { valid_from: "2099-01-10", valid_to: "2099-03-31" } } });
    expect(await endAbility("sunrise", ROW, "2020-01-01")).toEqual({ ok: false, error: "It cannot end before it started.", field: "endsOn" });
  });
});
