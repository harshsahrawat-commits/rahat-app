import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { learnedOutcome, runLearnedClock, STAFF_PER_CALL } from "./learned-clock";

// The nightly checks for Part B of a staff member's page, on Rahat's clock:
// it reads the people not yet checked today, finds each one's lines in plain
// code and records them. Which records are listed, who reads a line and that
// a deleted line never comes back are the database's rules, tested in
// supabase/rls.integration.test.ts.

type Answer = { data: unknown; error: { code: string; message: string } | null };

function dbAnswering(handler: (fn: string, args: Record<string, unknown>) => Answer) {
  const rpc = vi.fn(async (fn: string, args: Record<string, unknown>) => handler(fn, args));
  return { db: { rpc } as unknown as SupabaseClient<Database>, rpc };
}

const sharma = {
  school_id: "school-1",
  staff_id: "sharma",
  substitutions: [
    { id: "s1", on: "2026-10-02", groupId: "maths-8b" },
    { id: "s2", on: "2026-11-03", groupId: "maths-8b" },
    { id: "s3", on: "2026-11-20", groupId: "maths-8b" },
  ],
  registers: [],
  replies: [],
};
const rao = { school_id: "school-1", staff_id: "rao", substitutions: [], registers: [], replies: [] };

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the nightly checks for Part B on Rahat's clock", () => {
  it("records Mrs Sharma's usual substitution with its three substitutions as proof, and an empty list for Mr Rao so his old lines end", async () => {
    const recorded: Record<string, unknown>[] = [];
    const { db } = dbAnswering((fn, args) => {
      if (fn === "staff_patterns_to_check") return { data: [sharma, rao], error: null };
      recorded.push(args);
      return { data: 1, error: null };
    });
    const counts = await runLearnedClock(db);
    expect(recorded).toEqual([
      { p_school: "school-1", p_staff: "sharma", p_found: [expect.objectContaining({ kind: "usual_substitution", substitution_ids: ["s1", "s2", "s3"] })] },
      { p_school: "school-1", p_staff: "rao", p_found: [] },
    ]);
    expect(counts).toEqual({ staff: 2, found: 1, failed: 0, calls: 1, callsFailed: 0, behind: false });
    expect(learnedOutcome(counts)).toBe("ok");
  });

  it("a person the database refuses is counted, passed over for the rest of the run, and the others are still recorded", async () => {
    const full = [sharma, ...Array.from({ length: STAFF_PER_CALL - 1 }, (_, i) => ({ ...rao, staff_id: `staff-${i}` }))];
    let lists = 0;
    const { db } = dbAnswering((fn, args) => {
      if (fn === "staff_patterns_to_check") {
        lists += 1;
        // The second call names Mrs Sharma first again (she has no check date), and nobody new.
        return { data: lists === 1 ? full : [sharma], error: null };
      }
      return args.p_staff === "sharma" ? { data: null, error: { code: "P0001", message: "refused" } } : { data: 0, error: null };
    });
    const counts = await runLearnedClock(db);
    expect(counts).toEqual({ staff: STAFF_PER_CALL - 1, found: 0, failed: 1, calls: 2, callsFailed: 0, behind: false });
    expect(learnedOutcome(counts)).toBe("partial");
  });

  it("a full list followed by the time running out says people still wait", async () => {
    let t = 0;
    const full = Array.from({ length: STAFF_PER_CALL }, (_, i) => ({ ...rao, staff_id: `staff-${i}` }));
    const { db } = dbAnswering((fn) => (fn === "staff_patterns_to_check" ? { data: full, error: null } : { data: 0, error: null }));
    const counts = await runLearnedClock(db, { now: () => (t += 50), budgetMs: 50 * (STAFF_PER_CALL + 1) + 10 });
    expect(counts.staff).toBe(STAFF_PER_CALL);
    expect(counts.behind).toBe(true);
    expect(learnedOutcome(counts)).toBe("partial");
  });

  it("a list the database refuses records nothing and the part has failed", async () => {
    const { db, rpc } = dbAnswering(() => ({ data: null, error: { code: "42501", message: "permission denied" } }));
    const counts = await runLearnedClock(db);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(counts).toEqual({ staff: 0, found: 0, failed: 0, calls: 1, callsFailed: 1, behind: false });
    expect(learnedOutcome(counts)).toBe("failed");
  });
});
