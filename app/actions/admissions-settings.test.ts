import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultKind } from "@/lib/permissions/catalogue";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * Admissions settings, with Supabase and "who is asking" mocked. The
 * database's own rules (the admin and "admit children" write; each Class's
 * state) are proven in the tenant-isolation suite; here: who may, the checks
 * that come first, what is written, and the refusals in words.
 */

const { mockStaffForAction, mockRevalidatePath, mockRecordEvent } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockRecordEvent: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/events", () => ({ recordEvent: mockRecordEvent }));

import { fillDelhiAges, removeAgeRule, saveAgeRule, saveClassSettings, saveSessionSettings } from "./admissions-settings";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const SESSION = id(2);
const CLASS = id(3);

function setup(responses: MockResponses = {}, role = "office") {
  const supabase = createMockSupabase({ user: { id: "user-1" }, responses });
  mockStaffForAction.mockResolvedValue({
    ok: true,
    actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: id(9), role, fullName: "Omkar", codes: defaultKind(role)?.codes ?? [] },
  });
  return supabase;
}
const firstCall = (supabase: ReturnType<typeof setup>, table: string, method: string) =>
  supabase.callsFor(table).find((c) => c.method === method);

const classInput = { offered: true, waitingListOnly: false, transferOnly: false, seatsOffered: "", streams: "" };
const ageInput = { fromYears: "3", fromMonths: "", underYears: "4", underMonths: "", referenceDate: "2026-03-31", relaxationDays: "30" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("who may change admissions settings", () => {
  it("is the office (admit children) and the admin, nobody else", async () => {
    setup({}, "office");
    expect(await saveSessionSettings("sunrise", SESSION, { taking: true, note: "" })).toEqual({ ok: true });
    setup({}, "admin");
    expect(await saveSessionSettings("sunrise", SESSION, { taking: true, note: "" })).toEqual({ ok: true });
    const teacher = setup({}, "teacher");
    expect(await saveSessionSettings("sunrise", SESSION, { taking: true, note: "" })).toEqual({
      ok: false,
      error: "Only the admin and staff who admit children can change admissions settings.",
    });
    expect(teacher.calls).toHaveLength(0);
  });
});

describe("saveSessionSettings", () => {
  it("saves whether the session takes applications, with the note tidied, and records it", async () => {
    const supabase = setup();
    expect(await saveSessionSettings("sunrise", SESSION, { taking: true, note: "  Last day:  31 January " })).toEqual({ ok: true });
    const upsert = firstCall(supabase, "admission_session_settings", "upsert")!;
    expect(upsert.args[0]).toEqual({ school_id: SCHOOL, session_id: SESSION, taking_applications: true, note_for_parents: "Last day: 31 January" });
    expect(upsert.args[1]).toEqual({ onConflict: "school_id,session_id" });
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "admission_settings.session_saved", entityId: SESSION });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("refuses a note over 300 characters before asking who is asking", async () => {
    setup();
    expect(await saveSessionSettings("sunrise", SESSION, { taking: false, note: "x".repeat(301) })).toMatchObject({ field: "note" });
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });
});

describe("saveClassSettings", () => {
  it("saves a Class's choices, new seats and streams", async () => {
    const supabase = setup();
    expect(
      await saveClassSettings("sunrise", SESSION, CLASS, { ...classInput, waitingListOnly: true, seatsOffered: " 30 ", streams: "Science, Commerce , Humanities" }),
    ).toEqual({ ok: true });
    expect(firstCall(supabase, "admission_class_settings", "upsert")!.args[0]).toEqual({
      school_id: SCHOOL,
      session_id: SESSION,
      class_level_id: CLASS,
      offered: true,
      waiting_list_only: true,
      transfer_only: false,
      seats_offered: 30,
      streams: ["Science", "Commerce", "Humanities"],
    });
  });

  it("refuses seats that aren't a number from 0 to 999, and streams that don't fit", async () => {
    setup();
    expect(await saveClassSettings("sunrise", SESSION, CLASS, { ...classInput, seatsOffered: "1000" })).toMatchObject({ field: "seats" });
    expect(await saveClassSettings("sunrise", SESSION, CLASS, { ...classInput, seatsOffered: "2.5" })).toMatchObject({ field: "seats" });
    expect(await saveClassSettings("sunrise", SESSION, CLASS, { ...classInput, streams: "Science, Science" })).toMatchObject({ field: "streams" });
    expect(await saveClassSettings("sunrise", SESSION, CLASS, { ...classInput, streams: "x".repeat(41) })).toMatchObject({ field: "streams" });
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });

  it("puts the database's refusals into words", async () => {
    setup({ "admission_class_settings.upsert": { error: { code: "23503" } } });
    expect(await saveClassSettings("sunrise", SESSION, CLASS, classInput)).toEqual({
      ok: false,
      error: "That session or Class is no longer in your school. Reload the page.",
    });
    setup({ "admission_class_settings.upsert": { error: { code: "42501" } } });
    expect(await saveClassSettings("sunrise", SESSION, CLASS, classInput)).toMatchObject({ error: expect.stringMatching(/^Only the admin/) });
  });
});

describe("age rules", () => {
  it("saves an age rule in months from years and months as typed", async () => {
    const supabase = setup();
    expect(await saveAgeRule("sunrise", SESSION, CLASS, { ...ageInput, fromMonths: "6" })).toEqual({ ok: true });
    expect(firstCall(supabase, "admission_age_rules", "upsert")!.args[0]).toEqual({
      school_id: SCHOOL,
      session_id: SESSION,
      class_level_id: CLASS,
      reference_date: "2026-03-31",
      min_months: 42,
      max_months: 48,
      relaxation_days: 30,
    });
  });

  it("allows no upper age, and refuses ages that don't make sense", async () => {
    setup();
    expect(await saveAgeRule("sunrise", SESSION, CLASS, { ...ageInput, underYears: "" })).toEqual({ ok: true });
    expect(await saveAgeRule("sunrise", SESSION, CLASS, { ...ageInput, fromYears: "", fromMonths: "" })).toMatchObject({ field: "ageFrom" });
    expect(await saveAgeRule("sunrise", SESSION, CLASS, { ...ageInput, underYears: "3" })).toMatchObject({ field: "ageUnder" });
    expect(await saveAgeRule("sunrise", SESSION, CLASS, { ...ageInput, fromMonths: "12" })).toMatchObject({ field: "ageFrom" });
    expect(await saveAgeRule("sunrise", SESSION, CLASS, { ...ageInput, referenceDate: "31/03/2026" })).toMatchObject({ field: "referenceDate" });
    expect(await saveAgeRule("sunrise", SESSION, CLASS, { ...ageInput, relaxationDays: "400" })).toMatchObject({ field: "relaxation" });
  });

  it("removes an age rule of this school's session and Class", async () => {
    const supabase = setup();
    expect(await removeAgeRule("sunrise", SESSION, CLASS)).toEqual({ ok: true });
    const eqs = supabase.callsFor("admission_age_rules").filter((c) => c.method === "eq").map((c) => c.args);
    expect(eqs).toEqual([["school_id", SCHOOL], ["session_id", SESSION], ["class_level_id", CLASS]]);
  });

  it("fills in Delhi's 2026-27 ages for the Classes the school names", async () => {
    const supabase = setup();
    expect(await fillDelhiAges("sunrise", SESSION, { nurseryId: id(4), kgId: "", classOneId: id(6), referenceDate: "2026-03-31" })).toEqual({ ok: true });
    expect(firstCall(supabase, "admission_age_rules", "upsert")!.args[0]).toEqual([
      { school_id: SCHOOL, session_id: SESSION, class_level_id: id(4), reference_date: "2026-03-31", min_months: 36, max_months: 48, relaxation_days: 30 },
      { school_id: SCHOOL, session_id: SESSION, class_level_id: id(6), reference_date: "2026-03-31", min_months: 60, max_months: 72, relaxation_days: 30 },
    ]);
    expect(await fillDelhiAges("sunrise", SESSION, { nurseryId: "", kgId: "", classOneId: "", referenceDate: "2026-03-31" })).toMatchObject({ field: "delhi" });
    expect(await fillDelhiAges("sunrise", SESSION, { nurseryId: id(4), kgId: id(4), classOneId: "", referenceDate: "2026-03-31" })).toMatchObject({ field: "delhi" });
  });
});
