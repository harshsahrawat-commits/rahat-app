import { describe, expect, it } from "vitest";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { readHousesOf, readHousesPage, shownSection } from "./read";

/**
 * What Give houses shows: each Section with how many of its children have no
 * house, and the children of one Section with the house each is in today.
 * Who is counted in a Section is the database's (houses_by_section(), proven
 * in supabase/rls.integration.test.ts); journey 25 sees the two agree.
 */

const SCHOOL = "school-1";
const TODAY = "2026-12-22";

const paged = (rows: unknown[]) => (chain: CallRecord[]) => ({ data: chain.some((c) => c.method === "range" && c.args[0] === 0) ? rows : [] });

const full: MockResponses = {
  "academic_sessions.select": { data: [{ id: "s-27", name: "2026-27", starts_on: "2026-04-01" }] },
  "schools.select": { data: { current_session_id: "s-27" } },
  "student_groups.select": { data: [{ id: "nilgiri", name: "Nilgiri", colour: "blue" }, { id: "udaigiri", name: "Udaigiri", colour: "green" }] },
  "class_levels.select": { data: [{ id: "c8", name: "Class VIII", short_name: "8", sort_order: 8 }] },
  "sections.select": { data: [{ id: "8a", name: "A", class_level_id: "c8" }, { id: "8b", name: "B", class_level_id: "c8" }, { id: "8c", name: "C", class_level_id: "c8" }] },
  "rpc.houses_by_section": {
    data: [
      { section_id: "8a", group_id: "udaigiri", children: 20 },
      { section_id: "8a", group_id: "nilgiri", children: 18 },
      { section_id: "8b", group_id: "udaigiri", children: 1 },
      { section_id: "8b", group_id: null, children: 2 },
    ],
  },
  "enrollments.select": paged([
    { student_id: "meera", section_id: "8b", roll_no: "10", students: { full_name: "Meera", archived_at: null } },
    { student_id: "aarav", section_id: "8b", roll_no: "2", students: { full_name: "Aarav", archived_at: null } },
    { student_id: "kabir", section_id: "8b", roll_no: null, students: { full_name: "Kabir", archived_at: null } },
  ]),
  // Kabir joins Nilgiri only when he is back on 4 January, so today he has no house.
  "student_group_members.select": {
    data: [
      { student_id: "aarav", group_id: "udaigiri", valid_from: "2026-04-01", valid_to: null },
      { student_id: "kabir", group_id: "nilgiri", valid_from: "2027-01-04", valid_to: null },
    ],
  },
};

const read = (responses: MockResponses = full, asked?: string) => {
  const supabase = createMockSupabase({ responses });
  return { supabase, page: readHousesPage(supabase as never, SCHOOL, asked, TODAY) };
};

