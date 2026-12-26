// The "House points" tile of the principal and the admin: who is asked, what it reads, and when there is none (Harsh, 22 December 2026).
import { describe, expect, it, vi } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { readHousePointsTile } from "./house-points-tile";

const SCHOOL = "11111111-1111-4111-8111-111111111111";
const UDAIGIRI = "22222222-2222-4222-8222-222222222222";
const NILGIRI = "33333333-3333-4333-8333-333333333333";
const SHIVALIK = "44444444-4444-4444-8444-444444444444";

/** As the database answers the whole school's principal: every running house by name, Nilgiri before Udaigiri. */
const HOUSES = {
  "rpc.schools_i_principal": { data: [SCHOOL] },
  "rpc.house_points_totals": {
    data: [
      { group_id: NILGIRI, points: 10 },
      { group_id: SHIVALIK, points: -5 },
      { group_id: UDAIGIRI, points: 35 },
    ],
  },
  "student_groups.select": {
    data: [
      { id: UDAIGIRI, name: "Udaigiri", colour: "green" },
      { id: SHIVALIK, name: "Shivalik", colour: null },
      { id: NILGIRI, name: "Nilgiri", colour: "blue" },
    ],
  },
};

function read(role: string, responses: Record<string, unknown> = {}) {
  const supabase = createMockSupabase({ responses: { ...HOUSES, ...responses } as never });
  return { supabase, tile: readHousePointsTile({ supabase, schoolId: SCHOOL, role } as never) };
}

describe("the House points tile on the home page", () => {
  it("gives Mrs Mehta, the principal, every house's total by name and never by rank: Nilgiri 10, Shivalik −5, Udaigiri 35", async () => {
    expect(await read("principal").tile).toEqual({
      houses: [
        { id: NILGIRI, name: "Nilgiri", colour: "blue", points: 10 },
        { id: SHIVALIK, name: "Shivalik", colour: null, points: -5 },
        { id: UDAIGIRI, name: "Udaigiri", colour: "green", points: 35 },
      ],
    });
  });

  it("gives Anita, the admin, the same tile without asking whether she is the principal (Harsh, 13 December 2026)", async () => {
    const { supabase, tile } = read("admin", { "rpc.schools_i_principal": { data: [] } });
    expect((await tile) as { houses: unknown[] }).toMatchObject({ houses: [{ name: "Nilgiri" }, { name: "Shivalik" }, { name: "Udaigiri" }] });
    expect(supabase.callsFor("rpc.schools_i_principal")).toHaveLength(0);
  });

  it("asks nothing for a teacher, a House master or mistress included, whose own house stands under Your responsibilities", async () => {
    const { supabase, tile } = read("teacher");
    expect(await tile).toBeNull();
    expect(supabase.callsFor("rpc.house_points_totals")).toHaveLength(0);
  });

  it("gives no tile to a head of some Classes only, whom the database doesn't count as the principal", async () => {
    const { supabase, tile } = read("principal", { "rpc.schools_i_principal": { data: [] } });
    expect(await tile).toBeNull();
    expect(supabase.callsFor("rpc.house_points_totals")).toHaveLength(0);
  });

  it("is not there before any house has points this year, and none for a school with no house", async () => {
    expect(await read("principal", { "rpc.house_points_totals": { data: [{ group_id: NILGIRI, points: 0 }, { group_id: UDAIGIRI, points: 0 }] } }).tile).toBeNull();
    expect(await read("principal", { "rpc.house_points_totals": { data: [] } }).tile).toBeNull();
  });

  it("shows Nilgiri at 0 beside Udaigiri's 35 once one house has points", async () => {
    const { tile } = read("principal", { "rpc.house_points_totals": { data: [{ group_id: NILGIRI, points: 0 }, { group_id: UDAIGIRI, points: 35 }] } });
    expect(await tile).toMatchObject({ houses: [{ name: "Nilgiri", points: 0 }, { name: "Udaigiri", points: 35 }] });
  });

  it.each(["rpc.schools_i_principal", "rpc.house_points_totals", "student_groups.select"])("says a failed read (%s) on the tile, never a house at 0", async (what) => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await read("principal", { [what]: { error: { message: "down" } } }).tile).toEqual({ failed: true });
    quiet.mockRestore();
  });
});
