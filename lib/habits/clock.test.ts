import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { HABITS_BUDGET_MS, NIGHTS_PER_CALL, habitsOutcome, runHabitsClock } from "./clock";

// Habits' part of Rahat's clock: it calls habits_nightly() until nobody is
// behind, a call does nothing, a call fails or its time is up, and adds the
// counts up. The night's work itself is the database's, tested against the
// plain rule in lib/habits/nightly.integration.test.ts.

type Answer = { data: unknown; error: { code: string; message: string } | null };

function dbAnswering(...answers: Answer[]) {
  const rpc = vi.fn(async () => answers.shift() ?? { data: null, error: { code: "XX000", message: "no more answers" } });
  return { db: { rpc } as unknown as SupabaseClient<Database>, rpc };
}

const night = (counts: Partial<Record<"nights" | "people" | "behind" | "visitsDeleted" | "leaversRemoved", number>>): Answer => ({
  data: { nights: 0, people: 0, behind: 0, visitsDeleted: 0, leaversRemoved: 0, ...counts },
  error: null,
});

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("runHabitsClock", () => {
  it("makes one capped call when nobody is behind, and reports its counts", async () => {
    const { db, rpc } = dbAnswering(night({ nights: 30, people: 30, visitsDeleted: 120, leaversRemoved: 2 }));

    const counts = await runHabitsClock(db);

    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("habits_nightly", { p_max: NIGHTS_PER_CALL });
    expect(counts).toEqual({ nights: 30, people: 30, behind: 0, visitsDeleted: 120, leaversRemoved: 2, calls: 1, callsFailed: 0 });
    expect(habitsOutcome(counts)).toBe("ok");
  });

  it("calls again while someone is behind, adding the counts up and keeping the last behind", async () => {
    const { db, rpc } = dbAnswering(
      night({ nights: 500, people: 40, behind: 12 }),
      night({ nights: 500, people: 12, behind: 3 }),
      night({ nights: 80, people: 3, behind: 0, visitsDeleted: 900 }),
    );

    const counts = await runHabitsClock(db);

    expect(rpc).toHaveBeenCalledTimes(3);
    expect(counts).toEqual({ nights: 1080, people: 55, behind: 0, visitsDeleted: 900, leaversRemoved: 0, calls: 3, callsFailed: 0 });
  });

  it("stops when a call summarises nothing, so a stuck night cannot spin the run", async () => {
    const { db, rpc } = dbAnswering(night({ nights: 0, behind: 5 }), night({ nights: 10 }));

    const counts = await runHabitsClock(db);

    expect(rpc).toHaveBeenCalledTimes(1);
    expect(counts.behind).toBe(5);
    expect(habitsOutcome(counts)).toBe("partial");
  });

  it("stops starting calls once its time is up, and says someone is still behind", async () => {
    // Each call takes 20 seconds of a 30-second budget.
    let t = 0;
    const answers = [night({ nights: 500, behind: 9 }), night({ nights: 500, behind: 4 }), night({ nights: 500, behind: 1 })];
    const rpc = vi.fn(async () => {
      t += 20_000;
      return answers.shift()!;
    });
    const db = { rpc } as unknown as SupabaseClient<Database>;

    const counts = await runHabitsClock(db, { now: () => t, budgetMs: 30_000 });

    // 20 s after the first call there is time left; 40 s after, there is not.
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(counts).toMatchObject({ nights: 1000, behind: 4, calls: 2, callsFailed: 0 });
    expect(habitsOutcome(counts)).toBe("partial");
  });

  it("starts no call after the moment the route gives, even with budget left, and calls that partial", async () => {
    let t = 100_000;
    const answers = [night({ nights: 500, behind: 9 }), night({ nights: 500, behind: 4 })];
    const rpc = vi.fn(async () => {
      t += 20_000;
      return answers.shift()!;
    });
    const db = { rpc } as unknown as SupabaseClient<Database>;

    // 45 seconds of budget, but the run must stop starting work at 110 s.
    const counts = await runHabitsClock(db, { now: () => t, stopBy: 110_000 });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(counts).toMatchObject({ nights: 500, behind: 9, calls: 1 });

    // Already past it: no call at all, and the run says so.
    const none = await runHabitsClock(db, { now: () => t, stopBy: 110_000 });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(none).toMatchObject({ nights: 0, calls: 0, callsFailed: 0 });
    expect(habitsOutcome(none)).toBe("partial");
  });

  it("gives itself 45 seconds by default", () => {
    expect(HABITS_BUDGET_MS).toBe(45_000);
  });

  it("counts a failed call, logs only its code and message, and stops", async () => {
    const { db, rpc } = dbAnswering(
      night({ nights: 500, behind: 2 }),
      { data: null, error: { code: "57014", message: "canceling statement due to statement timeout" } },
      night({ nights: 10 }),
    );

    const counts = await runHabitsClock(db);

    expect(rpc).toHaveBeenCalledTimes(2);
    expect(counts).toMatchObject({ nights: 500, behind: 2, calls: 2, callsFailed: 1 });
    expect(console.error).toHaveBeenCalledWith(
      "[clock] habits_nightly failed:",
      "57014",
      "canceling statement due to statement timeout",
    );
    // Some nights were done before the failure: partial, not failed.
    expect(habitsOutcome(counts)).toBe("partial");
  });

  it("calls a run whose first call failed a failed run", async () => {
    const { db } = dbAnswering({ data: null, error: { code: "42501", message: "permission denied for function habits_nightly" } });

    const counts = await runHabitsClock(db);

    expect(counts).toEqual({ nights: 0, people: 0, behind: 0, visitsDeleted: 0, leaversRemoved: 0, calls: 1, callsFailed: 1 });
    expect(habitsOutcome(counts)).toBe("failed");
  });

  it("reads a missing or odd count as none", async () => {
    const { db } = dbAnswering({ data: { nights: "7", people: null }, error: null });

    const counts = await runHabitsClock(db);

    expect(counts).toEqual({ nights: 0, people: 0, behind: 0, visitsDeleted: 0, leaversRemoved: 0, calls: 1, callsFailed: 0 });
  });
});
