import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type { Asker, AskResult } from "@/lib/jev/system-one";
import { judgeCircular, JUDGE_WORST_MS, READ_TIMEOUT_MS, READS_A_RUN, runReaderClock, saysForInformation, secondLineActBy, SHORTEST_READ_MS, summaryOf, type Lines } from "./reader";
import { STAGES } from "./judgments";

type Row = Record<string, unknown>;

/** A stand-in for the secret-key client: kept circulars, their readings, and the bucket's copies. */
function fakeDb(circulars: Row[], o: { downloadFails?: boolean } = {}) {
  const readings: Row[] = [];
  const asked: { since?: string } = {};
  const db = {
    from(table: string) {
      if (table === "board_circular_readings") {
        return { insert: (row: Row) => (readings.push(row), Promise.resolve({ error: null })) };
      }
      const q = {
        select: () => q,
        not: () => q,
        gte: (_c: string, v: string) => ((asked.since = v), q),
        order: () => q,
        limit: () =>
          Promise.resolve({
            data: circulars.map((c) => ({ ...c, board_circular_readings: readings.filter((r) => r.circular_id === c.id).map(() => ({ id: "r" })) })),
            error: null,
          }),
      };
      return q;
    },
    storage: {
      from: () => ({
        download: () =>
          Promise.resolve(o.downloadFails ? { data: null, error: { message: "gone" } } : { data: new Blob([new Uint8Array([0x25, 0x50, 0x44, 0x46])]), error: null }),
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
    expect(done).toEqual({ read: 1, failed: 0, waiting: 0 });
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
    expect(again).toEqual({ read: 0, failed: 0, waiting: 0 });
    // Only circulars kept since yesterday are read.
    expect(f.asked.since).toBe("2026-11-27T00:00:00+05:30");
  });

  it("reads only in the morning hours after the watcher, a few a run, and only while there is time", async () => {
    const noon = await runReaderClock(fakeDb([circular("a")]).db, { read: async () => LINES, asker: null, now: () => new Date("2026-11-28T06:30:00Z"), stopBy: Date.now() + 60_000, endBy: Date.now() + 170_000 });
    expect(noon).toEqual({ read: 0, failed: 0, waiting: 0 });
    const many = fakeDb(Array.from({ length: READS_A_RUN + 2 }, (_, i) => circular(`c${i}`)));
    expect(await runReaderClock(many.db, { read: async () => LINES, asker: null, now: () => SIX_AM, stopBy: Date.now() + 60_000, endBy: Date.now() + 170_000 })).toEqual({
      read: READS_A_RUN,
      failed: 0,
      waiting: 2,
    });
    const late = fakeDb([circular("a")]);
    expect(await runReaderClock(late.db, { read: async () => LINES, asker: null, now: () => SIX_AM, stopBy: Date.now() - 1, endBy: Date.now() + 170_000 })).toEqual({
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
    expect(await runReaderClock(none.db, { read, asker: null, now: () => SIX_AM, stopBy: Date.now() + 60_000, endBy: Date.now() + JUDGE_WORST_MS + 10_000 })).toEqual({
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
    expect(await runReaderClock(f.db, { read: readCircularPdf, asker: null, now: () => SIX_AM, stopBy: Date.now() + 60_000, endBy: Date.now() + 170_000 })).toEqual({ read: 0, failed: 0, waiting: 0 });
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
