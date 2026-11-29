/**
 * The watcher of CBSE's circulars, on Rahat's clock (docs/board-circulars.md;
 * the owner, 31 October 2026): once a day, early in India's morning, it reads
 * CBSE's home page, keeps each circular new on its "Latest @ CBSE" list once
 * for every school, with Rahat's own copy of its PDF, and records the check.
 * The two plain lines and the judgments come after, from the reader, for each
 * circular kept here.
 *
 * How Rahat stays light on CBSE's site (the plan Harsh agreed): one request a
 * day for the page; one download for each new circular; no retries in a loop,
 * since a failure waits for the next day. CBSE refuses requests that name
 * Rahat, so both go through Firecrawl (`firecrawl.ts`; Harsh, 29 November
 * 2026), which reads the page whole and keeps no ETag. The ETag paths below
 * stay for a fetcher that can ask If-None-Match.
 *
 * Only entries dated in the last NEW_DAYS days are taken: older ones on the
 * list (it reaches back years) were news before Rahat watched, and an undated
 * one cannot be placed in time. So the first day keeps a month's circulars,
 * not the whole list, and the same rule holds every day after.
 *
 * Fetching is behind `fetchPage` and `fetchFile`, so a test can stand in for
 * CBSE and a change of fetcher touches only them.
 *
 * Runs as service_role (the secret key). Nothing here throws: a failure is
 * logged and recorded as a failed check, and the next day tries again.
 */

import { createHash, randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { addDays, todayInIndia } from "@/lib/attendance/register";
import { parseLatest, type ListEntry } from "./cbse-page";

type Db = SupabaseClient<Database>;

export const BOARD_BUCKET = "board-circulars";

/** How far back a dated entry still counts as new, in days. */
export const NEW_DAYS = 30;

/** The most circulars kept in one day: CBSE posts a few a week, so more means something odd. */
export const MOST_A_DAY = 15;

/** The hour in India from which the day's check runs: before the school day, after CBSE's evening posts. */
export const CHECK_FROM_HOUR = 5;

/** The largest copy Rahat keeps, the bucket's own limit. */
export const MOST_BYTES = 20 * 1024 * 1024;

export type PageAnswer =
  | { kind: "page"; html: string; etag: string | null }
  | { kind: "unchanged"; etag: string | null }
  | { kind: "failed"; reason: string };

export type FileAnswer = { kind: "file"; bytes: Uint8Array } | { kind: "failed"; reason: string };

export type WatchDeps = {
  fetchPage: (etag: string | null) => Promise<PageAnswer>;
  fetchFile: (url: string) => Promise<FileAnswer>;
  now: () => Date;
  /** Stop starting new downloads at this time (ms since 1970), so the clock's run ends in time. */
  stopBy: number;
};

export type BoardClock = {
  /** "skipped" before the hour or once today's check is recorded. */
  outcome: "skipped" | "changed" | "unchanged" | "failed";
  kept: number;
  /** New circulars whose copy could not be fetched today: tried again tomorrow. */
  notFetched: number;
};

/** The hour in India now, 0 to 23. */
export function hourInIndia(now: Date): number {
  return Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hourCycle: "h23" }).format(now));
}

/** The start of the India day `now` falls in, as an ISO time. */
function startOfIndiaDay(now: Date): string {
  return `${todayInIndia(now)}T00:00:00+05:30`;
}

/** The entries new enough to keep: dated within NEW_DAYS of today, not after it. */
export function recentEntries(entries: ListEntry[], today: string): ListEntry[] {
  const from = addDays(today, -(NEW_DAYS - 1));
  return entries.filter((e) => e.publishedOn !== null && e.publishedOn >= from && e.publishedOn <= today);
}

/** Whether the bytes are a PDF: the file's own first bytes, whatever the server called it. */
export function looksLikePdf(bytes: Uint8Array): boolean {
  return bytes.length > 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
}

async function record(db: Db, row: Database["public"]["Tables"]["board_checks"]["Insert"]): Promise<void> {
  const saved = await db.from("board_checks").insert(row);
  if (saved.error) console.error("[clock] recording CBSE's check failed:", saved.error.code, saved.error.message);
}

