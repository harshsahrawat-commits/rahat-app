import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The "Rahat to families" switch's action with Supabase stood in for. Who may
 * press it, what it stops and the "Shouldn't have gone" stop are the
 * database's rules, proven on a real database in supabase/rls.integration.test.ts
 * ("The principal's switch"). Here: the sign-in gate comes first, the press
 * reaches the database as asked, the pages redraw, and each refusal reads in
 * words.
 */

const { mockStaffForAction, mockRevalidatePath } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

import { setDirectSending } from "./direct-sending";
import { DIRECT_SENDING_WORDS as W } from "@/lib/memory/direct-sending";

function signedIn(answer: { data: unknown; error: unknown }) {
  const rpc = vi.fn().mockResolvedValue(answer);
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase: { rpc }, schoolId: "school-1", staffId: "staff-principal", role: "principal" } });
  return rpc;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Mrs Kapoor (principal) presses Turn off or Turn on on her Home", () => {
  it("Turn off asks the database to switch Rahat's messages to families off for her school, and the pages redraw", async () => {
    const rpc = signedIn({ data: false, error: null });
    expect(await setDirectSending("dev-school", false)).toEqual({ ok: true });
    expect(mockStaffForAction).toHaveBeenCalledWith("dev-school");
    expect(rpc).toHaveBeenCalledWith("switch_direct_sending", { p_school: "school-1", p_on: false });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("Turn on after a 'Shouldn't have gone' mark is refused in words, and nothing redraws", async () => {
    signedIn({ data: null, error: { code: "23514", hint: "direct_sending_stopped" } });
    expect(await setDirectSending("dev-school", true)).toEqual({ ok: false, error: W.refused.stopped });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("Mr Tarun (teacher), who is not the principal or the admin, is told only they can switch it", async () => {
    signedIn({ data: null, error: { code: "42501", hint: "direct_sending_not_yours" } });
    expect(await setDirectSending("dev-school", false)).toEqual({ ok: false, error: W.refused.not_yours });
  });

  it("someone signed out is asked to sign in, and the database is never asked", async () => {
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "sign_in" });
    expect(await setDirectSending("dev-school", false)).toEqual({ ok: false, error: "Sign in again to change this." });
  });

  it("anything but on or off is refused before anyone is asked", async () => {
    expect(await setDirectSending("dev-school", "off" as never)).toEqual({ ok: false, error: W.refused.try_again });
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });
});
