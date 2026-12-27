/**
 * The Workspace's work on Rahat's clock (documents' core, pull request 12;
 * migration 20261101200000_documents_core.sql): what /api/clock runs for
 * documents each hour, as service_role, after memory's and habits'.
 *
 * Four things nobody's visit would do:
 *   1. A document in the Deleted list for more than 30 days goes for good,
 *      with its versions, shares and comments (documents_purge_deleted()),
 *      except one an issued document came from.
 *   2. An upload nothing refers to any more, 30 days after it arrived, has its
 *      bytes erased (CLAUDE.md, the one exception to write-once files, the
 *      owner on 1 November 2026): documents_claim_unused_uploads() claims
 *      them, so nothing can refer to them again, and answers every claimed
 *      upload not yet confirmed gone; Rahat removes their bytes from the
 *      private workspace-files bucket through the Storage API, then confirms
 *      with documents_uploads_erased(). The file's row stays, with its
 *      fingerprint. An erase that fails is not confirmed, so the next hour
 *      tries it again.
 *   3. A file that came up and was never kept, because its person left the
 *      page before Rahat had checked it, is taken out of the store a day
 *      later (ARRIVING in rules.ts). It has no row anywhere, nobody can open
 *      it, and a photo there still says where it was taken.
 *   4. A file that was put in a person's upload folder and never recorded,
 *      because the page was closed or the database could not be reached, is
 *      taken out 30 days after it arrived, as an unused one is (#1950). It has
 *      no row either: documents_unrecorded_uploads() finds it.
 *
 * Each call is capped, so a backlog is caught up over several hours. No call
 * starts after the moment the route gives (stopBy). Counts only, never a
 * name, an id or a path. Nothing here throws: a failed call is counted and
 * logged, the steps after it still run, and the next hour tries again.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { DOCUMENTS_BUCKET } from "@/lib/admissions/documents";
import { GUIDE_BUCKET } from "@/lib/school/welcome-guide-rules";
import { ARRIVING, WORKSPACE_BUCKET } from "./rules";

type Db = SupabaseClient<Database>;

/** The buckets a browser or phone sends files to. */
export const UPLOAD_BUCKETS = [WORKSPACE_BUCKET, DOCUMENTS_BUCKET, GUIDE_BUCKET];
/** Deleted documents one call removes for good. */
export const PURGE_PER_CALL = 500;
/** Unused uploads one call claims and answers. */
export const ERASE_PER_CALL = 200;
/** Paths in one request to the Storage API, well under its limit of a thousand. */
export const PATHS_PER_REMOVE = 100;
/** How long a file that came up may wait to be kept: far longer than its one-time link works. */
export const ARRIVING_KEPT_MS = 24 * 60 * 60 * 1000;

export type DocumentsClockCounts = {
  /** Documents removed for good from the Deleted list. */
  purged: number;
  /** Uploads whose bytes were removed and confirmed erased. */
  erased: number;
  /** Claimed uploads left for the next hour: their erase failed, or there was no time. */
  waiting: number;
  /** Files with no record, taken out of the store: they came up and were never kept, or were never recorded. */
  neverKept: number;
  /** Calls made (to the database and the Storage API), and those that failed. */
  calls: number;
  callsFailed: number;
};

export type DocumentsClockOptions = {
  now?: () => number;
  /** No call starts at or after this moment (ms). */
  stopBy?: number;
};

