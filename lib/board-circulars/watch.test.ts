import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { boardOutcome, looksLikePdf, MOST_A_DAY, readAtMost, recentEntries, runBoardClock, type FileAnswer, type PageAnswer } from "./watch";

type Row = Record<string, unknown>;

/** A stand-in for the secret-key client: the two tables and the bucket the watcher touches, in memory. */
function fakeDb(start: { checks?: Row[]; circulars?: Row[] } = {}) {
  const tables: Record<string, Row[]> = { board_checks: [...(start.checks ?? [])], board_circulars: [...(start.circulars ?? [])] };
  const uploads: string[] = [];
  const fail = { insertCircular: false, upload: false };
  const db = {
    from(table: string) {
      const filters: ((r: Row) => boolean)[] = [];
      let order: string | null = null;
      const q = {
        select: () => q,
        eq: (col: string, v: unknown) => (filters.push((r) => r[col] === v), q),
        in: (col: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[col])), q),
        order: (col: string) => ((order = col), q),
        limit: (n: number) => {
          let rows = tables[table]!.filter((r) => filters.every((f) => f(r)));
          if (order) rows = [...rows].sort((a, b) => String(b[order!]).localeCompare(String(a[order!])));
          return Promise.resolve({ data: rows.slice(0, n), error: null });
        },
        then: (resolve: (v: unknown) => void) => resolve({ data: tables[table]!.filter((r) => filters.every((f) => f(r))), error: null }),
        insert: (row: Row) => {
          if (table === "board_circulars" && fail.insertCircular) return Promise.resolve({ error: { code: "23505", message: "duplicate" } });
          tables[table]!.push({ checked_at: new Date().toISOString(), ...row });
          return Promise.resolve({ error: null });
        },
      };
      return q;
    },
    storage: {
      from: () => ({
        upload: (path: string) => {
          if (fail.upload) return Promise.resolve({ error: { message: "storage down" } });
          uploads.push(path);
          return Promise.resolve({ error: null });
        },
      }),
    },
  };
  return { db: db as unknown as SupabaseClient<Database>, tables, uploads, fail };
}

const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]);
const NOON = new Date("2026-11-28T06:30:00Z"); // 12:00 in India

const page = (items: string) =>
  `<h2>Latest @ CBSE</h2><ul>${items}</ul>`;
const item = (file: string, title: string, date: string | null) =>
  `<li class="list-new"><a href="https://www.cbse.gov.in/cbsenew/documents/${file}">${title} (1 MB)</a> ${date ?? ""}</li>`;

function deps(answer: PageAnswer, files: Record<string, FileAnswer> = {}, now = NOON) {
  const asked: { etags: (string | null)[]; files: string[] } = { etags: [], files: [] };
  return {
    asked,
    deps: {
      fetchPage: async (etag: string | null) => (asked.etags.push(etag), answer),
      fetchFile: async (url: string) => (asked.files.push(url), files[url] ?? ({ kind: "file", bytes: PDF } as FileAnswer)),
      now: () => now,
      stopBy: Date.now() + 60_000,
    },
  };
}

