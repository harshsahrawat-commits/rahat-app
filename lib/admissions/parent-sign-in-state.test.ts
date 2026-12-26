import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";

/**
 * A parent's sign-in state as the office's pages read it: an answer counts
 * only for the sign-in that gave it, as the database's own reads do
 * (is_guardian_of, migration 20260806120000), and the address shown is the
 * sign-in's own.
 */

const { mockCreateAdminClient, mockGetUserById } = vi.hoisted(() => ({ mockCreateAdminClient: vi.fn(), mockGetUserById: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: mockCreateAdminClient }));

import { readParentsOnRecord, readTakenBackSignIn, signInState } from "./parent-sign-in-state";

const NOW = "2026-10-06T03:40:00.000Z";
const blank = { confirmed_at: null, confirmed_by: null, denied_at: null, denied_by: null };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockGetUserById.mockImplementation(async (id: string) => ({
    data: { user: { id, email: `${id}@sign-in.test`, created_at: "2026-07-05T04:00:00Z", last_sign_in_at: null } },
    error: null,
  }));
  mockCreateAdminClient.mockReturnValue({ auth: { admin: { getUserById: mockGetUserById } } });
});

describe("a sign-in's state for one child", () => {
  it("is nothing without a sign-in, whatever the link says", () => {
    expect(signInState(null, { ...blank, confirmed_at: NOW, confirmed_by: "u1" })).toEqual({ state: "none", at: null });
  });

  it("counts a yes or a no only when this sign-in gave it", () => {
    expect(signInState("u1", { ...blank, confirmed_at: NOW, confirmed_by: "u1" })).toEqual({ state: "confirmed", at: NOW });
    expect(signInState("u1", { ...blank, denied_at: NOW, denied_by: "u1" })).toEqual({ state: "denied", at: NOW });
    // The old sign-in's answers, after the office corrected the email or moved it: the new one is asked again.
    expect(signInState("u2", { ...blank, confirmed_at: NOW, confirmed_by: "u1" })).toEqual({ state: "pending", at: null });
    expect(signInState("u2", { ...blank, denied_at: NOW, denied_by: "u1" })).toEqual({ state: "pending", at: null });
    expect(signInState("u1", blank)).toEqual({ state: "pending", at: null });
    expect(signInState("u1", null)).toEqual({ state: "pending", at: null });
  });

  it("lets a no win over a yes from the same sign-in, as the database does", () => {
    expect(signInState("u1", { confirmed_at: NOW, confirmed_by: "u1", denied_at: NOW, denied_by: "u1" }).state).toBe("denied");
  });
});

describe("the parents on a child's record", () => {
  it("lists each parent the main contact first, with whether they sign in, the sign-in's own address and their answer", async () => {
    const supabase = createMockSupabase({
      user: { id: "office" },
      responses: {
        "student_guardians.select": {
          data: [
            { guardian_id: "g-father", relation: "father", is_primary_contact: false, ...blank },
            { guardian_id: "g-mother", relation: "mother", is_primary_contact: true, ...blank, confirmed_at: NOW, confirmed_by: "u-mother" },
            { guardian_id: "g-gone", relation: "guardian", is_primary_contact: false, ...blank },
          ],
        },
        "guardians.select": {
          data: [
            { id: "g-father", full_name: "Vikram Test", email: "vikram@example.test", user_id: null },
            { id: "g-mother", full_name: "Pooja Parent Test", email: "old@example.test", user_id: "u-mother" },
          ],
        },
      },
    });
    const parents = await readParentsOnRecord(supabase as never, "school", "child");
    expect(parents).toEqual([
      {
        guardianId: "g-mother",
        name: "Pooja Parent Test",
        relation: "mother",
        email: "old@example.test",
        isPrimary: true,
        signsIn: true,
        signInEmail: "u-mother@sign-in.test",
        signInMadeAt: "2026-07-05T04:00:00Z",
        signInUsedAt: null,
        state: "confirmed",
        at: NOW,
      },
      {
        guardianId: "g-father",
        name: "Vikram Test",
        relation: "father",
        email: "vikram@example.test",
        isPrimary: false,
        signsIn: false,
        signInEmail: null,
        signInMadeAt: null,
        signInUsedAt: null,
        state: "none",
        at: null,
      },
    ]);
    // Only the sign-in that exists is read, and its id stays on the server.
    expect(mockGetUserById).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(parents)).not.toContain('"u-mother"');
  });

  it("still lists a parent whose sign-in's address can't be read", async () => {
    mockGetUserById.mockResolvedValue({ data: { user: null }, error: { message: "unavailable" } });
    const supabase = createMockSupabase({
      user: { id: "office" },
      responses: {
        "student_guardians.select": { data: [{ guardian_id: "g-mother", relation: "mother", is_primary_contact: true, ...blank }] },
        "guardians.select": { data: [{ id: "g-mother", full_name: "Pooja Parent Test", email: "pooja@example.test", user_id: "u-mother" }] },
      },
    });
    expect(await readParentsOnRecord(supabase as never, "school", "child")).toMatchObject([{ signsIn: true, signInEmail: null, state: "pending" }]);
  });

  it("throws when a read fails, so the page says it couldn't load rather than that nobody signs in", async () => {
    const supabase = createMockSupabase({
      user: { id: "office" },
      responses: { "student_guardians.select": { error: { code: "08006", message: "connection lost" } } },
    });
    await expect(readParentsOnRecord(supabase as never, "school", "child")).rejects.toThrow();
  });
});

describe("the record an application's admission was taken back from, when a sign-in is left on it (#906)", () => {
  const steps = [{ created_at: NOW, note: "Admission entered in error", from_status: "accepted" }];
  /** The mother's link to the record, with her sign-in or without it, and her other children. */
  const school = (userId: string | null, others: unknown[]) =>
    createMockSupabase({
      user: { id: "office" },
      responses: {
        "student_admissions.select": { data: [{ student_id: "taken-back", entered_in_error_at: NOW }] },
        "student_guardians.select": (chain) => ({
          data: chain.some((c) => c.method === "neq") ? others : [{ guardian_id: "g-mother", relation: "mother", is_primary_contact: true, ...blank }],
        }),
        "guardians.select": { data: [{ id: "g-mother", full_name: "Sunita Mehta", email: "sunita@example.test", user_id: userId }] },
        "enrollments.select": { data: [] },
      },
    });
  const read = (db: ReturnType<typeof school>) => readTakenBackSignIn(db as never, { schoolId: "school", steps });
  const son = { guardian_id: "g-mother", student_id: "kabir", students: { full_name: "Kabir Mehta", archived_at: null } };

  it("is named for a mother with no other child at the school", async () => {
    await expect(read(school("u-mother", []))).resolves.toBe("taken-back");
  });

  it("is not named for a mother whose son is at the school, whose pages taking her sign-in away would close", async () => {
    await expect(read(school("u-mother", [son]))).resolves.toBeNull();
  });

  it("is not named once her sign-in is taken away", async () => {
    await expect(read(school(null, []))).resolves.toBeNull();
  });
});
