import { describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponseValue } from "@/lib/test-utils/supabase-mock";
import { tableRows } from "@/lib/test-utils/table-rows";

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));

import { earlierOf, endingAlone, holdsOn, readSetupGaps } from "./setup-gaps";

const TODAY = "2026-10-29";
const SESSION_ENDS = "2027-03-31";

describe("who holds something on a day (#400)", () => {
  it("holds from the first day to the last, both included", () => {
    const a = { from: "2026-04-01", last: "2026-10-31" };
    expect(holdsOn(a, "2026-04-01")).toBe(true);
    expect(holdsOn(a, "2026-10-31")).toBe(true);
    expect(holdsOn(a, "2026-11-01")).toBe(false);
    expect(holdsOn(a, "2026-03-31")).toBe(false);
    expect(holdsOn({ from: "2026-04-01", last: null }, "2027-03-31")).toBe(true);
  });

  it("takes the earlier of the end date and the person's own last day", () => {
    expect(earlierOf(null, null)).toBeNull();
    expect(earlierOf("2026-10-31", null)).toBe("2026-10-31");
    expect(earlierOf(null, "2026-11-15")).toBe("2026-11-15");
    expect(earlierOf("2026-12-01", "2026-11-15")).toBe("2026-11-15");
  });
});

describe("a teacher leaving with nobody after", () => {
  const kapoor = { id: "a1", staffId: "s1", from: "2026-04-01", last: "2026-10-31" };

  it("finds an assignment that ends before the session does, with nobody the next day", () => {
    expect(endingAlone([kapoor], TODAY, SESSION_ENDS)).toEqual([kapoor]);
  });

  it("leaves it out once someone takes over the next day", () => {
    const sharma = { id: "a2", staffId: "s2", from: "2026-11-01", last: null };
    expect(endingAlone([kapoor, sharma], TODAY, SESSION_ENDS)).toEqual([]);
  });

  it("still finds it when the next teacher starts days later", () => {
    const later = { id: "a2", staffId: "s2", from: "2026-11-05", last: null };
    expect(endingAlone([kapoor, later], TODAY, SESSION_ENDS)).toEqual([kapoor]);
  });

  it("leaves out one that runs to the session's end, one with no end, and one already over", () => {
    expect(endingAlone([{ ...kapoor, last: SESSION_ENDS }], TODAY, SESSION_ENDS)).toEqual([]);
    expect(endingAlone([{ ...kapoor, last: null }], TODAY, SESSION_ENDS)).toEqual([]);
    expect(endingAlone([{ ...kapoor, last: "2026-10-28" }], TODAY, SESSION_ENDS)).toEqual([]);
  });

  it("leaves out one that has not started yet", () => {
    expect(endingAlone([{ ...kapoor, from: "2026-11-01", last: "2026-12-15" }], TODAY, SESSION_ENDS)).toEqual([]);
  });
});

describe("the families' choice of clubs that waits for its places", () => {
  const round = (id: string, more: object = {}) => ({ id, school_id: "school-1", last_day: "2026-10-28", stopped_at: null, placed_at: null, ...more });
  /** What waits for the admin of school-1 on 29 October 2026, with these rounds in the database. */
  const waits = async (rounds: MockResponseValue) => {
    createClient.mockResolvedValue(
      createMockSupabase({
        responses: {
          "schools.select": { data: { current_session_id: "y26" } },
          "academic_sessions.select": { data: [{ id: "y26", name: "2026-27", starts_on: "2026-04-01", ends_on: SESSION_ENDS, archived_at: null }] },
          "club_choice_rounds.select": rounds,
        },
      }),
    );
    return (await readSetupGaps("school-1", TODAY)).facts.clubPlaces;
  };

  it("waits from the day after the last day, and not on the last day itself, when families may still choose", async () => {
    expect(await waits(tableRows([round("r1")]))).toEqual({ round: "r1", lastDay: "2026-10-28" });
    expect(await waits(tableRows([round("r1", { last_day: TODAY })]))).toBeNull();
    expect(await waits(tableRows([round("r1", { last_day: "2026-11-05" })]))).toBeNull();
    expect(await waits(tableRows([]))).toBeNull();
  });

  it("waits no more once the places are given, or the admin has stopped asking", async () => {
    expect(await waits(tableRows([round("r1", { placed_at: "2026-10-29T05:00:00Z" })]))).toBeNull();
    expect(await waits(tableRows([round("r1", { stopped_at: "2026-10-27T05:00:00Z" })]))).toBeNull();
    // Last year's places given and one stopped in June don't hide this year's.
    const old = [round("r25", { last_day: "2025-04-20", placed_at: "2025-04-21T05:00:00Z" }), round("june", { last_day: "2026-06-10", stopped_at: "2026-06-02T05:00:00Z" })];
    expect(await waits(tableRows([...old, round("r1")]))).toMatchObject({ round: "r1" });
  });

  it("another school's choice of clubs is that school's to give, also for someone who is the admin of both", async () => {
    expect(await waits(tableRows([round("other", { school_id: "school-2" })]))).toBeNull();
    expect(await waits(tableRows([round("other", { school_id: "school-2" }), round("r1")]))).toMatchObject({ round: "r1" });
  });

  it("a read that failed is an error, never nothing to do", async () => {
    await expect(waits({ error: { message: "down" } })).rejects.toThrow();
  });
});
