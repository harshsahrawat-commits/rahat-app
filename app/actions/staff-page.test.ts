import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * Deleting a Part B line on Mrs Sharma's page (teacher; Class teacher of
 * 8-B), with Supabase and "who is asking" mocked. Who may delete which line,
 * and that a deleted line never comes back, are the database's rules, proven
 * on a real database in supabase/rls.integration.test.ts; here: which function
 * is called with what, and the refusal in words.
 */

const { mockStaffForAction, mockRevalidatePath } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

import { deleteLearnedLine } from "./staff-page";

const LINE = "00000000-0000-4000-8000-000000000001";

function setup(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "user-1" }, responses });
  mockStaffForAction.mockResolvedValue({
    ok: true,
    actor: { supabase, schoolId: "school-1", slug: "sunrise", staffId: "sharma", role: "teacher", fullName: "Meena Sharma", codes: [] },
  });
  return supabase;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("deleting a Part B line", () => {
  it("Mrs Sharma deletes her line through the database's own rule, and her page is read again", async () => {
    const supabase = setup({ "rpc.staff_pattern_delete": { data: null, error: null } });
    expect(await deleteLearnedLine("sunrise", LINE)).toEqual({ ok: true });
    expect(supabase.calls).toContainEqual(expect.objectContaining({ table: "rpc.staff_pattern_delete", args: [{ p_pattern: LINE }] }));
    expect(mockRevalidatePath).toHaveBeenCalled();
  });

  it("A line the database refuses (not hers, or already gone) says it could not be deleted, and nothing is read again", async () => {
    setup({ "rpc.staff_pattern_delete": { data: null, error: { code: "42501", message: "only she", hint: "staff_pattern_not_hers" } } });
    expect(await deleteLearnedLine("sunrise", LINE)).toEqual({ ok: false, error: "That line could not be deleted. Try again." });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("Someone not signed in, or an address that is not a line's, deletes nothing", async () => {
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "sign_in" });
    expect((await deleteLearnedLine("sunrise", LINE)).ok).toBe(false);
    const supabase = setup();
    expect((await deleteLearnedLine("sunrise", "not-a-line")).ok).toBe(false);
    expect(supabase.calls.filter((c) => c.table.startsWith("rpc."))).toEqual([]);
  });
});
