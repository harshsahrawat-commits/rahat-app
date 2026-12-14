import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { CHILDREN_PER_CALL, patternsOutcome, runPatternsClock } from "./patterns-clock";

// The nightly checks' part of Rahat's clock: it reads the children not yet
// checked today, finds each one's patterns in plain code and records them.
// Which children are listed, and who then reads a pattern, is the database's
// rule, tested in supabase/rls.integration.test.ts.

type Answer = { data: unknown; error: { code: string; message: string } | null };

/** The rules read answers `rules` (no rules unless a test gives some); every other call goes to the handler. */
function dbAnswering(handler: (fn: string, args: Record<string, unknown>) => Answer, rules: Answer = { data: [], error: null }) {
  const rpc = vi.fn(async (fn: string, args: Record<string, unknown>) => (fn === "child_attendance_rules_to_check" ? rules : handler(fn, args)));
  return { db: { rpc } as unknown as SupabaseClient<Database>, rpc };
}

const aarav = {
  school_id: "school-1",
  student_id: "aarav",
  first_name: "Aarav",
  marks: [
    { id: "m1", subjectId: "maths", subjectName: "Maths", on: "2026-11-02", obtained: 52, max: 100 },
    { id: "m2", subjectId: "maths", subjectName: "Maths", on: "2026-11-16", obtained: 44, max: 100 },
    { id: "m3", subjectId: "maths", subjectName: "Maths", on: "2026-12-01", obtained: 38, max: 100 },
  ],
  attendance: [],
};
const meera = { school_id: "school-1", student_id: "meera", first_name: "Meera", marks: [], attendance: [] };

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the nightly checks on Rahat's clock", () => {
  it("records Aarav's falling Maths with its three marks as proof, and an empty list for Meera so her old lines end", async () => {
    const recorded: Record<string, unknown>[] = [];
    const { db } = dbAnswering((fn, args) => {
      if (fn === "child_patterns_to_check") return { data: [aarav, meera], error: null };
      recorded.push(args);
      return { data: 1, error: null };
    });

    const counts = await runPatternsClock(db);

    expect(recorded).toEqual([
      {
        p_school: "school-1",
        p_student: "aarav",
        p_found: [expect.objectContaining({ kind: "marks_falling", key: "marks_falling:maths", mark_ids: ["m1", "m2", "m3"] })],
      },
      { p_school: "school-1", p_student: "meera", p_found: [] },
    ]);
    // A list shorter than asked holds every child waiting today: no second call.
    expect(counts).toEqual({ children: 2, found: 1, failed: 0, calls: 1, callsFailed: 0, behind: false });
    expect(patternsOutcome(counts)).toBe("ok");
  });

  it("Aarav, present on 88 of 125 days under his Class's 75% rule, is recorded below the rule with all 125 days as proof", async () => {
    // One mark a day from 1 July, the first 88 present.
    const days = Array.from({ length: 125 }, (_, i) => ({
      id: `a${String(i).padStart(3, "0")}`,
      day: new Date(Date.UTC(2026, 6, 1 + i)).toISOString().slice(0, 10),
      status: i < 88 ? "present" : "absent",
    }));
    const recorded: Record<string, unknown>[] = [];
    const { db, rpc } = dbAnswering(
      (fn, args) => {
        if (fn === "child_patterns_to_check") return { data: [{ ...aarav, marks: [] }, meera], error: null };
        recorded.push(args);
        return { data: 1, error: null };
      },
      { data: [{ student_id: "aarav", rule_id: "rule-75", min_percent: 75, counted_until: "2027-01-01", attendance: days }], error: null },
    );

    const counts = await runPatternsClock(db, { today: "2027-01-05" });

    expect(rpc.mock.calls.find(([fn]) => fn === "child_attendance_rules_to_check")?.[1]).toEqual({ p_students: ["aarav", "meera"] });
    expect(recorded[0].p_found).toEqual([
      expect.objectContaining({ kind: "attendance_below_rule", key: "attendance_below_rule", attendance_ids: days.map((d) => d.id) }),
    ]);
    expect((recorded[0].p_found as { facts: unknown }[])[0].facts).toEqual({ rule_id: "rule-75", min_percent: 75, percent: 70.4, present: 88, marked: 125, until: "2027-01-01" });
    expect(recorded[1]).toEqual({ p_school: "school-1", p_student: "meera", p_found: [] });
    expect(counts).toEqual({ children: 2, found: 1, failed: 0, calls: 1, callsFailed: 0, behind: false });
  });

  it("when the rules can't be read, no child is recorded, so no line under a rule is ended by mistake", async () => {
    const { db, rpc } = dbAnswering(
      (fn) => (fn === "child_patterns_to_check" ? { data: [aarav, meera], error: null } : { data: 1, error: null }),
      { data: null, error: { code: "42501", message: "denied" } },
    );
    const counts = await runPatternsClock(db);
    expect(rpc.mock.calls.filter(([fn]) => fn === "child_patterns_record")).toHaveLength(0);
    expect(counts).toEqual({ children: 0, found: 0, failed: 0, calls: 1, callsFailed: 1, behind: false });
    expect(patternsOutcome(counts)).toBe("failed");
  });

  it("when the time runs out while the children are listed, the year's rules and marks are not read", async () => {
    let t = 0;
    const { db, rpc } = dbAnswering(() => ({ data: [aarav, meera], error: null }));
    // The first look at the clock is before the list; by the next the time is up.
    const counts = await runPatternsClock(db, { now: () => (t += 100), budgetMs: 150 });
    expect(rpc.mock.calls.map(([fn]) => fn)).toEqual(["child_patterns_to_check"]);
    expect(counts.behind).toBe(true);
  });

  it("a full list of children followed by the time running out says children still wait", async () => {
    let t = 0;
    const full = Array.from({ length: CHILDREN_PER_CALL }, (_, i) => ({ ...meera, student_id: `child-${i}` }));
    const { db, rpc } = dbAnswering((fn) => (fn === "child_patterns_to_check" ? { data: full, error: null } : { data: 0, error: null }));
    // Each child takes 0.05 s; the time is up just after the 200th.
    const counts = await runPatternsClock(db, { now: () => (t += 50), budgetMs: 50 * (CHILDREN_PER_CALL + 1) + 10 });
    expect(rpc.mock.calls.filter(([fn]) => fn === "child_patterns_to_check")).toHaveLength(1);
    expect(counts.children).toBe(CHILDREN_PER_CALL);
    expect(counts.behind).toBe(true);
    expect(patternsOutcome(counts)).toBe("partial");
  });

  it("an hour whose time is already up before the checks start says children wait, not that all were checked", async () => {
    const { db, rpc } = dbAnswering(() => ({ data: [aarav], error: null }));
    const counts = await runPatternsClock(db, { now: () => 1000, stopBy: 500 });
    expect(rpc).not.toHaveBeenCalled();
    expect(counts).toEqual({ children: 0, found: 0, failed: 0, calls: 0, callsFailed: 0, behind: true });
    expect(patternsOutcome(counts)).toBe("partial");
  });

  it("a refused child listed again in the same hour is passed over and counted once, and the children after her are checked", async () => {
    // The list names refused Aarav first each time, then the next children waiting.
    const rest = Array.from({ length: CHILDREN_PER_CALL + 5 }, (_, i) => ({ ...meera, student_id: `child-${i}` }));
    const done = new Set<string>();
    const asked: number[] = [];
    const { db } = dbAnswering((fn, args) => {
      if (fn === "child_patterns_to_check") {
        const limit = args.p_limit as number;
        asked.push(limit);
        return { data: [aarav, ...rest.filter((c) => !done.has(c.student_id))].slice(0, limit), error: null };
      }
      if (args.p_student === "aarav") return { data: null, error: { code: "P0001", message: "refused" } };
      done.add(args.p_student as string);
      return { data: 0, error: null };
    });
    const counts = await runPatternsClock(db);
    expect(asked).toEqual([CHILDREN_PER_CALL, CHILDREN_PER_CALL + 1]);
    expect(counts.failed).toBe(1);
    expect(counts.children).toBe(CHILDREN_PER_CALL + 5);
    expect(counts.behind).toBe(false);
  });

  it("asks for a capped number of children and stops once a call lists none", async () => {
    const { db, rpc } = dbAnswering(() => ({ data: [], error: null }));
    const counts = await runPatternsClock(db);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("child_patterns_to_check", { p_limit: CHILDREN_PER_CALL });
    expect(counts).toEqual({ children: 0, found: 0, failed: 0, calls: 1, callsFailed: 0, behind: false });
  });

  it("a child whose record is refused is counted and the others go on; the next hour tries her again", async () => {
    const { db } = dbAnswering((fn, args) => {
      if (fn === "child_patterns_to_check") return { data: [aarav, meera], error: null };
      return args.p_student === "aarav" ? { data: null, error: { code: "P0001", message: "refused" } } : { data: 0, error: null };
    });
    const counts = await runPatternsClock(db);
    expect(counts.failed).toBe(1);
    expect(counts.children).toBe(1);
    expect(patternsOutcome(counts)).toBe("partial");
  });

  it("stops starting new children when its time is up, and says some wait", async () => {
    let t = 0;
    const { db, rpc } = dbAnswering((fn) => (fn === "child_patterns_to_check" ? { data: [aarav, meera], error: null } : { data: 1, error: null }));
    const counts = await runPatternsClock(db, { now: () => (t += 1000), budgetMs: 2500 });
    expect(rpc.mock.calls.filter(([fn]) => fn === "child_patterns_record")).toHaveLength(1);
    expect(counts.behind).toBe(true);
    expect(patternsOutcome(counts)).toBe("partial");
  });

  it("a failed list is a failed run when nothing was checked", async () => {
    const { db } = dbAnswering(() => ({ data: null, error: { code: "42501", message: "denied" } }));
    const counts = await runPatternsClock(db);
    expect(counts).toEqual({ children: 0, found: 0, failed: 0, calls: 1, callsFailed: 1, behind: false });
    expect(patternsOutcome(counts)).toBe("failed");
  });
});
