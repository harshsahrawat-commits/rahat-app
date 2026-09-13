import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { completeOnboarding } from "./onboarding";
import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import {
  createMockSupabase,
  type MockSupabase,
} from "@/lib/test-utils/supabase-mock";

const mockedCreateClient = vi.mocked(createClient);
const mockedRevalidatePath = vi.mocked(revalidatePath);

function setupClient(supabase: MockSupabase) {
  mockedCreateClient.mockResolvedValue(supabase as never);
}

beforeEach(() => {
  mockedCreateClient.mockReset();
  mockedRevalidatePath.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("completeOnboarding", () => {
  it("returns 'Sign in again.' when no user", async () => {
    const supabase = createMockSupabase({ user: null });
    setupClient(supabase);

    const r = await completeOnboarding();

    expect(r).toEqual({ ok: false, error: "Sign in again." });
    expect(supabase.callsFor("staff")).toHaveLength(0);
    expect(mockedRevalidatePath).not.toHaveBeenCalled();
  });

  it("updates staff.onboarded_at scoped to the current user and school, only when null", async () => {
    const supabase = createMockSupabase({
      user: { id: "teacher-42" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "staff.update": { error: null },
      },
    });
    setupClient(supabase);

    const before = Date.now();
    const r = await completeOnboarding();
    const after = Date.now();

    expect(r).toEqual({ ok: true });

    const update = supabase
      .callsFor("staff")
      .find((c) => c.method === "update");
    const onboardedAt = (update?.args[0] as { onboarded_at: string })
      .onboarded_at;
    expect(typeof onboardedAt).toBe("string");
    const ts = Date.parse(onboardedAt);
    expect(ts).toBeGreaterThanOrEqual(before);
    expect(ts).toBeLessThanOrEqual(after);

    // Scoped to the authed user's staff row in the active school —
    // defense-in-depth alongside the RLS policy.
    const eqCalls = supabase
      .callsFor("staff")
      .filter((c) => c.method === "eq");
    expect(eqCalls.map((c) => c.args)).toContainEqual(["user_id", "teacher-42"]);
    expect(eqCalls.map((c) => c.args)).toContainEqual(["school_id", "school-1"]);

    // Only sets onboarded_at when it's still null — repeat calls don't
    // overwrite an earlier completion timestamp.
    const isCalls = supabase
      .callsFor("staff")
      .filter((c) => c.method === "is");
    expect(isCalls.map((c) => c.args)).toContainEqual(["onboarded_at", null]);

    // Dashboard depends on this revalidate to drop the tour.
    expect(mockedRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("returns generic save error and skips the revalidate when the DB errors", async () => {
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "staff.update": { error: { message: "rls violation" } },
      },
    });
    setupClient(supabase);

    const r = await completeOnboarding();

    expect(r).toEqual({
      ok: false,
      error: "Couldn't save. Try again in a moment.",
    });
    expect(mockedRevalidatePath).not.toHaveBeenCalled();
  });
});
