import { APIConnectionTimeoutError, APIError } from "@anthropic-ai/sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type { Asker, AskResult } from "@/lib/jev/system-one";
import { judgeCircular, KEPT_WAITING_DAYS, JUDGE_WORST_MS, READ_TIMEOUT_MS, readCircularPdf, READS_A_RUN, runReaderClock, saysForInformation, secondLineActBy, SHORTEST_READ_MS, summaryOf, type Lines, type ReaderDeps } from "./reader";
import { STAGES } from "./judgments";
import { takeClaudeRefusals } from "@/lib/claude-credit";

/** Anthropic's answer to the next reading, for the tests of the call itself; no call leaves the computer. */
const claude = vi.hoisted(() => ({ parse: vi.fn() }));
vi.mock("@anthropic-ai/sdk", async (original) => {
  const actual = await original<typeof import("@anthropic-ai/sdk")>();
  class FakeAnthropic extends actual.default {
    messages = { parse: claude.parse } as never;
  }
  return { ...actual, default: FakeAnthropic };
});

type Row = Record<string, unknown>;

/** A stand-in for the secret-key client: kept circulars, their readings, the clock's earlier runs, and the bucket's copies. */
function fakeDb(circulars: Row[], o: { downloadFails?: boolean; gone?: string[]; runs?: Array<{ started_at: string; misses: unknown }>; runsFail?: boolean; saveFails?: boolean } = {}) {
  const readings: Row[] = [];
  const asked: { since?: string; limit?: number } = {};
  const db = {
    from(table: string) {
      if (table === "board_circular_readings") {
        return { insert: (row: Row) => Promise.resolve(o.saveFails ? { error: { code: "23514", message: "refused" } } : (readings.push(row), { error: null })) };
      }
      if (table === "clock_runs") {
        const runs = { data: o.runsFail ? null : (o.runs ?? []), error: o.runsFail ? { code: "42501", message: "refused" } : null };
        return { select: () => ({ gte: () => Promise.resolve(runs) }) };
      }
      const q = {
        select: () => q,
        not: () => q,
        gte: (_c: string, v: string) => ((asked.since = v), q),
        order: () => q,
        limit: (n: number) =>
          Promise.resolve({
            data: ((asked.limit = n), circulars).filter((c) => !c.found_at || Date.parse(String(c.found_at)) >= Date.parse(asked.since!)).slice(0, n).map((c) => ({ ...c, board_circular_readings: readings.filter((r) => r.circular_id === c.id).map(() => ({ id: "r" })) })),
            error: null,
          }),
      };
      return q;
    },
    storage: {
      from: () => ({
        download: (path: string) =>
          Promise.resolve(o.downloadFails || o.gone?.includes(path) ? { data: null, error: { message: "gone" } } : { data: new Blob([new Uint8Array([0x25, 0x50, 0x44, 0x46])]), error: null }),
      }),
    },
  };
  return { db: db as unknown as SupabaseClient<Database>, readings, asked };
}

const circular = (id: string) => ({ id, title: `Circular ${id}`, published_on: "2026-11-20", file_path: `cbse/${id}.pdf` });
const LINES: Lines = {
  summary: "CBSE splits theory and internal marks.\nSchools upload both by 30 November.",
  account: "Schools must upload marks for Classes 10 and 12 by 30.11.2026.",
  lastDateQuote: "latest by 30.11.2026",
};
const asker = (answers: Partial<Record<string, number | string>>): Asker => ({
  ask: async (): Promise<AskResult> => ({
    model: "jev-1.14.0",
    requestId: null,
    answers: {
      asks: { type: "noul", noul: Number(answers.asks ?? 0) },
      action: { type: "choice", choice: String(answers.action ?? "info"), probabilities: {}, confidence: 0.9 },
      ...Object.fromEntries(STAGES.map((s) => [`stage_${s}`, { type: "noul" as const, noul: Number(answers[s] ?? 0) }])),
      every_class: { type: "noul", noul: Number(answers.every ?? 0) },
      assessment: { type: "noul", noul: Number(answers.assessment ?? 0) },
    },
  }),
});
const SIX_AM = new Date("2026-11-28T00:30:00Z"); // 06:00 in India

