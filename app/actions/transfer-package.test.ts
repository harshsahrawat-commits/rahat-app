import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { TRANSFER_WORDS } from "@/lib/leaving/transfer-package";

/**
 * "Marked in UDISE+" on a leaving child's school transfer package (L8b), as
 * a server action with Supabase and "who is asking" mocked. Who may mark,
 * and that the leaving must be recorded, is the database's
 * (mark_udise_released(), migration 20261202120000, the tenant-isolation
 * suite); this checks the action asks it as the person and says its
 * refusals in words.
 */

const { mockStaffForAction, mockRevalidatePath } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

import { markUdiseReleased } from "./transfer-package";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const CHILD = id(2);
const w = TRANSFER_WORDS.udise.errors;

function setup(responses: MockResponses = {}, codes: string[] = ["pupils.admit"]) {
  const supabase = createMockSupabase({ user: { id: id(3) }, responses });
  mockStaffForAction.mockResolvedValue({
    ok: true,
    actor: { supabase, schoolId: SCHOOL, slug: "ngps", staffId: id(7), role: "office", fullName: "Meena Clerk", codes },
  });
  return supabase;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("the office marks Aarav released in UDISE+ from his school transfer package", () => {
  it("records the mark as the person for the school in the address, and refreshes his page and Waiting for you", async () => {
    const db = setup({ "rpc.mark_udise_released": { data: id(9), error: null } });
    expect(await markUdiseReleased("ngps", CHILD)).toEqual({ ok: true });
    expect(db.calls.filter((c) => c.method === "rpc").map((c) => [c.table, c.args[0]])).toEqual([
      ["rpc.mark_udise_released", { p_school: SCHOOL, p_student: CHILD }],
    ]);
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/ngps/students/${CHILD}`);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/ngps");
  });

  it("is only for whoever records a child leaving (the office, and the admin, who holds it)", async () => {
    const db = setup({}, ["pupils.details"]);
    expect(await markUdiseReleased("ngps", CHILD)).toEqual({ ok: false, error: w.notAllowed });
    expect(db.calls.filter((c) => c.method === "rpc")).toEqual([]);
  });

  it("before his leaving is recorded, says to record it first", async () => {
    setup({ "rpc.mark_udise_released": { data: null, error: { code: "23514", hint: "transfer_not_recorded", message: "x" } } });
    expect(await markUdiseReleased("ngps", CHILD)).toEqual({ ok: false, error: w.notRecorded });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("an address that names no child sends nothing", async () => {
    const db = setup();
    expect(await markUdiseReleased("ngps", "not-a-child")).toEqual({ ok: false, error: w.notRecorded });
    expect(db.calls.filter((c) => c.method === "rpc")).toEqual([]);
  });
});
