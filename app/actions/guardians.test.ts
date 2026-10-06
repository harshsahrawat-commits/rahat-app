import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultKind } from "@/lib/permissions/catalogue";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * Taking a parent's sign-in off a guardian record, with Supabase and "who is
 * asking" mocked. The database's own rule on the column (only whoever admits
 * children, migration 20261005240000) is proven in the tenant-isolation
 * suite; here: the checks that come first, the compare-and-set against the
 * sign-in it read, the old answers cleared, what it never touches, and the
 * ledger line. The work is lib/admissions/parent-sign-in.ts.
 */

const { mockStaffForAction, mockRevalidatePath, mockRecordEvent, mockCreateAdminClient } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockRecordEvent: vi.fn(),
  mockCreateAdminClient: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/events", () => ({ recordEvent: mockRecordEvent }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: mockCreateAdminClient }));

import { unlinkParentAccount } from "./guardians";

const SCHOOL = "00000000-0000-4000-8000-000000000001";
const STAFF = "00000000-0000-4000-8000-000000000009";
const GUARDIAN = "00000000-0000-4000-8000-000000000002";
const AUTH_USER = "00000000-0000-4000-8000-000000000003";

/** A guardian on this school's register who holds a sign-in, and a clear that matches it. */
const linked = (over: MockResponses = {}): MockResponses => ({
  "guardians.select": { data: { id: GUARDIAN, user_id: AUTH_USER } },
  "guardians.update": { data: [{ id: GUARDIAN }] },
  ...over,
});

function setup(responses: MockResponses = linked(), role = "office") {
  const supabase = createMockSupabase({ user: { id: "user-1" }, responses });
  mockStaffForAction.mockResolvedValue({
    ok: true,
    actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: STAFF, role, fullName: "Omkar", codes: defaultKind(role)?.codes ?? [] },
  });
  return supabase;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("unlinkParentAccount: who may", () => {
  it("is for whoever holds 'admit children', in the school from the address (#239)", async () => {
    setup();
    expect(await unlinkParentAccount("sunrise", { guardianId: GUARDIAN })).toEqual({ ok: true, guardianId: GUARDIAN });
    expect(mockStaffForAction).toHaveBeenCalledWith("sunrise");
  });

  it("refuses a teacher, a counsellor and the principal, who don't admit children by default", async () => {
    for (const role of ["teacher", "counselor", "principal", "admin"]) {
      const supabase = setup(linked(), role);
      expect(await unlinkParentAccount("sunrise", { guardianId: GUARDIAN }), role).toEqual({
        ok: false,
        error: "Only staff who admit children can do this.",
      });
      expect(supabase.calls).toHaveLength(0);
    }
  });

  it("asks for a guardian first, and says plainly when the sign-in has ended or Rahat can't be reached", async () => {
    expect(await unlinkParentAccount("sunrise", { guardianId: "   " })).toEqual({ ok: false, error: "Pick a parent first." });
    expect(mockStaffForAction).not.toHaveBeenCalled();
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "sign_in" });
    expect(await unlinkParentAccount("sunrise", { guardianId: GUARDIAN })).toEqual({ ok: false, error: "Sign in again." });
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "try_again" });
    expect(await unlinkParentAccount("sunrise", { guardianId: GUARDIAN })).toEqual({
      ok: false,
      error: "Couldn't reach Rahat just now. Try again in a moment.",
    });
  });

  it("refuses a guardian that is not on this school's register, read through the person's own session", async () => {
    const supabase = setup(linked({ "guardians.select": { data: null } }));
    expect(await unlinkParentAccount("sunrise", { guardianId: GUARDIAN })).toEqual({ ok: false, error: "That parent is no longer on the register." });
    expect(supabase.callsFor("guardians").some((c) => c.method === "update")).toBe(false);
    const chain = supabase.callsFor("guardians");
    expect(chain).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }));
  });
});

describe("unlinkParentAccount: the write", () => {
  it("clears user_id and nothing else, as a compare-and-set scoped to the row and school, and records ids only", async () => {
    const supabase = setup();
    await unlinkParentAccount("sunrise", { guardianId: GUARDIAN });
    const chain = supabase.callsFor("guardians");
    const update = chain.findIndex((c) => c.method === "update");
    expect(chain[update]?.args[0]).toEqual({ user_id: null });
    const after = chain.slice(update);
    expect(after).toContainEqual(expect.objectContaining({ method: "eq", args: ["id", GUARDIAN] }));
    expect(after).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }));
    expect(after).toContainEqual(expect.objectContaining({ method: "eq", args: ["user_id", AUTH_USER] }));
    const event = mockRecordEvent.mock.calls[0]![1];
    expect(event).toMatchObject({ schoolId: SCHOOL, actorId: STAFF, entityType: "guardian", entityId: GUARDIAN, action: "guardian.account_unlinked" });
    expect(event.payload).toEqual({ guardian_id: GUARDIAN, unlinked_count: 1 });
    expect(JSON.stringify(event.payload)).not.toContain(AUTH_USER);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("never deletes the guardian row, and never reaches for the sign-in itself", async () => {
    const supabase = setup();
    await unlinkParentAccount("sunrise", { guardianId: GUARDIAN });
    expect(supabase.calls.some((c) => c.method === "delete")).toBe(false);
    expect(mockCreateAdminClient).not.toHaveBeenCalled();
  });

  it("clears the answers the old sign-in gave on the record's links, so the parent is asked again and shows on the record", async () => {
    const supabase = setup();
    await unlinkParentAccount("sunrise", { guardianId: GUARDIAN });
    const links = supabase.callsFor("student_guardians");
    const updates = links.filter((c) => c.method === "update").map((c) => c.args[0]);
    expect(updates).toEqual(expect.arrayContaining([{ confirmed_at: null, confirmed_by: null }, { denied_at: null, denied_by: null }]));
    expect(links).toContainEqual(expect.objectContaining({ method: "eq", args: ["guardian_id", GUARDIAN] }));
    expect(links).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }));
  });

  it("reports a guardian with no sign-in to remove calmly, never as a success", async () => {
    for (const responses of [
      linked({ "guardians.select": { data: { id: GUARDIAN, user_id: null } } }),
      linked({ "guardians.update": { data: [] } }),
      linked({ "guardians.update": { data: null } }),
    ]) {
      setup(responses);
      expect(await unlinkParentAccount("sunrise", { guardianId: GUARDIAN })).toEqual({ ok: false, error: "That parent doesn't have a sign-in to remove." });
    }
    expect(mockRecordEvent).not.toHaveBeenCalled();
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("says Rahat couldn't be reached when the read fails, rather than that the parent is gone", async () => {
    const supabase = setup(linked({ "guardians.select": { error: { code: "08006", message: "connection lost" } } }));
    expect(await unlinkParentAccount("sunrise", { guardianId: GUARDIAN })).toEqual({
      ok: false,
      error: "Couldn't reach Rahat just now. Try again in a moment.",
    });
    expect(supabase.callsFor("guardians").some((c) => c.method === "update")).toBe(false);
  });

  it("returns calm words on a write failure", async () => {
    setup(linked({ "guardians.update": { error: { code: "08006", message: "connection lost" } } }));
    expect(await unlinkParentAccount("sunrise", { guardianId: GUARDIAN })).toEqual({ ok: false, error: "Couldn't save. Try again in a moment." });
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });
});
