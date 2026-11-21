import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * Answering a card Rahat raised (docs/recheck.md) with Supabase mocked: the
 * checks before the database, what is sent to answer_recheck(), and how its
 * refusals read. The rules are the database's (migration 20261121150000) and
 * are tested in the RLS suite.
 */

const { mockStaffForAction, mockRevalidatePath } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

import { answerRecheck } from "./recheck";

const SCHOOL = "11111111-1111-4111-8111-111111111111";
const CARD = "66666666-6666-4666-8666-666666666666";

function setup(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "u1" }, responses });
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "s1", role: "teacher" } });
  return supabase;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("answerRecheck", () => {
  it("asks nobody for a card or an answer no page sends", async () => {
    setup();
    expect(await answerRecheck("sunrise", "not-a-card", "call_off")).toEqual({ ok: false, error: "This page is out of date. Reload it and try again." });
    expect(await answerRecheck("sunrise", CARD, "delete" as "keep")).toMatchObject({ ok: false });
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });

  it("sends the answer to answer_recheck() under the person's own sign-in, then redraws", async () => {
    const supabase = setup({ "rpc.answer_recheck": { data: null } });
    expect(await answerRecheck("sunrise", CARD, "call_off")).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.answer_recheck")[0]!.args[0]).toEqual({ p_card: CARD, p_choice: "call_off" });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("says why when the database refuses, in the Cover page's words", async () => {
    setup({ "rpc.answer_recheck": { error: { code: "23514", hint: "recheck_closed" } } });
    expect(await answerRecheck("sunrise", CARD, "put_back")).toEqual({
      ok: false,
      error: "This was settled already, or the calendar changed again. Reload the page to see where things stand.",
    });
    setup({ "rpc.answer_recheck": { error: { code: "42501", hint: "cover_not_yours" } } });
    expect(await answerRecheck("sunrise", CARD, "keep")).toEqual({ ok: false, error: "You don't arrange substitutions for this class." });
    setup({ "rpc.answer_recheck": { error: { code: "23514", hint: "cover_past" } } });
    expect(await answerRecheck("sunrise", CARD, "call_off")).toEqual({ ok: false, error: "That period is already over." });
    setup({ "rpc.answer_recheck": { error: { code: "23514", hint: "cover_staff_busy" } } });
    expect(await answerRecheck("sunrise", CARD, "put_back")).toEqual({ ok: false, error: "Someone you chose already teaches or substitutes in another class in that period." });
    setup({ "rpc.answer_recheck": { error: { code: "23514", hint: "recheck_unknown" } } });
    expect(await answerRecheck("sunrise", CARD, "keep")).toEqual({ ok: false, error: "This page is out of date. Reload it and try again." });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("asks a signed-out person to sign in again", async () => {
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "sign_in" });
    expect(await answerRecheck("sunrise", CARD, "keep")).toEqual({ ok: false, error: "Sign in again to do this." });
  });
});