export async function runBoardClock(db: Db, deps: WatchDeps): Promise<BoardClock> {
  const now = deps.now();
  const none = { kept: 0, notFetched: 0 };
  if (hourInIndia(now) < CHECK_FROM_HOUR) return { outcome: "skipped", ...none };

  // Once a day: today's check, done or failed, waits for tomorrow.
  const last = await db
    .from("board_checks")
    .select("checked_at, outcome, etag")
    .eq("board", "cbse")
    .order("checked_at", { ascending: false })
    .limit(20);
  if (last.error) {
    console.error("[clock] reading CBSE's checks failed:", last.error.code, last.error.message);
    return { outcome: "failed", ...none };
  }
  const checks = last.data ?? [];
  if (checks.some((c) => Date.parse(c.checked_at) >= Date.parse(startOfIndiaDay(now)))) return { outcome: "skipped", ...none };
  const etag = checks.find((c) => c.outcome !== "failed")?.etag ?? null;
  // A run with no time left records nothing, so a later hour today still checks.
  if (Date.now() >= deps.stopBy) return { outcome: "skipped", ...none };

  const page = await deps.fetchPage(etag);
  if (page.kind === "failed") {
    await record(db, { board: "cbse", outcome: "failed", reason: page.reason });
    return { outcome: "failed", ...none };
  }
  if (page.kind === "unchanged") {
    await record(db, { board: "cbse", outcome: "unchanged", etag: page.etag ?? etag });
    return { outcome: "unchanged", ...none };
  }

  const entries = parseLatest(page.html);
  if (entries.length === 0) {
    await record(db, { board: "cbse", outcome: "failed", reason: "The page no longer carries the Latest @ CBSE list." });
    return { outcome: "failed", ...none };
  }
  const recent = recentEntries(entries, todayInIndia(now));
  const held = recent.length === 0 ? { data: [], error: null } : await db.from("board_circulars").select("source_url").eq("board", "cbse").in("source_url", recent.map((e) => e.url));
  if (held.error) {
    console.error("[clock] reading CBSE's kept circulars failed:", held.error.code, held.error.message);
    return { outcome: "failed", ...none };
  }
  const known = new Set((held.data ?? []).map((r) => r.source_url));
  const unknown = recent.filter((e) => !known.has(e.url));
  const fresh = unknown.slice(0, MOST_A_DAY);

  let kept = 0;
  // Those past the day's limit wait for tomorrow like any not fetched, so the
  // check keeps no ETag and tomorrow reads the whole page again.
  let notFetched = unknown.length - fresh.length;
  for (const entry of fresh) {
    if (Date.now() >= deps.stopBy) {
      notFetched += 1;
      continue;
    }
    const id = randomUUID();
    let file: { file_path: string; file_sha256: string; file_bytes: number } | null = null;
    if (entry.isPdf) {
      const got = await deps.fetchFile(entry.url);
      if (got.kind === "failed") {
        console.error("[clock] fetching a CBSE circular failed:", got.reason);
        notFetched += 1;
        continue;
      }
      const path = `cbse/${id}.pdf`;
      const stored = await db.storage.from(BOARD_BUCKET).upload(path, got.bytes, { contentType: "application/pdf", upsert: false });
      if (stored.error) {
        console.error("[clock] keeping a CBSE circular's copy failed:", stored.error.message);
        notFetched += 1;
        continue;
      }
      file = { file_path: path, file_sha256: createHash("sha256").update(got.bytes).digest("hex"), file_bytes: got.bytes.length };
    }
    const saved = await db.from("board_circulars").insert({
      id,
      board: "cbse",
      source_url: entry.url,
      title: entry.title,
      published_on: entry.publishedOn,
      ...(file ?? {}),
    });
    if (saved.error) {
      console.error("[clock] keeping a CBSE circular failed:", saved.error.code, saved.error.message);
      // Its copy is left without a row; the next day keeps it again under a new name.
      notFetched += 1;
      continue;
    }
    kept += 1;
  }

  // A circular left for tomorrow needs tomorrow's full page: without an ETag
  // the next request cannot be answered "unchanged".
  await record(db, { board: "cbse", outcome: "changed", new_circulars: kept, etag: notFetched > 0 ? null : page.etag });
  return { outcome: "changed", kept, notFetched };
}

/** One word for the clock's run. */
export function boardOutcome(b: BoardClock): "ok" | "partial" | "failed" {
  if (b.outcome === "failed") return "failed";
  return b.notFetched > 0 ? "partial" : "ok";
}