export async function runDocumentsClock(db: Db, options: DocumentsClockOptions = {}): Promise<DocumentsClockCounts> {
  const now = options.now ?? Date.now;
  const stopBy = options.stopBy ?? Infinity;
  const counts: DocumentsClockCounts = { purged: 0, erased: 0, waiting: 0, neverKept: 0, calls: 0, callsFailed: 0 };
  const failed = (what: string, error: { code?: string; message?: string } | unknown) => {
    counts.callsFailed += 1;
    const e = (error ?? {}) as { code?: string; message?: string };
    console.error(`[clock] documents: ${what} failed:`, e.code ?? "", e.message ?? (error instanceof Error ? error.message : "unknown error"));
  };

  /** Takes files with no record out of the store. There is nothing to confirm: one that stays is found again the next hour. */
  const takeOut = async (bucket: string, paths: string[]) => {
    if (paths.length === 0 || now() >= stopBy) return;
    counts.calls += 1;
    try {
      const removed = await db.storage.from(bucket).remove(paths);
      if (removed.error) throw removed.error;
      counts.neverKept += removed.data.length;
    } catch (e) {
      failed("taking out files that were never kept", e);
    }
  };

  // 1. The Deleted list, first: a document removed here frees its uploads for step 2.
  if (now() >= stopBy) return counts;
  counts.calls += 1;
  const purge = await db.rpc("documents_purge_deleted", { p_limit: PURGE_PER_CALL });
  if (purge.error) failed("documents_purge_deleted", purge.error);
  else counts.purged = typeof purge.data === "number" ? purge.data : 0;

  // 2. Unused uploads: claim, remove the bytes, confirm.
  if (now() >= stopBy) return counts;
  counts.calls += 1;
  const claimed = await db.rpc("documents_claim_unused_uploads", { p_limit: ERASE_PER_CALL });
  if (claimed.error) failed("documents_claim_unused_uploads", claimed.error);
  const uploads = (claimed.data ?? []).filter((u) => typeof u.file_id === "string" && typeof u.storage_path === "string");
  const gone: string[] = [];
  for (let i = 0; i < uploads.length; i += PATHS_PER_REMOVE) {
    const piece = uploads.slice(i, i + PATHS_PER_REMOVE);
    if (now() >= stopBy) break;
    counts.calls += 1;
    try {
      // A path already gone is simply not in the answer: its bytes are gone too.
      const removed = await db.storage.from(WORKSPACE_BUCKET).remove(piece.map((u) => u.storage_path));
      if (removed.error) failed("removing uploads from storage", removed.error);
      else gone.push(...piece.map((u) => u.file_id));
    } catch (e) {
      failed("removing uploads from storage", e);
    }
  }
  if (gone.length > 0 && now() < stopBy) {
    counts.calls += 1;
    const confirmed = await db.rpc("documents_uploads_erased", { p_files: gone });
    if (confirmed.error) failed("documents_uploads_erased", confirmed.error);
    else counts.erased = typeof confirmed.data === "number" ? confirmed.data : 0;
  }
  counts.waiting = uploads.length - counts.erased;

  // 3. What came up and was never kept, the oldest first, bucket by bucket.
  for (const bucket of UPLOAD_BUCKETS) {
    if (now() >= stopBy) return counts;
    counts.calls += 1;
    try {
      const came = await db.storage
        .from(bucket)
        .listV2({ prefix: `${ARRIVING}/`, limit: PATHS_PER_REMOVE, sortBy: { column: "created_at", order: "asc" } });
      if (came.error) throw came.error;
      await takeOut(bucket, came.data.objects.filter((o) => Date.parse(o.created_at) < now() - ARRIVING_KEPT_MS).map((o) => o.name));
    } catch (e) {
      failed("reading a folder where files come up", e);
    }
  }

  // 4. What was never recorded.
  if (now() >= stopBy) return counts;
  counts.calls += 1;
  const lost = await db.rpc("documents_unrecorded_uploads", { p_limit: PATHS_PER_REMOVE });
  if (lost.error) failed("documents_unrecorded_uploads", lost.error);
  else await takeOut(WORKSPACE_BUCKET, (lost.data ?? []).filter((path) => typeof path === "string"));
  return counts;
}

/**
 * The part's outcome for clock_runs, the same three words as memory's and
 * habits'. Left no time to start is partial: nothing failed, and the next
 * hour goes on.
 */
export function documentsOutcome(counts: DocumentsClockCounts): "ok" | "partial" | "failed" {
  if (counts.callsFailed > 0) return counts.purged > 0 || counts.erased > 0 || counts.neverKept > 0 ? "partial" : "failed";
  if (counts.calls === 0) return "partial";
  return counts.waiting > 0 ? "partial" : "ok";
}
