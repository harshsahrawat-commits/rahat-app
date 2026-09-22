import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

// The gate every School set-up action starts with, run for real against a
// mocked Supabase client.

const { mockedCreateClient } = vi.hoisted(() => ({ mockedCreateClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mockedCreateClient }));

import { adminForAction } from "./admin-action";

function setup(user: { id: string } | null, responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user, responses });
  mockedCreateClient.mockResolvedValue(supabase as never);
  return supabase;
}

beforeEach(() => mockedCreateClient.mockReset());

describe("adminForAction", () => {
  it("asks a signed-out caller to sign in, and reads nothing", async () => {
    const supabase = setup(null);
    expect(await adminForAction("sunrise")).toEqual({ ok: false, refusal: "sign_in" });
    expect(supabase.calls).toHaveLength(0);
  });

  it("finds the school from the address and the caller's staff row there", async () => {
    const supabase = setup(
      { id: "u1" },
      {
        "schools.select": { data: { id: "school-1", slug: "sunrise" } },
        "staff.select": { data: { id: "staff-1", role: "admin" } },
      },
    );
    const result = await adminForAction("sunrise");
    expect(result).toMatchObject({ ok: true, actor: { schoolId: "school-1", slug: "sunrise", staffId: "staff-1" } });
    expect(supabase.callsFor("schools").find((c) => c.method === "eq")?.args).toEqual(["slug", "sunrise"]);
    const staffEq = supabase.callsFor("staff").filter((c) => c.method === "eq").map((c) => c.args);
    expect(staffEq).toEqual([
      ["school_id", "school-1"],
      ["user_id", "u1"],
    ]);
  });

  it("refuses every other account kind, and a school the caller does not belong to", async () => {
    for (const role of ["principal", "office", "teacher", "counselor"]) {
      setup({ id: "u1" }, {
        "schools.select": { data: { id: "school-1", slug: "sunrise" } },
        "staff.select": { data: { id: "staff-1", role } },
      });
      expect(await adminForAction("sunrise"), role).toEqual({ ok: false, refusal: "not_admin" });
    }
    setup({ id: "u1" }, { "schools.select": { data: null } });
    expect(await adminForAction("moonrise")).toEqual({ ok: false, refusal: "not_admin" });
  });

  it("treats a failed read as 'try again', never as a refusal", async () => {
    setup({ id: "u1" }, { "schools.select": { error: { message: "timeout" } } });
    expect(await adminForAction("sunrise")).toEqual({ ok: false, refusal: "try_again" });
    setup({ id: "u1" }, {
      "schools.select": { data: { id: "school-1", slug: "sunrise" } },
      "staff.select": { error: { message: "timeout" } },
    });
    expect(await adminForAction("sunrise")).toEqual({ ok: false, refusal: "try_again" });
  });
});
