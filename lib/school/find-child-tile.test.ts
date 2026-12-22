// The principal's and the admin's "Find child" tile (should-haves
// c45 and b32; Harsh chose it on 22 December 2026): who is asked, what it counts, what it says.
import { describe, expect, it } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { CHILDREN_TILE_WORDS, readChildrenTile } from "./find-child-tile";

const SCHOOL = "11111111-1111-4111-8111-111111111111";
const OTHER = "99999999-9999-4999-8999-999999999999";

function actor(role: string, responses: MockResponses) {
  const supabase = createMockSupabase({ user: { id: "u1" }, responses });
  return { actor: { supabase, schoolId: SCHOOL, role } as never, supabase };
}

const COUNTED: MockResponses = {
  "rpc.schools_i_principal": { data: [SCHOOL] },
  "students.select": { count: 1240 },
};

describe("The Find child tile on the principal's and the admin's home", () => {
  it("gives Mrs Yadav, the principal the database counts, how many children the school has, as the Students page counts them", async () => {
    const a = actor("principal", COUNTED);
    expect(await readChildrenTile(a.actor)).toEqual({ children: 1240 });
    const read = a.supabase.callsFor("students");
    expect(read).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }));
    expect(read).toContainEqual(expect.objectContaining({ method: "is", args: ["archived_at", null] }));
  });

  it("gives Anita, the admin, the same tile without asking whether she is the principal (Harsh, 13 December 2026)", async () => {
    const a = actor("admin", { ...COUNTED, "rpc.schools_i_principal": { data: [] } });
    expect(await readChildrenTile(a.actor)).toEqual({ children: 1240 });
  });

  it("gives Mrs Sen, a teacher, no tile and reads nothing", async () => {
    const a = actor("teacher", COUNTED);
    expect(await readChildrenTile(a.actor)).toBeNull();
    expect(a.supabase.callsFor("students")).toEqual([]);
  });

  it("gives no tile to a principal's account the database does not count as this school's principal", async () => {
    const a = actor("principal", { ...COUNTED, "rpc.schools_i_principal": { data: [OTHER] } });
    expect(await readChildrenTile(a.actor)).toBeNull();
    expect(a.supabase.callsFor("students")).toEqual([]);
  });

  it("says the count failed on the tile rather than showing a number or hiding the tile", async () => {
    const a = actor("principal", { ...COUNTED, "students.select": { error: { message: "boom" } } });
    expect(await readChildrenTile(a.actor)).toEqual({ failed: true });
  });

  it("says how many children the school has under the box, with Indian grouping and never the word register", () => {
    expect(CHILDREN_TILE_WORDS.count(1240)).toBe("1,240 children");
    expect(CHILDREN_TILE_WORDS.count(124000)).toBe("1,24,000 children");
    expect(CHILDREN_TILE_WORDS.count(1)).toBe("1 child");
    expect(Object.values(CHILDREN_TILE_WORDS).filter((w) => typeof w === "string").join(" ")).not.toMatch(/register/i);
  });
});
