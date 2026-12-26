import { describe, expect, it } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { readChildGroups } from "./groups-read";

/**
 * The house, clubs and teams on a child's page (docs/school-architecture.md,
 * "Houses, clubs and teams"): those Meera is in today, each with her post.
 * Who may read them is the database's (every member of staff of the school,
 * proven in supabase/rls.integration.test.ts).
 */

const TODAY = "2026-12-22";
const place = (group: { id: string; kind: string; name: string; colour?: string | null }, posts: { post: string; valid_from: string; valid_to: string | null }[] = []) => ({
  id: `m-${group.id}`,
  student_groups: { colour: null, ...group },
  student_group_posts: posts,
});
const udaigiri = { id: "g1", kind: "house", name: "Udaigiri", colour: "green" };
const chess = { id: "g2", kind: "club", name: "Chess Club" };
const robotics = { id: "g3", kind: "club", name: "Robotics Club" };
const football = { id: "g4", kind: "team", name: "Football, under 14" };

function read(responses: MockResponses) {
  const supabase = createMockSupabase({ responses });
  return { supabase, groups: readChildGroups(supabase as never, "school-1", "meera", TODAY) };
}

describe("the house, clubs and teams on a child's page", () => {
  it("lists Meera's house first, then her clubs by name, then her teams, with the post she holds today", async () => {
    const { groups } = read({
      "student_group_members.select": {
        data: [
          place(football),
          place(robotics, [{ post: "vice_captain", valid_from: "2026-04-01", valid_to: "2026-12-21" }]),
          place(chess, [{ post: "vice_captain", valid_from: "2026-12-22", valid_to: null }]),
          place(udaigiri, [
            { post: "vice_captain", valid_from: "2026-04-01", valid_to: "2026-11-30" },
            { post: "captain", valid_from: "2026-12-01", valid_to: null },
          ]),
        ],
      },
    });
    expect(await groups).toEqual([
      { id: "g1", kind: "house", name: "Udaigiri", colour: "green", post: "captain" },
      { id: "g2", kind: "club", name: "Chess Club", colour: null, post: "vice_captain" },
      { id: "g3", kind: "club", name: "Robotics Club", colour: null, post: null },
      { id: "g4", kind: "team", name: "Football, under 14", colour: null, post: null },
    ]);
  });

  it("asks only for this child's places that run today, in this school", async () => {
    const { supabase, groups } = read({ "student_group_members.select": { data: [] } });
    expect(await groups).toEqual([]);
    const calls = supabase.callsFor("student_group_members").map((c) => [c.method, ...c.args]);
    expect(calls).toContainEqual(["eq", "school_id", "school-1"]);
    expect(calls).toContainEqual(["eq", "student_id", "meera"]);
    expect(calls).toContainEqual(["lte", "valid_from", TODAY]);
    expect(calls).toContainEqual(["or", `valid_to.is.null,valid_to.gte.${TODAY}`]);
  });

  it("says it could not load, never that she is in none, when the read fails", async () => {
    await expect(read({ "student_group_members.select": { error: { message: "down" } } }).groups).rejects.toThrow();
  });
});