describe("the reader on Rahat's clock", () => {
  const key = process.env.ANTHROPIC_API_KEY;
  beforeEach(() => {
    process.env.ANTHROPIC_API_KEY = "test-key";
  });
  afterEach(() => {
    if (key === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = key;
  });

  it("reads each new circular's copy once, and keeps its lines, the date from its words and JEV's judgments", async () => {
    const f = fakeDb([circular("a")]);
    const done = await runReaderClock(f.db, {
      read: async () => LINES,
      asker: asker({ asks: 0.97, action: "by_date", secondary: 0.9, senior_secondary: 0.9, assessment: 0.95 }),
      now: () => SIX_AM,
      stopBy: Date.now() + 60_000, endBy: Date.now() + 170_000,
    });
    expect(done).toMatchObject({ read: 1, failed: 0, waiting: 0 });
    expect(f.readings).toEqual([
      expect.objectContaining({
        circular_id: "a",
        summary: LINES.summary,
        action: "by_date",
        act_by: "2026-11-30",
        stages: ["secondary", "senior_secondary"],
        every_class: false,
        about_assessment: true,
        model: "claude-sonnet-5-5",
        judgments: expect.objectContaining({ last_date_quote: "latest by 30.11.2026", model: "jev-1.14.0" }),
      }),
    ]);
    // Read again the same morning: nothing new.
    const again = await runReaderClock(f.db, { read: async () => LINES, asker: null, now: () => SIX_AM, stopBy: Date.now() + 60_000, endBy: Date.now() + 170_000 });
    expect(again).toMatchObject({ read: 0, failed: 0, waiting: 0 });
    // Only circulars kept in the last fourteen days, today counted, are read (#1812).
    expect(f.asked.since).toBe("2026-11-15T00:00:00+05:30");
    // The watcher keeps fifteen a day at most, so none of the fourteen days' is left out of the list.
    expect(f.asked.limit).toBe(14 * 15);
  });

  it("reads only in the morning hours after the watcher, a few a run, and only while there is time", async () => {
    const noon = await runReaderClock(fakeDb([circular("a")]).db, { read: async () => LINES, asker: null, now: () => new Date("2026-11-28T06:30:00Z"), stopBy: Date.now() + 60_000, endBy: Date.now() + 170_000 });
    expect(noon).toMatchObject({ read: 0, failed: 0, waiting: 0 });
    const many = fakeDb(Array.from({ length: READS_A_RUN + 2 }, (_, i) => circular(`c${i}`)));
    expect(await runReaderClock(many.db, { read: async () => LINES, asker: null, now: () => SIX_AM, stopBy: Date.now() + 60_000, endBy: Date.now() + 170_000 })).toMatchObject({
      read: READS_A_RUN,
      failed: 0,
      waiting: 2,
    });
    const late = fakeDb([circular("a")]);
    expect(await runReaderClock(late.db, { read: async () => LINES, asker: null, now: () => SIX_AM, stopBy: Date.now() - 1, endBy: Date.now() + 170_000 })).toMatchObject({
      read: 0,
      failed: 0,
      waiting: 1,
    });
  });

  it("gives each reading only the time the run has left, and starts none it cannot finish", async () => {
    const given: number[] = [];
    const read = async (_pdf: Uint8Array, _c: unknown, timeoutMs?: number) => (given.push(timeoutMs!), LINES);
    const roomy = fakeDb([circular("a")]);
    await runReaderClock(roomy.db, { read, asker: null, now: () => SIX_AM, stopBy: Date.now() + 60_000, endBy: Date.now() + 170_000 });
    expect(given[0]).toBe(READ_TIMEOUT_MS);
    const tight = fakeDb([circular("a")]);
    await runReaderClock(tight.db, { read, asker: null, now: () => SIX_AM, stopBy: Date.now() + 60_000, endBy: Date.now() + JUDGE_WORST_MS + 35_000 });
    expect(given[1]).toBeLessThan(READ_TIMEOUT_MS);
    expect(given[1]).toBeGreaterThanOrEqual(SHORTEST_READ_MS);
    const none = fakeDb([circular("a")]);
    expect(await runReaderClock(none.db, { read, asker: null, now: () => SIX_AM, stopBy: Date.now() + 60_000, endBy: Date.now() + JUDGE_WORST_MS + 10_000 })).toMatchObject({
      read: 0,
      failed: 0,
      waiting: 1,
    });
    expect(given).toHaveLength(2);
  });

  it("counts a copy it cannot open, or a reading Claude could not give, as failed, and keeps nothing for it", async () => {
    const gone = fakeDb([circular("a")], { downloadFails: true });
    expect((await runReaderClock(gone.db, { read: async () => LINES, asker: null, now: () => SIX_AM, stopBy: Date.now() + 60_000, endBy: Date.now() + 170_000 })).failed).toBe(1);
    const unread = fakeDb([circular("a")]);
    expect((await runReaderClock(unread.db, { read: async () => null, asker: null, now: () => SIX_AM, stopBy: Date.now() + 60_000, endBy: Date.now() + 170_000 })).failed).toBe(1);
    expect(unread.readings).toEqual([]);
  });

  it("does nothing without Anthropic's key", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const f = fakeDb([circular("a")]);
    const { readCircularPdf } = await import("./reader");
    expect(await runReaderClock(f.db, { read: readCircularPdf, asker: null, now: () => SIX_AM, stopBy: Date.now() + 60_000, endBy: Date.now() + 170_000 })).toMatchObject({ read: 0, failed: 0, waiting: 0 });
  });
});

