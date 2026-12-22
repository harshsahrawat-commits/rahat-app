/**
 * The year planner's part of Rahat's clock (audit F-096; migration
 * 20261222070000_year_planner_erased_once_read_in.sql): what /api/clock runs
 * each hour, as service_role, after the Workspace's.
 *
 * A planner is a data upload: Rahat reads its days into the school calendar
 * and nobody opens its pages again, so the owner decided its bytes are erased
 * once read in (5 December 2026, answer C2 (a)). The database decides which
 * pages are read in: those of an upload some day was saved from, and those of
 * an upload whose days were never saved, 30 days after it arrived.
 * calendar_claim_read_planners() claims them, so nobody is handed a link to
 * them again, and answers every claimed page not yet confirmed gone. Rahat
 * reads each page's bytes for their fingerprint (sha-256), records it with
 * calendar_planner_pages_read() before anything is removed, removes the bytes
 * from the private school-guides bucket through the Storage API, then
 * confirms with calendar_planner_pages_erased(), always, even when the run's
 * time is up; the page's row stays as the record,
 * with the fingerprint. A page already gone from the bucket is confirmed with
 * no fingerprint. A read or a removal that fails is not confirmed, so a
 * later hour tries it again; the database answers the least tried pages
 * first, so one that keeps failing cannot hold the others back. A page that
 * reached the bucket but was never recorded (the upload stopped before
 * Rahat read it) has no row to keep: 30 days after it arrived,
 * calendar_unrecorded_planner_pages() lists it and its bytes go too.
 *
 * Capped, so a backlog is caught up over several hours, and no call starts
 * after the moment the route gives (stopBy). Counts only, never a name, an id
 * or a path. Nothing here throws: a failed call is counted and logged.
 */

import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { GUIDE_BUCKET } from "@/lib/school/welcome-guide-rules";

type Db = SupabaseClient<Database>;

/** Pages one run claims and answers: each is read whole (up to 10 MB) for its fingerprint. */
export const PLANNER_PAGES_PER_CALL = 20;

export type PlannerClockCounts = {
  /** Pages whose bytes were removed and confirmed erased. */
  erased: number;
  /** Pages never recorded, removed 30 days after they arrived. */
  unrecorded: number;
  /** Claimed pages left for the next hour: their read or removal failed, or there was no time. */
  waiting: number;
  /** Calls made (to the database and the Storage API), and those that failed. */
  calls: number;
  callsFailed: number;
};

export type PlannerClockOptions = {
  now?: () => number;
  /** No call starts at or after this moment (ms). */
  stopBy?: number;
};

type Erased = { page: string; sha256: string | null };

/** The Storage API's answer for a page that is not in the bucket. */
function notFound(error: unknown): boolean {
  const e = (error ?? {}) as { status?: unknown; statusCode?: unknown };
  return e.status === 404 || String(e.statusCode ?? "") === "404";
}

