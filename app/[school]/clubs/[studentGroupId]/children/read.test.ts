import { describe, expect, it } from "vitest";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { NO_SECTION, readChooseChildren } from "./read";

/**
 * What Choose children shows for the Chess Club: each Section with how many
 * of its children are in it, and one Section's children with a tick for each
 * who is. Who is in it is the database's (student_group_children(), proven in
 * supabase/rls.integration.test.ts).
 */

const SCHOOL = "school-1";
const TODAY = "2026-12-22";

const paged = (rows: unknown[]) => (chain: CallRecord[]) => ({ data: chain.some((c) => c.method === "range" && c.args[0] === 0) ? rows : [] });
const inClub = (id: string, name: string, section_id: string | null, post: string | null = null) => ({
  member_id: `m-${id}`,
  student_id: id,
  full_name: name,
  section_id,
  roll_no: null,
  valid_from: "2026-04-01",
  post,
});
const placed = (student_id: string, full_name: string, roll_no: string | null) => ({ student_id, section_id: "8b", roll_no, students: { full_name, archived_at: null } });

const full: MockResponses = {
  "academic_sessions.select": { data: [{ id: "s-27", name: "2026-27", starts_on: "2026-04-01" }] },
  "schools.select": { data: { current_session_id: "s-27" } },
  "class_levels.select": { data: [{ id: "c8", name: "Class VIII", short_name: "8", sort_order: 8 }] },
  "sections.select": { data: [{ id: "8a", name: "A", class_level_id: "c8" }, { id: "8b", name: "B", class_level_id: "c8" }] },
  "rpc.student_group_children": paged([inClub("meera", "Meera", "8b", "captain"), inClub("zoya", "Zoya", null)]),
  "enrollments.select": paged([placed("meera", "Meera", "10"), placed("aarav", "Aarav", "2")]),
};

const read = (more: MockResponses = {}, asked?: string) => {
  const supabase = createMockSupabase({ responses: { ...full, ...more } });
  return { supabase, page: readChooseChildren({ supabase, schoolId: SCHOOL, role: "teacher" } as never, "chess", asked, TODAY) };
};

describe("the page Children of Chess Club", () => {
  it("opens on 8-B, the first Section with a child in it: Aarav is not in it, Meera is its captain, by roll number", async () => {
    const { sections, shown } = await read().page;
    expect(sections).toEqual([
      { id: "8a", label: "8-A", inIt: 0 },
      { id: "8b", label: "8-B", inIt: 1 },
      { id: NO_SECTION, label: null, inIt: 1 },
    ]);
    expect(shown).toEqual({
      id: "8b",
      label: "8-B",
      children: [
        { id: "aarav", name: "Aarav", rollNo: "2", inIt: false, post: null },
        { id: "meera", name: "Meera", rollNo: "10", inIt: true, post: "captain" },
      ],
    });
  });

  it("lists Zoya, who is in it and in no Section today, on a line of her own, so she can be taken out", async () => {
    expect((await read({}, NO_SECTION).page).shown).toEqual({ id: NO_SECTION, label: null, children: [{ id: "zoya", name: "Zoya", rollNo: null, inIt: true, post: null }] });
  });

  it("stays on that line once Zoya, the last one on it, has been taken out, so what was saved is never said of 8-B", async () => {
    const page = await read({ "rpc.student_group_children": paged([inClub("meera", "Meera", "8b", "captain")]) }, NO_SECTION).page;
    expect(page.shown).toEqual({ id: NO_SECTION, label: null, children: [] });
    expect(page.sections.at(-1)).toEqual({ id: NO_SECTION, label: null, inIt: 0 });
  });

  it("opens the Section asked for, and the first one while nobody is in the club yet, with no line for children in no Section", async () => {
    expect((await read({}, "8a").page).shown!.id).toBe("8a");
    const empty = await read({ "rpc.student_group_children": paged([]) }).page;
    expect(empty.shown!.id).toBe("8a");
    expect(empty.sections.map((s) => s.id)).toEqual(["8a", "8b"]);
  });

  it("keeps to 8-B, the Section asked for, once 8-A too has a child in the club", async () => {
    const joined = { "rpc.student_group_children": paged([inClub("kabir", "Kabir", "8a"), inClub("meera", "Meera", "8b", "captain")]) };
    expect((await read(joined, "8b").page).shown!.id).toBe("8b");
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

  it("says what is missing before there is anything to choose: no session running, or no Sections", async () => {
    expect(await read({ "schools.select": { data: { current_session_id: null } } }).page).toEqual({ sessionId: null, sections: [], shown: null });
    expect(await read({ "sections.select": { data: [] }, "rpc.student_group_children": paged([]) }).page).toEqual({ sessionId: "s-27", sections: [], shown: null });
  });

  it("says it could not load, never that nobody is in it, when any part of it cannot be read", async () => {
    for (const part of ["rpc.student_group_children", "enrollments.select", "sections.select", "schools.select"]) {
      await expect(read({ [part]: { error: { message: "down" } } }).page, part).rejects.toThrow();
    }
  });
});
