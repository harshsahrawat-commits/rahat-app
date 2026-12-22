import { describe, expect, it } from "vitest";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { readChoicesPage } from "./read";

/** What the page Club choices shows the admin. Who may write it is the database's (supabase/rls.integration.test.ts). */

const club = (id: string, name: string, more: object = {}) => ({ id, name, note: null, about: null, learns: null, places: null, all_classes: true, ...more });
/** The rows a read asks for with .range(), as the database hands them out: 1,000 at a time. */
const paged = (rows: unknown[]) => (chain: CallRecord[]) => {
  const [from, to] = chain.find((c) => c.method === "range")!.args as [number, number];
  return { data: rows.slice(from, to + 1) };
};
const full: MockResponses = {
  "student_groups.select": {
    data: [club("chess", "Chess Club"), club("robotics", "Robotics", { note: "Fridays, last period", about: "Build small robots", learns: "Motors and code", places: 30, all_classes: false })],
  },
  "student_group_classes.select": paged([{ group_id: "robotics", class_level_id: "c6" }, { group_id: "robotics", class_level_id: "c7" }]),
  "class_levels.select": { data: [{ id: "c6", name: "Class VI" }, { id: "c7", name: "Class VII" }] },
};
const read = (more: MockResponses = {}) => {
  const supabase = createMockSupabase({ responses: { ...full, ...more } });
  return { supabase, page: readChoicesPage(supabase as never, "school-1") };
};

describe("the page Club choices", () => {
  it("shows Robotics with its two lines, 30 places and its two Classes, and the Chess Club, still unwritten, for every Class", async () => {
    expect(await read().page).toEqual({
      clubs: [
        { id: "chess", name: "Chess Club", note: null, about: null, learns: null, places: null, everyClass: true, classes: [] },
        { id: "robotics", name: "Robotics", note: "Fridays, last period", about: "Build small robots", learns: "Motors and code", places: 30, everyClass: false, classes: ["c6", "c7"] },
      ],
      classes: [{ id: "c6", name: "Class VI" }, { id: "c7", name: "Class VII" }],
    });
  });

  it("asks for this school's running clubs alone, never a house, a team or a closed club", async () => {
    const { supabase, page } = read();
    await page;
    const asked = supabase.callsFor("student_groups").filter((c) => c.method === "eq" || c.method === "is").map((c) => c.args);
    expect(asked).toEqual([["school_id", "school-1"], ["kind", "club"], ["closed_on", null]]);
  });

  it("a school with more than 1,000 club and Class rows still has every Class of Robotics, so saving it takes none away", async () => {
    const others = Array.from({ length: 1000 }, (_, i) => ({ group_id: `old-${i}`, class_level_id: "c6" }));
    const { clubs } = await read({ "student_group_classes.select": paged([...others, { group_id: "robotics", class_level_id: "c6" }, { group_id: "robotics", class_level_id: "c7" }]) }).page;
    expect(clubs[1]!.classes).toEqual(["c6", "c7"]);
  });

  it("a read that failed is an error, never a club that looks unwritten", async () => {
    for (const table of ["student_groups", "student_group_classes", "class_levels"]) {
      await expect(read({ [`${table}.select`]: { error: { message: "down" } } }).page, table).rejects.toThrow();
    }
  });
});
