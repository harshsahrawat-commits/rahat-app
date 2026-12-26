import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * Clearing an item from "For your information", with the staff check and the
 * database mocked: what is checked first, what is written, and the refusals
 * in words. That each person reads and writes only their own clears, at a
 * school they belong to, is proven in the tenant-isolation suite.
 */

const { mockStaffForAction, mockRevalidatePath } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

import { CLEAR_ALL_MAX } from "@/lib/waiting/clear-all";
import { clearItem, clearItems } from "./cleared-items";

const SCHOOL = "00000000-0000-4000-8000-000000000001";
const KEY = "new-child:00000000-0000-4000-8000-000000000007:joined:2026-10-06";

function asStaff(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "u" }, responses });
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "st", role: "teacher", codes: [] } });
  return supabase;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("clearing an item", () => {
  it("records the clear for the person at the school in the address, and redraws the pages", async () => {
    const supabase = asStaff();
    expect(await clearItem("sunrise", KEY)).toEqual({ ok: true });
    expect(mockStaffForAction).toHaveBeenCalledWith("sunrise");
    expect(supabase.callsFor("cleared_items")).toContainEqual(
      expect.objectContaining({ method: "insert", args: [{ school_id: SCHOOL, item_key: KEY }] }),
    );
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("is no error when the item was already cleared", async () => {
    asStaff({ "cleared_items.insert": { error: { code: "23505", message: "duplicate key" } } });
    expect(await clearItem("sunrise", KEY)).toEqual({ ok: true });
  });

  it("refuses a key the table would not take before asking who is asking", async () => {
    for (const key of ["", "has a space", "x".repeat(201), 7 as unknown as string]) {
      expect(await clearItem("sunrise", key)).toEqual({ ok: false, error: "Couldn't clear that item. Reload the page and try again." });
    }
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });

  it("says why when the person is signed out, not staff there, or the database refuses or fails", async () => {
    mockStaffForAction.mockResolvedValueOnce({ ok: false, refusal: "sign_in" });
    expect(await clearItem("sunrise", KEY)).toMatchObject({ ok: false, error: "Your sign-in has ended. Sign in again, then clear it." });
    mockStaffForAction.mockResolvedValueOnce({ ok: false, refusal: "not_staff" });
    expect(await clearItem("sunrise", KEY)).toMatchObject({ ok: false, error: "This isn't a school you work at." });

    asStaff({ "cleared_items.insert": { error: { code: "42501", message: "row-level security" } } });
    expect(await clearItem("sunrise", KEY)).toMatchObject({ ok: false, error: "This isn't a school you work at." });
    asStaff({ "cleared_items.insert": { error: { code: "08006", message: "connection failure" } } });
    expect(await clearItem("sunrise", KEY)).toMatchObject({ ok: false, error: "Couldn't reach Rahat just now. Try again." });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });
});

describe("Clear all", () => {
  it("records every one for the person at the school in the address, in one write that passes over what was already cleared", async () => {
    const supabase = asStaff();
    expect(await clearItems("sunrise", [KEY, "school-news:one"])).toEqual({ ok: true });
    expect(supabase.callsFor("cleared_items")).toEqual([
      {
        table: "cleared_items",
        method: "upsert",
        args: [
          [
            { school_id: SCHOOL, item_key: KEY },
            { school_id: SCHOOL, item_key: "school-news:one" },
          ],
          { onConflict: "user_id,school_id,item_key", ignoreDuplicates: true },
        ],
      },
    ]);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("clears none when one key could not be right, or there are none or too many", async () => {
    for (const keys of [[], [KEY, "has a space"], Array.from({ length: CLEAR_ALL_MAX + 1 }, () => KEY), KEY as unknown as string[]]) {
      expect(await clearItems("sunrise", keys)).toEqual({ ok: false, error: "Couldn't clear them. Reload the page and try again." });
    }
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });

  it("says why when the person is signed out, not staff there, or the database refuses or fails", async () => {
    mockStaffForAction.mockResolvedValueOnce({ ok: false, refusal: "sign_in" });
    expect(await clearItems("sunrise", [KEY])).toMatchObject({ ok: false, error: "Your sign-in has ended. Sign in again, then clear it." });
    asStaff({ "cleared_items.upsert": { error: { code: "42501", message: "row-level security" } } });
    expect(await clearItems("sunrise", [KEY])).toMatchObject({ ok: false, error: "This isn't a school you work at." });
    asStaff({ "cleared_items.upsert": { error: { code: "08006", message: "connection failure" } } });
    expect(await clearItems("sunrise", [KEY])).toMatchObject({ ok: false, error: "Couldn't reach Rahat just now. Try again." });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });
});
