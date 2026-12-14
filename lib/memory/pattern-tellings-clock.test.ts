import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import {
  PATTERN_TELLING_CARD,
  TELLINGS_PER_CALL,
  patternTellingsHadWork,
  patternTellingsOutcome,
  runPatternTellingsClock,
} from "./pattern-tellings-clock";
import { tellPatternsDirect } from "./pattern-tellings";

// Telling families about pattern lines on Rahat's clock (the memory page
// plan, DB4 and check 8; Harsh's answer (b), 14 December 2026). Which lines
// are listed, which kind goes directly and who may send are the database's
// rules, tested in supabase/rls.integration.test.ts ("Pattern lines reach
// Aarav's family through Tell the parent"); here, the words the family reads
// and the counts.

type Answer = { data: unknown; error: { code?: string; message: string; hint?: string } | null };

function dbAnswering(handler: (fn: string, args: Record<string, unknown>) => Answer) {
  const rpc = vi.fn(async (fn: string, args: Record<string, unknown>) => handler(fn, args));
  return { db: { rpc } as unknown as SupabaseClient<Database>, rpc };
}

const mondays = {
  pattern_id: "p-mondays",
  school_id: "school-1",
  student_id: "aarav",
  kind: "weekday_absence",
  facts: { weekday: 1, absent: 4, of: 6 },
  first_name: "Aarav",
  full_name: "Aarav Mehta",
};
const english = {
  pattern_id: "p-english",
  school_id: "school-1",
  student_id: "aarav",
  kind: "marks_falling",
  facts: { subject: "English", scores: [52, 44, 38], max: 100 },
  first_name: "Aarav",
  full_name: "Aarav Mehta",
};

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("telling families about pattern lines on Rahat's clock", () => {
  it("Plan check 8: puts 'Absent on 4 of the last 6 Mondays' and 'English fell in each of Aarav's last three tests: 52, 44, 38' to Aarav's family, the marks line under Mrs Sharma's card title", async () => {
    const recorded: Record<string, unknown>[] = [];
    const calls: string[] = [];
    const { db } = dbAnswering((fn, args) => {
      calls.push(fn);
      if (fn === "pattern_tellings_tidy") return { data: 0, error: null };
      if (fn === "pattern_tellings_due") return { data: [mondays, english], error: null };
      recorded.push(args);
      return { data: [{ telling_id: `t-${args.p_pattern}`, telling_state: args.p_pattern === "p-mondays" ? "sent" : "offered" }], error: null };
    });

    const counts = await runPatternTellingsClock(db, { direct: true });

    // The tidy runs first, so a withdrawn question's line is listed again in the same hour.
    expect(calls.slice(0, 2)).toEqual(["pattern_tellings_tidy", "pattern_tellings_due"]);
    expect(recorded).toEqual([
      { p_pattern: "p-mondays", p_words: "Absent on 4 of the last 6 Mondays", p_send: true, p_title: "Tell Aarav Mehta's parents what the numbers show" },
      { p_pattern: "p-english", p_words: "English fell in each of Aarav's last three tests: 52, 44, 38", p_send: true, p_title: "Tell Aarav Mehta's parents what the numbers show" },
    ]);
    expect(counts).toEqual({ withdrawn: 0, listed: 2, sent: 1, offered: 1, passed: 0, failed: 0, callsFailed: 0, listFailed: false, behind: false });
    expect(patternTellingsHadWork(counts)).toBe(true);
    expect(patternTellingsOutcome(counts)).toBe("ok");
  });

  it("with direct sending switched off, lists and records every line for the Class teacher, so a line with no Class teacher is never listed", async () => {
    const sends: unknown[] = [];
    const lists: unknown[] = [];
    const { db } = dbAnswering((fn, args) => {
      if (fn === "pattern_tellings_tidy") return { data: 0, error: null };
      if (fn === "pattern_tellings_due") {
        lists.push(args);
        return { data: [mondays], error: null };
      }
      sends.push(args.p_send);
      return { data: [{ telling_id: "t", telling_state: "offered" }], error: null };
    });
    await runPatternTellingsClock(db, { direct: false });
    expect(lists).toEqual([{ p_limit: TELLINGS_PER_CALL, p_send: false }]);
    expect(sends).toEqual([false]);
  });

  it("TELL_PATTERNS_DIRECT lets plain facts go directly unless it says off", () => {
    expect(tellPatternsDirect({})).toBe(true);
    expect(tellPatternsDirect({ TELL_PATTERNS_DIRECT: "on" })).toBe(true);
    expect(tellPatternsDirect({ TELL_PATTERNS_DIRECT: " Off " })).toBe(false);
  });

  it("passes over a line that changed since the list, counts an unknown refusal as failed, and goes on to the next", async () => {
    const { db } = dbAnswering((fn, args) => {
      if (fn === "pattern_tellings_tidy") return { data: 2, error: null };
      if (fn === "pattern_tellings_due") return { data: [mondays, english, { ...mondays, pattern_id: "p-other" }], error: null };
      if (args.p_pattern === "p-mondays") return { data: null, error: { code: "23514", message: "recent", hint: "pattern_telling_recent" } };
      if (args.p_pattern === "p-english") return { data: null, error: { code: "XX000", message: "boom" } };
      return { data: [{ telling_id: "t", telling_state: "sent" }], error: null };
    });
    const counts = await runPatternTellingsClock(db, { direct: true });
    expect(counts).toEqual({ withdrawn: 2, listed: 3, sent: 1, offered: 0, passed: 1, failed: 1, callsFailed: 0, listFailed: false, behind: false });
    expect(patternTellingsOutcome(counts)).toBe("partial");
  });

  it("a failed list tells nobody and fails the step; a failed tidy still lists", async () => {
    const listDown = dbAnswering((fn) =>
      fn === "pattern_tellings_due" ? { data: null, error: { code: "57014", message: "timeout" } } : { data: 0, error: null },
    );
    const counts = await runPatternTellingsClock(listDown.db, { direct: true });
    expect(counts).toMatchObject({ listed: 0, callsFailed: 1, listFailed: true });
    expect(patternTellingsOutcome(counts)).toBe("failed");

    const tidyDown = dbAnswering((fn) => {
      if (fn === "pattern_tellings_tidy") return { data: null, error: { code: "57014", message: "timeout" } };
      if (fn === "pattern_tellings_due") return { data: [mondays], error: null };
      return { data: [{ telling_id: "t", telling_state: "sent" }], error: null };
    });
    const partly = await runPatternTellingsClock(tidyDown.db, { direct: true });
    expect(partly).toMatchObject({ sent: 1, callsFailed: 1 });
    expect(patternTellingsOutcome(partly)).toBe("partial");

    // A failed tidy with nothing to tell did all it could: partial, not failed.
    const tidyDownIdle = dbAnswering((fn) =>
      fn === "pattern_tellings_tidy" ? { data: null, error: { code: "57014", message: "timeout" } } : { data: [], error: null },
    );
    const idle = await runPatternTellingsClock(tidyDownIdle.db, { direct: true });
    expect(idle).toMatchObject({ listed: 0, callsFailed: 1, listFailed: false });
    expect(patternTellingsOutcome(idle)).toBe("partial");
  });

  it("a line whose stored facts cannot be worded counts as failed, and the next line is still told", async () => {
    const broken = { ...english, pattern_id: "p-broken", facts: { subject: "English" } };
    const recorded: unknown[] = [];
    const { db } = dbAnswering((fn, args) => {
      if (fn === "pattern_tellings_tidy") return { data: 0, error: null };
      if (fn === "pattern_tellings_due") return { data: [broken, mondays], error: null };
      recorded.push(args.p_pattern);
      return { data: [{ telling_id: "t", telling_state: "sent" }], error: null };
    });
    const counts = await runPatternTellingsClock(db, { direct: true });
    expect(recorded).toEqual(["p-mondays"]);
    expect(counts).toMatchObject({ listed: 2, sent: 1, failed: 1 });
    expect(patternTellingsOutcome(counts)).toBe("partial");
  });

  it("starts no line once the time is up, and says lines were left", async () => {
    let t = 0;
    const { db, rpc } = dbAnswering((fn) => {
      if (fn === "pattern_tellings_tidy") return { data: 0, error: null };
      if (fn === "pattern_tellings_due") return { data: [mondays, english], error: null };
      t += 6_000;
      return { data: [{ telling_id: "t", telling_state: "sent" }], error: null };
    });
    const counts = await runPatternTellingsClock(db, { direct: true, now: () => t, budgetMs: 5_000 });
    expect(rpc.mock.calls.filter(([fn]) => fn === "pattern_telling_record")).toHaveLength(1);
    expect(counts).toMatchObject({ sent: 1, behind: true });

    const late = dbAnswering(() => ({ data: 0, error: null }));
    expect(await runPatternTellingsClock(late.db, { direct: true, now: () => 10, stopBy: 10 })).toMatchObject({ behind: true, listed: 0 });
    expect(late.rpc).not.toHaveBeenCalled();
  });

  it("a full list says more lines wait for the next hour; an hour with nothing to tell does not count", async () => {
    const full = Array.from({ length: TELLINGS_PER_CALL }, (_, i) => ({ ...mondays, pattern_id: `p-${i}` }));
    const { db } = dbAnswering((fn) => {
      if (fn === "pattern_tellings_tidy") return { data: 0, error: null };
      if (fn === "pattern_tellings_due") return { data: full, error: null };
      return { data: [{ telling_id: "t", telling_state: "sent" }], error: null };
    });
    expect(await runPatternTellingsClock(db, { direct: true })).toMatchObject({ sent: TELLINGS_PER_CALL, behind: true });

    const idle = dbAnswering((fn) => (fn === "pattern_tellings_due" ? { data: [], error: null } : { data: 0, error: null }));
    expect(patternTellingsHadWork(await runPatternTellingsClock(idle.db, { direct: true }))).toBe(false);
  });

  it("the card's title names the child in full, and cuts a very long name so the title always fits the card", () => {
    expect(PATTERN_TELLING_CARD.title("Aarav Mehta")).toBe("Tell Aarav Mehta's parents what the numbers show");
    const long = PATTERN_TELLING_CARD.title(`Aarav ${"Kumar ".repeat(60)}Mehta`);
    expect(long.length).toBeLessThanOrEqual(200);
    expect(long.startsWith("Tell Aarav Kumar Kumar")).toBe(true);
    expect(long.endsWith("…'s parents what the numbers show")).toBe(true);
  });
});
