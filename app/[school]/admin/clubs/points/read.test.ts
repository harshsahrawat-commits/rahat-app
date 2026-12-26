import { describe, expect, it } from "vitest";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { NEWEST, readPointsPage } from "./read";

/**
 * What the page House points shows the admin. The totals, who is shown them
 * and who may write them are the database's (house_points_totals() and
 * give_house_points(), proven in supabase/rls.integration.test.ts).
 */

const SCHOOL = "school-1";
const TODAY = "2026-12-22";

const entry = (id: string, group_id: string, points: number, more: object = {}) => ({ id, group_id, points, reason: "Inter-house quiz", given_on: "2026-12-21", taken_back_at: null, ...more });

const full: MockResponses = {
  "academic_sessions.select": {
    data: [
      { id: "s-26", name: "2025-26", starts_on: "2025-04-01", ends_on: "2026-03-31" },
      { id: "s-27", name: "2026-27", starts_on: "2026-04-01", ends_on: "2027-03-31" },
    ],
  },
  "schools.select": { data: { current_session_id: "s-27" } },
  "student_groups.select": {
    data: [
      { id: "himgiri", name: "Himgiri", colour: null, closed_on: null },
      { id: "nilgiri", name: "Nilgiri", colour: "blue", closed_on: null },
      { id: "shivalik", name: "Shivalik", colour: "red", closed_on: "2026-11-01" },
      { id: "udaigiri", name: "Udaigiri", colour: "green", closed_on: null },
    ],
  },
  "rpc.house_points_totals": { data: [{ group_id: "nilgiri", points: 10 }, { group_id: "udaigiri", points: 35 }] },
  "house_points.select": {
    data: [
      entry("e4", "udaigiri", 20),
      entry("e3", "nilgiri", 10),
      // Taken back at 1 AM on 22 December in India, still the 21st in UTC.
      entry("e2", "udaigiri", 100, { reason: null, given_on: "2026-12-20", taken_back_at: "2026-12-21T19:30:00Z" }),
      entry("e1", "shivalik", -5, { given_on: "2026-10-05" }),
    ],
  },
};

/** The rows a read asks for with .range(), as the database hands them out. */
const ranged = (rows: unknown[]) => (chain: CallRecord[]) => {
  const [from, to] = chain.find((c) => c.method === "range")!.args as [number, number];
  return { data: rows.slice(from, to + 1) };
};

const read = (more: MockResponses = {}, all = false, today = TODAY) => {
  const supabase = createMockSupabase({ responses: { ...full, ...more } });
  return { supabase, page: readPointsPage(supabase as never, SCHOOL, all, today) };
};

describe("the page House points", () => {
  it("shows each running house by name with this year's total, 0 for Himgiri which nobody has given any, and not Shivalik, which is closed", async () => {
    expect((await read().page).houses).toEqual([
      { id: "himgiri", name: "Himgiri", colour: null, points: 0 },
      { id: "nilgiri", name: "Nilgiri", colour: "blue", points: 10 },
      { id: "udaigiri", name: "Udaigiri", colour: "green", points: 35 },
    ]);
  });

  it("lists every entry the newest first, one taken back with its day in India, and one of a house closed since", async () => {
    expect((await read().page).entries).toEqual([
      { id: "e4", on: "2026-12-21", house: { name: "Udaigiri", colour: "green", closed: false }, points: 20, reason: "Inter-house quiz", takenBackOn: null },
      { id: "e3", on: "2026-12-21", house: { name: "Nilgiri", colour: "blue", closed: false }, points: 10, reason: "Inter-house quiz", takenBackOn: null },
      { id: "e2", on: "2026-12-20", house: { name: "Udaigiri", colour: "green", closed: false }, points: 100, reason: null, takenBackOn: "2026-12-22" },
      { id: "e1", on: "2026-10-05", house: { name: "Shivalik", colour: "red", closed: true }, points: -5, reason: "Inter-house quiz", takenBackOn: null },
    ]);
  });

  it("asks for this school's entries of the session it is in alone, the latest day first and, on one day, the latest saved first", async () => {
    const { supabase, page } = read();
    await page;
    const calls = (table: string, method: string) => supabase.callsFor(table).filter((c) => c.method === method).map((c) => c.args);
    expect(calls("house_points", "eq")).toEqual([["school_id", SCHOOL]]);
    expect(calls("house_points", "gte")).toEqual([["given_on", "2026-04-01"]]);
    expect(calls("house_points", "lte")).toEqual([["given_on", "2027-03-31"]]);
    expect(calls("house_points", "order")).toEqual([["given_on", { ascending: false }], ["created_at", { ascending: false }], ["id"]]);
    expect(calls("student_groups", "eq")).toEqual([["school_id", SCHOOL], ["kind", "house"]]);
    expect(supabase.callsFor("rpc.house_points_totals")[0]!.args).toEqual([{ p_school: SCHOOL }]);
  });

  it("lists the newest 100 and says there are more, and all 1,500 once asked", async () => {
    const many = Array.from({ length: 1500 }, (_, i) => entry(`e${i}`, "udaigiri", 1));
    const some = await read({ "house_points.select": ranged(many) }).page;
    expect([some.entries.length, some.more]).toEqual([NEWEST, true]);
    const every = await read({ "house_points.select": ranged(many) }, true).page;
    expect([every.entries.length, every.more]).toEqual([1500, false]);
    const hundred = await read({ "house_points.select": ranged(many.slice(0, 100)) }).page;
    expect([hundred.entries.length, hundred.more]).toEqual([100, false]);
  });

  it("lets points be given for a day from the session's first to today, or to its last once it is over, and for none before it begins", async () => {
    expect((await read().page).session).toEqual({ name: "2026-27", from: "2026-04-01", to: TODAY });
    expect((await read({}, false, "2027-04-02").page).session).toEqual({ name: "2026-27", from: "2026-04-01", to: "2027-03-31" });
    const { from, to } = (await read({}, false, "2026-03-20").page).session!;
    expect(to < from).toBe(true);
  });

  it("has no session, and reads no entries, while the school has none running", async () => {
    const { supabase, page } = read({ "schools.select": { data: { current_session_id: null } } });
    expect(await page).toMatchObject({ session: null, entries: [], more: false });
    expect(supabase.callsFor("house_points")).toHaveLength(0);
  });

  it("says it could not load, never a house with no points, when any part of it cannot be read", async () => {
    for (const part of Object.keys(full)) await expect(read({ [part]: { error: { message: "down" } } }).page, part).rejects.toThrow();
  });
});