describe("the watcher of CBSE's circulars", () => {
  it("keeps each circular of the last 30 days once, with its copy, and records the check", async () => {
    const f = fakeDb();
    const html = page(
      item("A_27112026.pdf", "Board exam guidelines", "27/11/2026") +
        `<li><a href="https://pledge.mygov.in/cvc/">e-Integrity Pledge</a> 23/11/2026</li>` +
        item("Old_01092026.pdf", "An old one", "01/09/2026") +
        item("Undated.pdf", "Procedure for requests", null),
    );
    const { deps: d, asked } = deps({ kind: "page", html, etag: '"e1"' });
    const done = await runBoardClock(f.db, d);
    expect(done).toEqual({ outcome: "changed", kept: 2, notFetched: 0 });
    expect(asked.etags).toEqual([null]);
    // Only the PDF is downloaded; the other link is kept with its title alone.
    expect(asked.files).toEqual(["https://www.cbse.gov.in/cbsenew/documents/A_27112026.pdf"]);
    const [a, pledge] = f.tables.board_circulars!;
    expect(a).toMatchObject({ board: "cbse", title: "Board exam guidelines", published_on: "2026-11-27", file_bytes: 6 });
    expect(a!.file_path).toBe(`cbse/${a!.id}.pdf`);
    expect(a!.file_sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(f.uploads).toEqual([a!.file_path]);
    expect(pledge).toMatchObject({ source_url: "https://pledge.mygov.in/cvc/", title: "e-Integrity Pledge" });
    expect(pledge!.file_path).toBeUndefined();
    expect(f.tables.board_checks!.map((c) => [c.outcome, c.new_circulars, c.etag])).toEqual([["changed", 2, '"e1"']]);
  });

  it("checks once a day, from 5 in India's morning, and sends back the page's ETag", async () => {
    const early = fakeDb();
    const before = deps({ kind: "unchanged", etag: null }, {}, new Date("2026-11-27T23:00:00Z")); // 04:30 in India
    expect((await runBoardClock(early.db, before.deps)).outcome).toBe("skipped");
    expect(before.asked.etags).toEqual([]);

    const f = fakeDb({ checks: [{ board: "cbse", checked_at: "2026-11-27T01:00:00Z", outcome: "changed", etag: '"e1"' }] });
    const { deps: d, asked } = deps({ kind: "unchanged", etag: '"e1"' });
    expect(await runBoardClock(f.db, d)).toEqual({ outcome: "unchanged", kept: 0, notFetched: 0 });
    expect(asked.etags).toEqual(['"e1"']);
    // Again the same day: nothing asked.
    const again = deps({ kind: "unchanged", etag: '"e1"' });
    expect((await runBoardClock(f.db, again.deps)).outcome).toBe("skipped");
    expect(again.asked.etags).toEqual([]);
  });

  it("never keeps a circular twice", async () => {
    const url = "https://www.cbse.gov.in/cbsenew/documents/A_27112026.pdf";
    const f = fakeDb({ circulars: [{ board: "cbse", source_url: url }] });
    const { deps: d, asked } = deps({ kind: "page", html: page(item("A_27112026.pdf", "A", "27/11/2026")), etag: null });
    expect(await runBoardClock(f.db, d)).toEqual({ outcome: "changed", kept: 0, notFetched: 0 });
    expect(asked.files).toEqual([]);
  });

  it("records a failed check with a plain reason when the page cannot be read or has lost its list", async () => {
    const f = fakeDb();
    expect((await runBoardClock(f.db, deps({ kind: "failed", reason: "The page answered 503." }).deps)).outcome).toBe("failed");
    const g = fakeDb();
    expect((await runBoardClock(g.db, deps({ kind: "page", html: "<h1>Under maintenance</h1>", etag: null }).deps)).outcome).toBe("failed");
    expect(f.tables.board_checks!.map((c) => [c.outcome, c.reason])).toEqual([["failed", "The page answered 503."]]);
    expect(g.tables.board_checks!.map((c) => c.reason)).toEqual(["The page no longer carries the Latest @ CBSE list."]);
    // A failed day does not lose the last good ETag.
    const h = fakeDb({
      checks: [
        { board: "cbse", checked_at: "2026-11-26T01:00:00Z", outcome: "changed", etag: '"good"' },
        { board: "cbse", checked_at: "2026-11-27T01:00:00Z", outcome: "failed", etag: null },
      ],
    });
    const { deps: d, asked } = deps({ kind: "unchanged", etag: '"good"' });
    await runBoardClock(h.db, d);
    expect(asked.etags).toEqual(['"good"']);
  });

  it("leaves a circular whose copy could not be fetched for tomorrow, and asks for the whole page then", async () => {
    const f = fakeDb();
    const url = "https://www.cbse.gov.in/cbsenew/documents/A_27112026.pdf";
    const { deps: d } = deps({ kind: "page", html: page(item("A_27112026.pdf", "A", "27/11/2026")), etag: '"e2"' }, { [url]: { kind: "failed", reason: "The file answered 500." } });
    const done = await runBoardClock(f.db, d);
    expect(done).toEqual({ outcome: "changed", kept: 0, notFetched: 1 });
    expect(boardOutcome(done)).toBe("partial");
    expect(f.tables.board_circulars).toEqual([]);
    expect(f.tables.board_checks!.map((c) => c.etag)).toEqual([null]);
    // The same when the bucket refuses the copy, or the row cannot be saved.
    const g = fakeDb();
    g.fail.upload = true;
    expect((await runBoardClock(g.db, deps({ kind: "page", html: page(item("B_27112026.pdf", "B", "27/11/2026")), etag: null }).deps)).notFetched).toBe(1);
    const h = fakeDb();
    h.fail.insertCircular = true;
    expect((await runBoardClock(h.db, deps({ kind: "page", html: page(item("C_27112026.pdf", "C", "27/11/2026")), etag: null }).deps)).notFetched).toBe(1);
  });

  it("keeps at most a day's worth, and leaves the rest for tomorrow's full page", async () => {
    const many = Array.from({ length: MOST_A_DAY + 3 }, (_, i) => item(`N${i}_27112026.pdf`, `N${i}`, "27/11/2026")).join("");
    const f = fakeDb();
    expect(await runBoardClock(f.db, deps({ kind: "page", html: page(many), etag: '"e1"' }).deps)).toEqual({ outcome: "changed", kept: MOST_A_DAY, notFetched: 3 });
    // No ETag kept, so tomorrow's request cannot be answered "unchanged".
    expect(f.tables.board_checks!.at(-1)).toMatchObject({ outcome: "changed", etag: null });
  });

  it("records nothing when the clock's time is already up, so a later hour today still checks", async () => {
    const g = fakeDb();
    const late = deps({ kind: "page", html: page(item("A_27112026.pdf", "A", "27/11/2026")), etag: null });
    late.deps.stopBy = Date.now() - 1;
    expect(await runBoardClock(g.db, late.deps)).toEqual({ outcome: "skipped", kept: 0, notFetched: 0 });
    expect(late.asked.etags).toEqual([]);
    expect(g.tables.board_checks).toEqual([]);
  });

  it("stops starting downloads when the time runs out partway", async () => {
    const h = fakeDb();
    const two = deps({ kind: "page", html: page(item("A_27112026.pdf", "A", "27/11/2026") + item("B_27112026.pdf", "B", "27/11/2026")), etag: '"e1"' });
    const fetchFile = two.deps.fetchFile;
    two.deps.fetchFile = async (url: string) => {
      two.deps.stopBy = Date.now() - 1;
      return fetchFile(url);
    };
    expect(await runBoardClock(h.db, two.deps)).toEqual({ outcome: "changed", kept: 1, notFetched: 1 });
    expect(h.tables.board_checks!.at(-1)).toMatchObject({ etag: null });
  });
});

describe("reading a file at most so large", () => {
  it("returns the bytes under the limit, and null once a body with no length passes it", async () => {
    const stream = (chunks: number[]) =>
      new Response(
        new ReadableStream({
          start(c) {
            for (const n of chunks) c.enqueue(new Uint8Array(n));
            c.close();
          },
        }),
      );
    expect((await readAtMost(stream([3, 4]), 10))!.length).toBe(7);
    expect(await readAtMost(stream([6, 6]), 10)).toBeNull();
  });
});

describe("the watcher's small rules", () => {
  it("counts an entry as recent for 30 days up to today, and never one with no date or a future date", () => {
    const e = (publishedOn: string | null) => ({ url: `https://x/${publishedOn}`, title: "t", publishedOn, isPdf: true });
    expect(recentEntries([e("2026-11-28"), e("2026-10-30"), e("2026-10-29"), e(null), e("2026-11-29")], "2026-11-28").map((x) => x.publishedOn)).toEqual([
      "2026-11-28",
      "2026-10-30",
    ]);
  });

  it("knows a PDF by its first bytes", () => {
    expect(looksLikePdf(PDF)).toBe(true);
    expect(looksLikePdf(new TextEncoder().encode("<html>"))).toBe(false);
  });
});