describe("the page Give children their houses", () => {
  it("opens on 8-B, the first Section with a child who has no house: Aarav in Udaigiri, Meera and Kabir in none, by roll number", async () => {
    const page = await read().page;
    expect(page.sections).toEqual([
      { id: "8a", label: "8-A", className: "Class VIII", children: 38, without: 0 },
      { id: "8b", label: "8-B", className: "Class VIII", children: 3, without: 2 },
      { id: "8c", label: "8-C", className: "Class VIII", children: 0, without: 0 },
    ]);
    expect(page.inSchool).toEqual({ udaigiri: 21, nilgiri: 18 });
    expect(page.houses.map((h) => [h.name, h.colour])).toEqual([["Nilgiri", "blue"], ["Udaigiri", "green"]]);
    expect(page.shown).toEqual({
      id: "8b",
      label: "8-B",
      children: [
        { id: "aarav", name: "Aarav", rollNo: "2", house: "udaigiri" },
        { id: "meera", name: "Meera", rollNo: "10", house: null },
        { id: "kabir", name: "Kabir", rollNo: null, house: null },
      ],
    });
  });

  it("opens the Section asked for, and never one of another school or session", async () => {
    expect((await read(full, "8c").page).shown?.id).toBe("8c");
    // 8-A gains a child with no house while the admin is choosing for 8-B: the page keeps to 8-B.
    const gained = { "rpc.houses_by_section": { data: [{ section_id: "8a", group_id: null, children: 1 }, { section_id: "8b", group_id: null, children: 3 }] } };
    expect((await read({ ...full, ...gained }, "8b").page).shown?.id).toBe("8b");
    expect((await read(full, "other-school-section").page).shown?.id).toBe("8b");
    const every = [{ id: "a", children: 0, without: 0 }, { id: "b", children: 30, without: 0 }];
    expect(shownSection(every, undefined)?.id).toBe("b");
    expect(shownSection(every.slice(0, 1), undefined)?.id).toBe("a");
    expect(shownSection([], undefined)).toBeNull();
  });

  it("asks for this school alone: its running houses, and the places in them that have not ended", async () => {
    const { supabase, page } = read();
    await page;
    const calls = (table: string, method: string) => supabase.callsFor(table).filter((c) => c.method === method).map((c) => c.args);
    expect(calls("student_groups", "eq")).toEqual([["school_id", SCHOOL], ["kind", "house"]]);
    expect(calls("student_groups", "is")).toEqual([["closed_on", null]]);
    expect(calls("student_group_members", "eq")).toEqual([["school_id", SCHOOL]]);
    expect(calls("student_group_members", "in")).toEqual([["group_id", ["nilgiri", "udaigiri"]], ["student_id", ["meera", "aarav", "kabir"]]]);
    expect(calls("student_group_members", "or")).toEqual([[`valid_to.is.null,valid_to.gte.${TODAY}`]]);
    expect(supabase.callsFor("rpc.houses_by_section")[0]!.args).toEqual([{ p_school: SCHOOL }]);
  });

  it("lists the children of the Section shown alone, placed there today: nobody who has left, nobody still to come, nobody of 8-A", async () => {
    const { supabase, page } = read();
    await page;
    // The list is read a page at a time, so what is asked repeats: once is enough to look at.
    const calls = supabase.callsFor("enrollments");
    const first = calls.slice(0, calls.findIndex((c) => c.method === "range"));
    const asked = (method: string) => first.filter((c) => c.method === method).map((c) => c.args);
    expect(asked("eq")).toEqual([["school_id", SCHOOL], ["session_id", "s-27"]]);
    expect(asked("in")).toEqual([["section_id", ["8b"]]]);
    expect(asked("lte")).toEqual([["valid_from", TODAY]]);
    expect(asked("or")).toEqual([[`valid_to.is.null,valid_to.gte.${TODAY}`]]);
    expect(asked("is")).toEqual([["students.archived_at", null]]);
  });

  it("shows no children while the school has no house, and nothing to give before a session runs", async () => {
    expect(await read({ ...full, "student_groups.select": { data: [] } }).page).toMatchObject({ houses: [], shown: null });
    expect(await read({ ...full, "schools.select": { data: { current_session_id: null } } }).page).toMatchObject({ sessionId: null, sections: [], shown: null });
  });

  it.each(Object.keys(full))("a failed read of %s is an error, never a child with no house", async (key) => {
    await expect(read({ ...full, [key]: { error: { message: "down" } } }).page).rejects.toThrow();
  });
});

describe("the house each child named to Rahat is in", () => {
  const place = (student_id: string, house: string, valid_from: string, valid_to: string | null = null, posts: { post: string; valid_to: string | null }[] = []) => ({
    student_id,
    valid_from,
    valid_to,
    student_groups: { id: house, name: house === "nilgiri" ? "Nilgiri" : "Udaigiri", kind: "house" },
    student_group_posts: posts,
  });

  it("is today's house with the post held in it now, or else the one they join later, and nothing for a child in none", async () => {
    const supabase = createMockSupabase({
      responses: {
        "student_group_members.select": {
          data: [
            // Rohan was vice-captain until yesterday and is captain now.
            place("rohan", "nilgiri", "2026-04-01", null, [{ post: "vice_captain", valid_to: "2026-12-21" }, { post: "captain", valid_to: null }]),
            // Leaves on the 31st, and is back in the other house on 4 January.
            place("aarav", "nilgiri", "2027-01-04"),
            place("aarav", "udaigiri", "2026-04-01", "2026-12-31"),
            place("kabir", "nilgiri", "2027-01-04"),
          ],
        },
      },
    });
    const houses = await readHousesOf(supabase as never, SCHOOL, ["rohan", "aarav", "kabir", "meera"], TODAY);
    expect([...houses]).toEqual([
      ["rohan", { id: "nilgiri", name: "Nilgiri", post: "captain" }],
      ["aarav", { id: "udaigiri", name: "Udaigiri", post: null }],
      ["kabir", { id: "nilgiri", name: "Nilgiri", post: null }],
    ]);
    const chain = supabase.calls.filter((c) => c.table === "student_group_members");
    expect(chain.some((c) => c.method === "eq" && c.args[0] === "student_groups.kind" && c.args[1] === "house")).toBe(true);
  });

  it("asks for a hundred children fifty at a time, and nothing for nobody", async () => {
    const supabase = createMockSupabase({ responses: { "student_group_members.select": { data: [] } } });
    expect((await readHousesOf(supabase as never, SCHOOL, [], TODAY)).size).toBe(0);
    expect(supabase.calls).toHaveLength(0);
    await readHousesOf(supabase as never, SCHOOL, Array.from({ length: 100 }, (_, i) => `c${i}`), TODAY);
    expect(supabase.calls.filter((c) => c.method === "in").map((c) => (c.args[1] as string[]).length)).toEqual([50, 50]);
  });

  it("never says a child has no house because the read failed", async () => {
    const supabase = createMockSupabase({ responses: { "student_group_members.select": { data: null, error: { message: "out of reach" } } } });
    await expect(readHousesOf(supabase as never, SCHOOL, ["rohan"], TODAY)).rejects.toThrow();
  });
});