export async function runPlannerClock(db: Db, options: PlannerClockOptions = {}): Promise<PlannerClockCounts> {
  const now = options.now ?? Date.now;
  const stopBy = options.stopBy ?? Infinity;
  const counts: PlannerClockCounts = { erased: 0, unrecorded: 0, waiting: 0, calls: 0, callsFailed: 0 };
  const failed = (what: string, error: unknown) => {
    counts.callsFailed += 1;
    const e = (error ?? {}) as { code?: string; message?: string };
    console.error(`[clock] planners: ${what} failed:`, e.code ?? "", e.message ?? (error instanceof Error ? error.message : "unknown error"));
  };

  if (now() >= stopBy) return counts;
  counts.calls += 1;
  const claimed = await db.rpc("calendar_claim_read_planners", { p_limit: PLANNER_PAGES_PER_CALL });
  if (claimed.error) {
    failed("calendar_claim_read_planners", claimed.error);
    return counts;
  }
  const pages = (claimed.data ?? []).filter((p) => typeof p.page_id === "string" && typeof p.storage_path === "string");
  const storage = db.storage.from(GUIDE_BUCKET);

  // 1. Each page's fingerprint, from its bytes; a page already gone needs none.
  const gone: Erased[] = [];
  const read: (Erased & { path: string })[] = [];
  for (const p of pages) {
    if (now() >= stopBy) break;
    counts.calls += 1;
    try {
      const { data, error } = await storage.download(p.storage_path);
      if (error && notFound(error)) gone.push({ page: p.page_id, sha256: null });
      else if (error || !data) failed("reading a planner page", error);
      else read.push({ page: p.page_id, path: p.storage_path, sha256: createHash("sha256").update(Buffer.from(await data.arrayBuffer())).digest("hex") });
    } catch (e) {
      failed("reading a planner page", e);
    }
  }

  // 1b. Each fingerprint is recorded in the database before its bytes go,
  // so it is kept even if the confirming call later is late or fails. A page
  // whose fingerprint could not be recorded keeps its bytes for the next hour.
  let removable = read;
  if (read.length > 0 && now() < stopBy) {
    counts.calls += 1;
    const recorded = await db.rpc("calendar_planner_pages_read", { p_pages: read.map(({ page, sha256 }) => ({ page, sha256 })) });
    if (recorded.error) {
      failed("calendar_planner_pages_read", recorded.error);
      removable = [];
    }
  } else {
    removable = [];
  }

  // 2. The bytes, in one request: at most PLANNER_PAGES_PER_CALL paths.
  if (removable.length > 0 && now() < stopBy) {
    counts.calls += 1;
    try {
      // A path already gone is simply not in the answer: its bytes are gone too.
      const removed = await storage.remove(removable.map((r) => r.path));
      if (removed.error) failed("removing planner pages from storage", removed.error);
      else gone.push(...removable.map(({ page, sha256 }) => ({ page, sha256 })));
    } catch (e) {
      failed("removing planner pages from storage", e);
    }
  }

  // 3. Confirmed: the rows stay, each with its fingerprint. Whatever is gone
  // from the bucket is confirmed even when the run's time is up: the removal
  // already happened, and leaving it for the next hour risks a page whose
  // bytes can no longer be read for a fingerprint.
  if (gone.length > 0) {
    counts.calls += 1;
    const confirmed = await db.rpc("calendar_planner_pages_erased", { p_pages: gone });
    if (confirmed.error) failed("calendar_planner_pages_erased", confirmed.error);
    else counts.erased = typeof confirmed.data === "number" ? confirmed.data : 0;
  }
  counts.waiting = pages.length - counts.erased;

  // 4. Pages that arrived but were never recorded, 30 days on: no row to
  // keep, so only their bytes go. Once gone they are listed no more.
  if (now() < stopBy) {
    counts.calls += 1;
    const unrecorded = await db.rpc("calendar_unrecorded_planner_pages", { p_limit: PLANNER_PAGES_PER_CALL });
    if (unrecorded.error) failed("calendar_unrecorded_planner_pages", unrecorded.error);
    else {
      const paths = (unrecorded.data ?? []).filter((p): p is string => typeof p === "string");
      if (paths.length > 0 && now() < stopBy) {
        counts.calls += 1;
        try {
          const removed = await storage.remove(paths);
          if (removed.error) failed("removing unrecorded planner pages from storage", removed.error);
          else counts.unrecorded = paths.length;
        } catch (e) {
          failed("removing unrecorded planner pages from storage", e);
        }
      }
    }
  }
  return counts;
}

/** Whether the part had anything to do this hour: most hours it claims nothing. */
export function plannerClockHadWork(counts: PlannerClockCounts): boolean {
  return counts.callsFailed > 0 || counts.erased > 0 || counts.unrecorded > 0 || counts.waiting > 0 || counts.calls === 0;
}

/**
 * The part's outcome for clock_runs, the same three words as the Workspace's.
 * Left no time to start is partial: nothing failed, and the next hour goes on.
 */
export function plannerOutcome(counts: PlannerClockCounts): "ok" | "partial" | "failed" {
  if (counts.callsFailed > 0) return counts.erased > 0 || counts.unrecorded > 0 ? "partial" : "failed";
  if (counts.calls === 0) return "partial";
  return counts.waiting > 0 ? "partial" : "ok";
}
