import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * The cover actions with Supabase mocked: the checks that come before the
 * database, what each sends to report_absence(), withdraw_absence(),
 * confirm_cover() and cancel_cover(), and how a refusal is put into words.
 * The rules themselves are the database's (migration 20261115060000) and are
 * tested in the RLS suite.
 */

const { mockStaffForAction, mockRevalidatePath } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

import { cancelCover, confirmCovers, reportAbsence, reportMyAbsence, withdrawAbsence } from "./cover";

const SCHOOL = "11111111-1111-4111-8111-111111111111";
const SHARMA = "22222222-2222-4222-8222-222222222222";
const MEHTA = "33333333-3333-4333-8333-333333333333";
const P2 = "44444444-4444-4444-8444-444444444444";
const LESSON = "55555555-5555-4555-8555-555555555555";
const KEY = "66666666-6666-4666-8666-666666666666";

function setup(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "u1" }, responses });
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: SHARMA, role: "teacher" } });
  return supabase;
}

const DAY = { staffId: SHARMA, startsOn: "2026-11-17", endsOn: "2026-11-17", periodIds: null, reason: null, key: KEY };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("reportAbsence", () => {
  it("checks the form before asking anyone", async () => {
    setup();
    expect(await reportAbsence("sunrise", { ...DAY, staffId: "" })).toEqual({ ok: false, error: "Choose the teacher who is away." });
    expect(await reportAbsence("sunrise", { ...DAY, endsOn: "2026-11-16" })).toEqual({ ok: false, error: "Choose the day, or the first and last days." });
    expect(await reportAbsence("sunrise", { ...DAY, periodIds: [] })).toEqual({ ok: false, error: "Choose at least one period." });
    expect(await reportAbsence("sunrise", { ...DAY, endsOn: "2026-11-18", periodIds: [P2] })).toMatchObject({ ok: false });
    expect(await reportAbsence("sunrise", { ...DAY, reason: "fever" })).toMatchObject({ ok: false });
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });

  it("sends the absence to report_absence() for the school in the address, then redraws", async () => {
    const supabase = setup({ "rpc.report_absence": { data: "abs-1" } });
    expect(await reportAbsence("sunrise", { ...DAY, periodIds: [P2], reason: "unwell" })).toEqual({ ok: true, absenceId: "abs-1" });
    expect(supabase.callsFor("rpc.report_absence")[0]!.args[0]).toEqual({
      p_school: SCHOOL,
      p_staff: SHARMA,
      p_starts: "2026-11-17",
      p_ends: "2026-11-17",
      p_periods: [P2],
      p_reason: "unwell",
      p_key: KEY,
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("puts the database's refusal into words", async () => {
    setup({ "rpc.report_absence": { error: { code: "23514", hint: "absence_already" } } });
    expect(await reportAbsence("sunrise", DAY)).toEqual({ ok: false, error: "Already marked away for some of those days or periods." });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("asks the person to sign in again when the session has gone", async () => {
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "sign_in" });
    expect(await reportAbsence("sunrise", DAY)).toEqual({ ok: false, error: "Sign in again to do this." });
  });
});

describe("reportMyAbsence", () => {
  it("is always the signed-in person's own absence, whatever the input holds, and gives its id back", async () => {
    const supabase = setup({ "rpc.report_absence": { data: "abs-2" } });
    // A staff id slipped in beside the input is not who is away.
    expect(await reportMyAbsence("sunrise", { ...DAY, staffId: MEHTA } as never)).toEqual({ ok: true, absenceId: "abs-2" });
    expect(supabase.callsFor("rpc.report_absence")[0]!.args[0]).toMatchObject({ p_school: SCHOOL, p_staff: SHARMA, p_key: KEY });
  });

  it("checks the days and the key before asking anyone, and words a refusal as the form does", async () => {
    setup({ "rpc.report_absence": { error: { code: "23514", hint: "absence_when" } } });
    expect(await reportMyAbsence("sunrise", { ...DAY, endsOn: "2026-11-16" })).toEqual({ ok: false, error: "Choose the day, or the first and last days." });
    expect(await reportMyAbsence("sunrise", { ...DAY, key: "card" })).toMatchObject({ ok: false });
    expect(mockStaffForAction).not.toHaveBeenCalled();
    expect(await reportMyAbsence("sunrise", DAY)).toEqual({ ok: false, error: "Choose today or a day in the next 14 days. An absence lasts at most 31 days." });
  });
});

describe("withdrawAbsence", () => {
  it("takes the absence back, or says cover is arranged", async () => {
    const supabase = setup();
    expect(await withdrawAbsence("sunrise", KEY)).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.withdraw_absence")[0]!.args[0]).toEqual({ p_absence: KEY });
    setup({ "rpc.withdraw_absence": { error: { code: "23514", hint: "absence_has_cover" } } });
    expect(await withdrawAbsence("sunrise", KEY)).toEqual({ ok: false, error: "Cover is arranged, so ask whoever arranged it to undo it." });
  });
});

describe("confirmCovers", () => {
  const ITEM = { lessonId: LESSON, onDate: "2026-11-17", kind: "substitute" as const, staffId: MEHTA };

  it("needs something chosen, and refuses a malformed item before asking anyone", async () => {
    setup();
    expect(await confirmCovers("sunrise", [])).toEqual({ ok: false, error: "Choose someone for a period to confirm a cover." });
    expect(await confirmCovers("sunrise", [{ ...ITEM, kind: "teach" as never }])).toMatchObject({ ok: false });
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });

  it("sends the day's covers in one confirm_cover() call", async () => {
    const supabase = setup({ "rpc.confirm_cover": { data: ["sub-1"] } });
    expect(await confirmCovers("sunrise", [ITEM])).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.confirm_cover")[0]!.args[0]).toEqual({
      p_school: SCHOOL,
      p_items: [{ lesson: LESSON, on_date: "2026-11-17", kind: "substitute", staff: MEHTA }],
    });
  });

  it("says someone is busy, or that two saves met, in plain words", async () => {
    setup({ "rpc.confirm_cover": { error: { code: "23514", hint: "cover_staff_busy" } } });
    expect(await confirmCovers("sunrise", [ITEM])).toEqual({ ok: false, error: "Someone you chose already teaches or covers another class in that period." });
    setup({ "rpc.confirm_cover": { error: { code: "40P01", message: "deadlock detected" } } });
    expect(await confirmCovers("sunrise", [ITEM])).toEqual({ ok: false, error: "Someone changed the timetable at that moment. Press Confirm again." });
  });
});

describe("cancelCover", () => {
  it("calls one cover off, or says its period is over", async () => {
    const supabase = setup();
    expect(await cancelCover("sunrise", KEY)).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.cancel_cover")[0]!.args[0]).toEqual({ p_substitution: KEY });
    setup({ "rpc.cancel_cover": { error: { code: "23514", hint: "cover_past" } } });
    expect(await cancelCover("sunrise", KEY)).toEqual({ ok: false, error: "That period is already over." });
  });
});
