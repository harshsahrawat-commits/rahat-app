import { describe, expect, it } from "vitest";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { readPlacesPage } from "./read";

/** What the page Club places proposes. Who may give the places, and when, is the database's (supabase/rls.integration.test.ts). */

const child = (id: string, clubs: string[] | null, more: object = {}) => ({
  student_id: id,
  full_name: `${id} Test`,
  admission_no: null,
  section_id: "s8a",
  roll_no: null,
  on_rahat: true,
  offered: ["chess", "robotics"],
  clubs,
  answered: clubs !== null,
  now_in: [],
  turn: null,
  ...more,
});
const inClub = (group: string, student: string) => ({ group_id: group, student_id: student });
/** The rows a read asks for with .range(), as the database hands them out: 1,000 at a time. */
const paged = (rows: unknown[]) => (chain: CallRecord[]) => {
  const [from, to] = chain.find((c) => c.method === "range")!.args as [number, number];
  return { data: rows.slice(from, to + 1) };
};
const full: MockResponses = {
  "club_choice_rounds.select": { data: { id: "r1", last_day: "2027-01-05", places_by: "draw", take_turns: false, drawn_at: "2027-01-06T04:00:00Z" } },
  "club_choice_round_clubs.select": {
    data: [
      { student_groups: { id: "robotics", name: "Robotics", places: 2, closed_on: null } },
      { student_groups: { id: "chess", name: "Chess Club", places: null, closed_on: null } },
    ],
  },
  "sections.select": { data: [{ id: "s8a", name: "A", class_levels: { name: "Class VIII", short_name: "8" } }] },
  "rpc.club_round_children": { data: [child("Aarav", ["robotics", "chess"], { turn: 2 }), child("Rohan", ["robotics", "chess"], { turn: 1 }), child("Meera", null, { now_in: ["chess"] })] },
  // Of Class IX, whom this round doesn't ask: one in Robotics, three in the Chess Club. Meera is asked, and counted as herself.
  "student_group_members.select": paged([inClub("robotics", "Zoya"), inClub("chess", "Meera"), ...["Dev", "Tara", "Ishaan"].map((c) => inClub("chess", c))]),
};
const read = (more: MockResponses = {}, today = "2027-01-06") => {
  const supabase = createMockSupabase({ responses: { ...full, ...more } });
  return { supabase, page: readPlacesPage(supabase as never, "school-1", today) };
};

describe("the page Club places", () => {
  it("one of Robotics' 2 places is a child's whom nobody asked, so Rohan, first in the draw, gets it and Aarav the Chess Club; Meera, not answered, is in no proposal", async () => {
    const page = await read().page;
    if (page.state !== "ready") throw new Error(page.state);
    expect(page.clubs.map((c) => [c.name, c.places, c.others])).toEqual([["Chess Club", null, 3], ["Robotics", 2, 1]]);
    expect(page.proposed).toEqual({ Aarav: "chess", Rohan: "robotics" });
    expect(page.children.map((c) => c.turn)).toEqual([2, 1, null]);
    expect([page.placesBy, page.takeTurns]).toEqual(["draw", false]);
    expect([page.round, page.lastDay]).toEqual(["r1", "2027-01-05"]);
    expect(page.children.map((c) => [c.name, c.section])).toEqual([["Aarav Test", "8-A"], ["Rohan Test", "8-A"], ["Meera Test", "8-A"]]);
  });

  it("a child who joins Robotics from next week has one of its 2 places already, and never hides that another is taken", async () => {
    // Riya, asked but not answered, joins the school next week; Zoya, not asked, is in Robotics today.
    const page = await read({
      "rpc.club_round_children": { data: [child("Aarav", ["robotics", "chess"], { turn: 1 }), child("Riya", null, { now_in: ["robotics"] })] },
      "student_group_members.select": paged([inClub("robotics", "Zoya"), inClub("robotics", "Riya")]),
    }).page;
    if (page.state !== "ready") throw new Error(page.state);
    expect(page.clubs.map((c) => [c.name, c.others])).toEqual([["Chess Club", 0], ["Robotics", 1]]);
    expect(page.proposed).toEqual({ Aarav: "chess" });
  });

  it("counts a club's children from today or a later day, each once, past the thousand rows one read gives", async () => {
    const { supabase, page } = read({ "student_group_members.select": paged([...Array.from({ length: 2300 }, (_, i) => inClub("chess", `c${i}`)), inClub("chess", "c0")]) });
    const got = await page;
    if (got.state !== "ready") throw new Error(got.state);
    expect(got.clubs.find((c) => c.id === "chess")?.others).toBe(2300);
    const asked = supabase.callsFor("student_group_members").map((c) => [c.method, ...c.args]);
    expect(asked).toContainEqual(["in", "group_id", ["chess", "robotics"]]);
    expect(asked).toContainEqual(["or", "valid_to.is.null,valid_to.gte.2027-01-06"]);
  });

  it("where the school gives every place itself nobody has a turn, so Aarav and Rohan start without one", async () => {
    const page = await read({
      "club_choice_rounds.select": { data: { id: "r1", last_day: "2027-01-05", places_by: "school", take_turns: false, drawn_at: null } },
      "rpc.club_round_children": { data: [child("Aarav", ["robotics", "chess"]), child("Rohan", ["robotics", "chess"], { now_in: ["chess"] })] },
    }).page;
    expect(page).toMatchObject({ state: "ready", placesBy: "school", proposed: { Aarav: null, Rohan: null } });
  });

  it("before the draw is made it proposes nothing, and says that 2 of the 3 children's families have answered", async () => {
    const { supabase, page } = read({ "club_choice_rounds.select": { data: { id: "r1", last_day: "2027-01-05", places_by: "draw", take_turns: true, drawn_at: null } } });
    expect(await page).toEqual({ state: "undrawn", round: "r1", takeTurns: true, asked: 3, answered: 2 });
    expect(supabase.callsFor("student_group_members")).toEqual([]);
  });

  it("First come has no draw to make: the children are in the order their families chose in, at once", async () => {
    const page = await read({ "club_choice_rounds.select": { data: { id: "r1", last_day: "2027-01-05", places_by: "first_come", take_turns: false, drawn_at: null } } }).page;
    expect(page).toMatchObject({ state: "ready", placesBy: "first_come", proposed: { Aarav: "chess", Rohan: "robotics" } });
  });

  it("proposes nothing while families may still choose, up to the end of the last day in India", async () => {
    const { supabase, page } = read({}, "2027-01-05");
    expect(await page).toEqual({ state: "early", lastDay: "2027-01-05" });
    expect(supabase.callsFor("student_group_members")).toEqual([]);
  });

  it("says that nothing is waiting when no round is going", async () => {
    expect(await read({ "club_choice_rounds.select": { data: null } }).page).toEqual({ state: "none" });
  });

  it("a read that failed is an error, never clubs that look empty", async () => {
    for (const at of ["club_choice_rounds.select", "club_choice_round_clubs.select", "sections.select", "rpc.club_round_children", "student_group_members.select"]) {
      await expect(read({ [at]: { error: { message: "down" } } }).page, at).rejects.toThrow();
    }
  });
});
