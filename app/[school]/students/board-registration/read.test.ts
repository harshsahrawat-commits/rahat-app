import { describe, expect, it } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { readBoardRegistration } from "./read";
import type { BoardChildRow } from "./rows";

// The page's reads, with the database mocked: a CBSE school's Sections in
// order with the days Rahat asks, nothing read of a child at another school's
// board, and a failed read that never poses as "nothing to do" (the plan's
// checks 5 and 7). Who gets a row at all is the database's, proven in
// supabase/rls.integration.test.ts (20261225040000).

const SCHOOL = "school-dev";
const rohan: BoardChildRow = {
  id: "rohan", name: "Rohan Nair", admission_no: "2021/0142", sees_details: true, date_of_birth: "2013-05-14", sees_family: true, father_name: "Suresh Nair", mother_name: "Meera Nair",
  gender: "boy", social_category: "obc", apaar_id: null, form: null, asked: {}, leaves_on: null, on_rahat: true, needed_since: "2027-08-31T18:37:00+00:00", confirmed_at: null, confirmed_by_name: null, confirmed_by_relation: null,
};
const row = (section_id: string, standard_level: number) => ({ section_id, standard_level, asks_from: "2027-09-01", asks_until: "2027-10-31", children: [rohan] });
const section = (id: string, name: string, short: string, sort: number) => ({ id, name, class_levels: { name: `Class ${short}`, short_name: short, sort_order: sort } });

const read = (responses: MockResponses) => {
  const supabase = createMockSupabase({ responses });
  return { supabase, result: readBoardRegistration({ supabase: supabase as never, schoolId: SCHOOL }) };
};

describe("reading Board registration", () => {
  it("gives a CBSE school the days Rahat asks and its Sections in order, with one child to check in 9-B", async () => {
    const { supabase, result } = read({
      "schools.select": { data: { board: "CBSE", current_session_id: "2027-28" } },
      "academic_sessions.select": { data: { ends_on: "2028-03-31" } },
      "rpc.board_registration": { data: [row("s-10a", 10), row("s-9b", 9)] },
      "sections.select": { data: [section("s-10a", "A", "10", 12), section("s-9b", "B", "9", 11)] },
    });
    const found = await result;
    expect(found).toMatchObject({ cbse: true, days: { from: "2027-09-01", until: "2027-10-31", over: false } });
    expect(found.sections.map((s) => [s.label, s.counts.toCheck])).toEqual([["9-B", 1], ["10-A", 1]]);
    expect(supabase.callsFor("rpc.board_registration").map((c) => c.args[0])).toEqual([{ p_school: SCHOOL }]);
  });

  it("once the session's own days have passed says so, and hides no child because he leaves in March", async () => {
    const leaver = { ...rohan, leaves_on: "2028-03-31" };
    const { result } = read({
      "schools.select": { data: { board: "CBSE", current_session_id: "2027-28" } },
      "academic_sessions.select": { data: { ends_on: "2028-03-31" } },
      "rpc.board_registration": { data: [{ ...row("s-9b", 9), asks_from: "2028-09-01", asks_until: "2028-10-31", children: [leaver] }] },
      "sections.select": { data: [section("s-9b", "B", "9", 11)] },
    });
    const found = await result;
    expect(found.days).toEqual({ from: "2028-09-01", until: "2028-10-31", over: true });
    expect(found.sections[0].counts).toMatchObject({ children: 1, toCheck: 1, leaving: 0 });
  });

  it("reads no child at a school that is not CBSE", async () => {
    const { supabase, result } = read({ "schools.select": { data: { board: "ICSE" } } });
    expect(await result).toEqual({ cbse: false, days: null, sections: [] });
    expect(supabase.callsFor("rpc.board_registration")).toEqual([]);
  });

  it("shows an error, never an empty page, when the database could not answer", async () => {
    const school = { data: { board: "CBSE", current_session_id: "2027-28" } };
    await expect(read({ "schools.select": school, "rpc.board_registration": { error: { message: "timeout" } } }).result).rejects.toThrow();
    await expect(
      read({ "schools.select": school, "rpc.board_registration": { data: [row("s-9b", 9)] }, "academic_sessions.select": { error: { message: "timeout" } } }).result,
    ).rejects.toThrow();
  });
});
