import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";

/**
 * "Let Rahat work while I'm gone" from My details, with the sign-in mocked.
 * The database's part (on only from a live remembered device of the
 * school's staff, off from anywhere, off by itself with the last sign-in) is
 * proven in the RLS suite; here: who may ask, that turning on records this
 * device first, and each refusal in words.
 */

const { mockStaffForAction, mockNote, cookieJar } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockNote: vi.fn(),
  cookieJar: { marker: undefined as string | undefined },
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("@/lib/agent/away-sign-in", () => ({ noteRememberedDevice: mockNote }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => (cookieJar.marker ? { value: cookieJar.marker } : undefined) }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { revalidatePath } from "next/cache";
import { AWAY_SWITCH_COPY as COPY } from "@/lib/agent/away-switch";
import { setAwayMode } from "./away";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";

function staff(answer: { data?: unknown; error?: unknown }) {
  const supabase = createMockSupabase({ user: { id: "user-sharma" }, responses: { "rpc.rahat_set_away": answer } });
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "dev-school", staffId: "staff-sharma" } });
  return supabase;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  cookieJar.marker = "r.1762300000";
  mockNote.mockResolvedValue("recorded");
});

describe("setAwayMode", () => {
  it("turns it on through the person's own session, recording this device first", async () => {
    const supabase = staff({ data: "2026-11-05T06:00:00+00:00", error: null });
    expect(await setAwayMode({ school: "dev-school", on: true })).toEqual({ ok: true, on: true });
    expect(mockStaffForAction).toHaveBeenCalledWith("dev-school");
    expect(mockNote).toHaveBeenCalledWith(supabase, "r.1762300000", expect.any(Date));
    expect(supabase.callsFor("rpc.rahat_set_away")[0]!.args).toEqual([{ s: SCHOOL, p_on: true }]);
    expect(revalidatePath).toHaveBeenCalledWith("/dev-school/me");
  });

  it("turns it off from any device, without recording one", async () => {
    const supabase = staff({ data: null, error: null });
    expect(await setAwayMode({ school: "dev-school", on: false })).toEqual({ ok: true, on: false });
    expect(mockNote).not.toHaveBeenCalled();
    expect(supabase.callsFor("rpc.rahat_set_away")[0]!.args).toEqual([{ s: SCHOOL, p_on: false }]);
  });

  it("says why it was refused: not a remembered device, not on the staff, or something failed", async () => {
    staff({ data: null, error: { code: "23514", hint: "rahat_away_device", message: "device" } });
    expect(await setAwayMode({ school: "dev-school", on: true })).toEqual({ ok: false, error: COPY.needsDevice });
    staff({ data: null, error: { code: "42501", hint: "rahat_away_staff", message: "staff" } });
    expect(await setAwayMode({ school: "dev-school", on: true })).toEqual({ ok: false, error: COPY.notStaff });
    staff({ data: null, error: { code: "08006", message: "down" } });
    expect(await setAwayMode({ school: "dev-school", on: false })).toEqual({ ok: false, error: COPY.failed });

    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "not_staff" });
    expect(await setAwayMode({ school: "dev-school", on: true })).toEqual({ ok: false, error: COPY.notStaff });
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "sign_in" });
    expect(await setAwayMode({ school: "dev-school", on: true })).toEqual({ ok: false, error: COPY.failed });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("asks nobody for a request that names no school or no choice", async () => {
    expect(await setAwayMode({ school: "", on: true })).toEqual({ ok: false, error: COPY.failed });
    expect(await setAwayMode({ school: "dev-school", on: "yes" as never })).toEqual({ ok: false, error: COPY.failed });
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });
});