// #1812: on 23 December 2026 production's Anthropic account had no credit, so
// every reading of the circulars kept on the 22nd failed, and from the 24th
// they would have stayed title-only for good.
describe("a circular Rahat could not read through no fault of its own", () => {
  const run = (f: ReturnType<typeof fakeDb>, day: string, read: ReaderDeps["read"], hour = "00:30") =>
    runReaderClock(f.db, { read, asker: null, now: () => new Date(`${day}T${hour}:00Z`), stopBy: Date.now() + 60_000, endBy: Date.now() + 170_000 });
  /** Kept on 22 December at 2:38 PM in India, as the first five were. */
  const kept22 = (id: string) => ({ ...circular(id), found_at: "2026-12-22T09:08:00Z" });
  const key = process.env.ANTHROPIC_API_KEY;
  beforeEach(() => {
    process.env.ANTHROPIC_API_KEY = "test-key";
    vi.spyOn(console, "error").mockImplementation(() => {});
    claude.parse.mockReset();
    takeClaudeRefusals();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    if (key === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = key;
  });

  it("the circulars kept on 22 December, whose readings failed on the 23rd for want of credit, are read on 24 December once credit is back", async () => {
    // The 23rd's runs were before this was built: they kept counts only, with no word of which circular failed.
    const f = fakeDb(["a", "b"].map(kept22), { runs: [0, 1, 2, 3].map((h) => ({ started_at: `2026-12-23T0${h}:07:00Z`, misses: null })) });
    expect(await run(f, "2026-12-24", async () => LINES)).toMatchObject({ read: 2, failed: 0, waiting: 0 });
    expect(f.readings.map((r) => r.circular_id)).toEqual(["a", "b"]);
  });

  it("waits fourteen days for credit: read on 4 January, no longer tried on 5 January", async () => {
    expect(KEPT_WAITING_DAYS).toBe(14);
    expect(await run(fakeDb([kept22("a")]), "2027-01-04", async () => LINES)).toMatchObject({ read: 1 });
    expect(await run(fakeDb([kept22("a")]), "2027-01-05", async () => LINES)).toMatchObject({ read: 0, failed: 0, waiting: 0 });
  });

  it("stops the hour's readings at the first refusal for want of credit, a bad key or too many calls, and holds none of them against a circular", async () => {
    for (const trouble of ["credit", "setup", "busy"] as const) {
      const read = vi.fn(async () => ({ trouble }));
      const f = fakeDb(["a", "b", "c"].map(kept22));
      expect(await run(f, "2026-12-24", read)).toEqual({ read: 0, failed: 1, waiting: 2, misses: { a: trouble }, trouble });
      expect(read).toHaveBeenCalledTimes(1);
    }
  });

  it("goes on to the next circular when one got no answer: Anthropic down, no answer in time, or only a short time left to give it", async () => {
    for (const trouble of ["down", "slow", "short"] as const) {
      const read = vi.fn(async (_pdf: Uint8Array, c: { title: string }) => (c.title === "Circular a" ? { trouble } : LINES));
      const f = fakeDb(["a", "b"].map(kept22));
      expect(await run(f, "2026-12-24", read)).toEqual({ read: 1, failed: 1, waiting: 0, misses: { a: trouble }, trouble });
    }
  });

  it("three mornings of no credit, a bad key, too many calls and Anthropic down, twelve tries in all, count for nothing: the circular is read in the next hour", async () => {
    const met = ["credit", "setup", "busy", "down", "short"];
    const runs = ["2026-12-23", "2026-12-24", "2026-12-25"].flatMap((day, d) => [0, 1, 2, 3].map((h) => ({ started_at: `${day}T0${h}:07:00Z`, misses: { a: met[(d * 4 + h) % met.length] } })));
    expect(runs).toHaveLength(12);
    expect(await run(fakeDb([kept22("a")], { runs }), "2026-12-26", async () => LINES)).toMatchObject({ read: 1, failed: 0 });
    // Each alone, too: none of the five may count by itself.
    for (const one of met) {
      const same = runs.map((r) => ({ ...r, misses: { a: one } }));
      expect(await run(fakeDb([kept22("a")], { runs: same }), "2026-12-26", async () => LINES)).toMatchObject({ read: 1, failed: 0 });
    }
  });

  it("a reading the database refuses to keep counts as the circular's own failure, so it is paid for on two mornings and no more", async () => {
    const read = vi.fn(async () => LINES);
    const first = await run(fakeDb([kept22("a")], { saveFails: true }), "2026-12-23", read);
    expect(first).toEqual({ read: 0, failed: 1, waiting: 0, misses: { a: "own" }, trouble: null });
    const runs = ["2026-12-23", "2026-12-24"].map((day) => ({ started_at: `${day}T00:07:00Z`, misses: first.misses }));
    expect(await run(fakeDb([kept22("a")], { runs, saveFails: true }), "2026-12-25", read)).toMatchObject({ failed: 0 });
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("a circular given only the short end of a run, and cut off, is tried again in the next hour of the same morning", async () => {
    const f = fakeDb([kept22("a")], { runs: [{ started_at: "2026-12-24T00:07:00Z", misses: { a: "short" } }] });
    expect(await run(f, "2026-12-24", async () => LINES, "01:07")).toMatchObject({ read: 1 });
  });

  it("drops a circular Claude itself could not read after two mornings of tries, and still reads the others", async () => {
    const refuses = async (_pdf: Uint8Array, c: { title: string }) => (c.title === "Circular a" ? null : LINES);
    const first = fakeDb(["a", "b"].map(kept22));
    expect(await run(first, "2026-12-23", refuses)).toEqual({ read: 1, failed: 1, waiting: 0, misses: { a: "own" }, trouble: null });

    const morning = (day: string) => [0, 1, 2, 3].map((h) => ({ started_at: `${day}T0${h}:07:00Z`, misses: { a: "own" } }));
    // The second morning, its last hour: tried again.
    const second = fakeDb([kept22("a")], { runs: [...morning("2026-12-23"), ...morning("2026-12-24").slice(0, 3)] });
    expect(await run(second, "2026-12-24", refuses, "03:00")).toMatchObject({ failed: 1, misses: { a: "own" } });
    // The third: left alone, shown by its title.
    const read = vi.fn(async () => LINES);
    const third = fakeDb(["a", "b"].map(kept22), { runs: [...morning("2026-12-23"), ...morning("2026-12-24")] });
    expect(await run(third, "2026-12-25", read)).toMatchObject({ read: 1, waiting: 0 });
    expect(third.readings.map((r) => r.circular_id)).toEqual(["b"]);
  });

  it("reads the circulars that never failed first, so five that Claude cannot read never hold up a sixth", async () => {
    const f = fakeDb(["a", "b", "c", "d", "e", "f"].map(kept22), { runs: [{ started_at: "2026-12-24T00:07:00Z", misses: { a: "own", b: "own", c: "own", d: "own", e: "own" } }] });
    await run(f, "2026-12-24", async (_pdf, c) => (c.title === "Circular f" ? LINES : null), "01:07");
    expect(f.readings.map((r) => r.circular_id)).toEqual(["f"]);
  });

  it("one circular Claude cannot be asked about does not hold up the newer ones: the next hour starts with those", async () => {
    for (const trouble of ["busy", "down", "slow"] as const) {
      const f = fakeDb(["a", "b"].map(kept22), { runs: [{ started_at: "2026-12-24T00:07:00Z", misses: { a: trouble } }] });
      await run(f, "2026-12-24", async (_pdf, c) => (c.title === "Circular b" ? LINES : { trouble }), "01:07");
      expect(f.readings.map((r) => r.circular_id)).toEqual(["b"]);
    }
    // Both tried before: the one tried longest ago goes first.
    const asked: string[] = [];
    const both = fakeDb(["a", "b"].map(kept22), { runs: [{ started_at: "2026-12-24T01:07:00Z", misses: { a: "busy" } }, { started_at: "2026-12-24T00:07:00Z", misses: { b: "busy" } }] });
    await run(both, "2026-12-24", async (_pdf, c) => (asked.push(c.title), { trouble: "busy" }), "02:07");
    expect(asked).toEqual(["Circular b"]);
  });

  it("two mornings when Anthropic hangs do not drop a circular: one that got no answer in time is tried once a morning, and read on the third", async () => {
    const hung = [{ started_at: "2026-12-24T00:07:00Z", misses: { a: "slow" } }, { started_at: "2026-12-25T00:07:00Z", misses: { a: "slow" } }];
    const read = vi.fn(async () => LINES);
    expect(await run(fakeDb([kept22("a")], { runs: hung }), "2026-12-25", read, "01:07")).toMatchObject({ read: 0 });
    expect(read).not.toHaveBeenCalled();
    expect(await run(fakeDb([kept22("a")], { runs: hung }), "2026-12-26", read)).toMatchObject({ read: 1 });
  });

  it("pays for a circular that never gets an answer in time at most eight times, as before", async () => {
    const mornings = (n: number) => Array.from({ length: n }, (_, i) => ({ started_at: `2026-12-${23 + i}T00:07:00Z`, misses: { a: "slow" } }));
    const read = vi.fn(async () => ({ trouble: "slow" as const }));
    expect(await run(fakeDb([kept22("a")], { runs: mornings(7) }), "2026-12-30", read)).toMatchObject({ failed: 1, misses: { a: "slow" } });
    expect(await run(fakeDb([kept22("a")], { runs: mornings(8) }), "2026-12-31", read)).toMatchObject({ failed: 0 });
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("a copy that cannot be opened is not held against the circular, and takes no other circular's turn", async () => {
    const ids = ["a", "b", "c", "d", "e", "f"];
    const f = fakeDb(ids.map(kept22), { gone: ids.slice(0, 5).map((id) => `cbse/${id}.pdf`) });
    expect(await run(f, "2026-12-24", async () => LINES)).toEqual({ read: 1, failed: 5, waiting: 0, misses: {}, trouble: null });
  });

  it("reads nothing in an hour the earlier tries cannot be read, so a circular already given up is not paid for again", async () => {
    const read = vi.fn(async () => LINES);
    expect(await run(fakeDb([kept22("a")], { runsFail: true }), "2026-12-24", read)).toMatchObject({ read: 0, failed: 1, waiting: 1 });
    expect(read).not.toHaveBeenCalled();
  });

  it("tells Claude's refusal for want of credit from an answer about the circular", async () => {
    const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46]);
    const c = { title: "t", publishedOn: null };
    const answered = (status: number, message: string) => APIError.generate(status, { type: "error", error: { type: "invalid_request_error", message } }, undefined, new Headers());
    claude.parse.mockRejectedValueOnce(answered(400, "Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits."));
    expect(await readCircularPdf(pdf, c)).toEqual({ trouble: "credit" });
    expect(takeClaudeRefusals()).toEqual({ credit: 1, setup: 0 });
    claude.parse.mockRejectedValueOnce(answered(400, "The PDF specified was not valid."));
    expect(await readCircularPdf(pdf, c)).toBeNull();
    claude.parse.mockResolvedValueOnce({ stop_reason: "refusal", parsed_output: null });
    expect(await readCircularPdf(pdf, c)).toBeNull();
    // No answer in the full time says neither: a long circular, or Anthropic hanging.
    // Cut off before it, the run was short, whatever the circular is.
    claude.parse.mockRejectedValueOnce(new APIConnectionTimeoutError());
    expect(await readCircularPdf(pdf, c)).toEqual({ trouble: "slow" });
    claude.parse.mockRejectedValueOnce(new APIConnectionTimeoutError());
    expect(await readCircularPdf(pdf, c, SHORTEST_READ_MS)).toEqual({ trouble: "short" });
    claude.parse.mockRejectedValueOnce(new APIConnectionTimeoutError());
    expect(await readCircularPdf(pdf, c, READ_TIMEOUT_MS - 1)).toEqual({ trouble: "short" });
  });
});

describe("the reading's parts", () => {
  it("keeps the first two lines, tidied, within the table's 600 characters", () => {
    expect(summaryOf(["  One.  ", "", "Two   words.", "Three."])).toBe("One.\nTwo words.");
    expect(summaryOf(["", " "])).toBeNull();
    expect(summaryOf(["x".repeat(700)])!.length).toBe(600);
  });

  it("falls back to what code can tell when JEV fails or there is no judge", async () => {
    const failing: Asker = { ask: async () => Promise.reject(new Error("JEV is down")) };
    const c = { title: "t", publishedOn: "2026-11-20" };
    expect(await judgeCircular(failing, c, LINES)).toMatchObject({ action: "by_date", actBy: "2026-11-30", stages: [] });
    expect(await judgeCircular(null, c, { ...LINES, lastDateQuote: null })).toMatchObject({ action: "info", actBy: null });
  });

  it("takes the reader's own For information over the judge, and keeps the judge's Classes", async () => {
    const c = { title: "t", publishedOn: "2026-11-20" };
    const info = { ...LINES, summary: "A press release on a webinar.\nFor information: schools need do nothing." };
    expect(await judgeCircular(asker({ asks: 0.9, action: "no_date", secondary: 0.9 }), c, info)).toMatchObject({
      action: "info",
      actBy: null,
      stages: ["secondary"],
    });
  });

  it("reads the date from the second line when the quote holds none, only when the judge reads a date", async () => {
    const c = { title: "t", publishedOn: "2026-11-01" };
    const lines = {
      ...LINES,
      summary: "Practicals for winter-bound schools.\nSchools must hold them from 9 November 2026 to 19 December 2026 and upload marks by then.",
      lastDateQuote: "The uploading of marks shall be completed by last date of practical examinations.",
    };
    expect(await judgeCircular(asker({ asks: 0.99, action: "by_date" }), c, lines)).toMatchObject({ action: "by_date", actBy: "2026-12-19" });
    expect(await judgeCircular(asker({ asks: 0.99, action: "no_date" }), c, lines)).toMatchObject({ action: "no_date", actBy: null });
    // Without a judge only the quote counts.
    expect(await judgeCircular(null, c, lines)).toMatchObject({ action: "info", actBy: null });
  });

  it("keeps the deadline of a circular whose second line says For information and necessary action", async () => {
    const c = { title: "t", publishedOn: "2026-10-01" };
    const lines = { ...LINES, summary: "Registration for the board examinations.\nFor information and necessary action: schools must register students by 21.10.2026.", lastDateQuote: "register the students by 21.10.2026" };
    expect(saysForInformation(lines.summary)).toBe(false);
    expect(await judgeCircular(asker({ asks: 0.99, action: "by_date" }), c, lines)).toMatchObject({ action: "by_date", actBy: "2026-10-21" });
  });

  it("takes no date from a second line that names two dates that are not one span", async () => {
    const c = { title: "t", publishedOn: "2026-10-01" };
    const lines = {
      ...LINES,
      summary: "Lists of candidates.\nSchools must send the lists by 21 October 2026 for the examinations from 15 February 2027.",
      lastDateQuote: "by the last date",
    };
    expect(await judgeCircular(asker({ asks: 0.99, action: "by_date" }), c, lines)).toMatchObject({ action: "no_date", actBy: null });
    expect(secondLineActBy("Schools must hold them from 09.11.2026 to 19.12.2026.", "2026-11-01")).toBe("2026-12-19");
    expect(secondLineActBy("Schools must apply by 30 November 2026.", "2026-11-01")).toBe("2026-11-30");
  });
});
