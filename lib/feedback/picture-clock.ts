/**
 * The feedback pictures' part of Rahat's clock (migration
 * 20261225050000_feedback_carries_a_picture.sql): what /api/clock runs each
 * hour, as service_role, after the year planners'.
 *
 * A picture of the screen that went with a piece of feedback is kept for a set
 * number of days (FEEDBACK_PICTURE_DAYS), then erased; the words stay, and so
 * does the picture's record with its fingerprint, taken when it arrived. The
 * database decides which pictures are past their last day:
 * claim_old_feedback_pictures() claims them, so nobody opens one again, and
 * answers every claimed one not yet confirmed gone, the least tried first.
 * Rahat removes the bytes from the private bucket through the Storage API and
 * confirms with feedback_pictures_erased(). A removal that fails is not
 * confirmed, so a later hour tries it again. Bytes no row names (a picture
 * whose recording failed, or a second press's copy) are listed by
 * unrecorded_feedback_pictures() a day after they arrived, and go too.
 *
 * Capped, so a backlog is caught up over several hours, and no call starts
 * after the moment the route gives (stopBy), except the confirming one: the
 * bytes are already gone then. Counts only, never a name, an id or a path.
 * Nothing here throws: a failed call is counted and logged.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { FEEDBACK_PICTURE_BUCKET } from "./picture";

type Db = SupabaseClient<Database>;

/** Pictures one run erases, and leftover copies it removes: one request to the Storage API each. */
export const FEEDBACK_PICTURES_PER_CALL = 100;

export type FeedbackPictureClockCounts = {
  /** Pictures whose bytes were removed and confirmed erased. */
  erased: number;
  /** Copies no row names, removed a day after they arrived. */
  unrecorded: number;
  /** Claimed pictures left for the next hour: their removal failed, or there was no time. */
  waiting: number;
  /** Calls made (to the database and the Storage API), and those that failed. */
  calls: number;
  callsFailed: number;
};

export type FeedbackPictureClockOptions = {
  now?: () => number;
  /** No call starts at or after this moment (ms). */
  stopBy?: number;
};

export async function runFeedbackPictureClock(db: Db, options: FeedbackPictureClockOptions = {}): Promise<FeedbackPictureClockCounts> {
  const now = options.now ?? Date.now;
  const stopBy = options.stopBy ?? Infinity;
  const counts: FeedbackPictureClockCounts = { erased: 0, unrecorded: 0, waiting: 0, calls: 0, callsFailed: 0 };
  const failed = (what: string, error: unknown) => {
    counts.callsFailed += 1;
    const e = (error ?? {}) as { code?: string; message?: string };
    console.error(`[clock] feedback pictures: ${what} failed:`, e.code ?? "", e.message ?? "unknown error");
  };
  // A path already gone is simply not in the Storage API's answer: its bytes are gone too.
  const removeBytes = async (paths: string[], what: string): Promise<boolean> => {
    counts.calls += 1;
    try {
      const removed = await db.storage.from(FEEDBACK_PICTURE_BUCKET).remove(paths);
      if (!removed.error) return true;
      failed(what, removed.error);
    } catch (e) {
      failed(what, e);
    }
    return false;
  };

  // 1. The pictures past their last day.
  if (now() >= stopBy) return counts;
  counts.calls += 1;
  const claimed = await db.rpc("claim_old_feedback_pictures", { p_limit: FEEDBACK_PICTURES_PER_CALL });
  if (claimed.error) {
    failed("claim_old_feedback_pictures", claimed.error);
  } else {
    const old = claimed.data ?? [];
    if (old.length > 0 && now() < stopBy && (await removeBytes(old.map((p) => p.storage_path), "removing old pictures from storage"))) {
      counts.calls += 1;
      const confirmed = await db.rpc("feedback_pictures_erased", { p_pieces: old.map((p) => p.feedback_id) });
      if (confirmed.error) failed("feedback_pictures_erased", confirmed.error);
      else counts.erased = confirmed.data ?? 0;
    }
    counts.waiting = old.length - counts.erased;
  }

  // 2. The copies no row names, a day on. Once gone they are listed no more.
  if (now() < stopBy) {
    counts.calls += 1;
    const unrecorded = await db.rpc("unrecorded_feedback_pictures", { p_limit: FEEDBACK_PICTURES_PER_CALL });
    if (unrecorded.error) failed("unrecorded_feedback_pictures", unrecorded.error);
    else {
      const paths = unrecorded.data ?? [];
      if (paths.length > 0 && now() < stopBy && (await removeBytes(paths, "removing unrecorded pictures from storage"))) counts.unrecorded = paths.length;
    }
  }
  return counts;
}

/** Whether the part had anything to do this hour: most hours it claims nothing. */
export function feedbackPicturesHadWork(counts: FeedbackPictureClockCounts): boolean {
  return counts.callsFailed > 0 || counts.erased > 0 || counts.unrecorded > 0 || counts.waiting > 0 || counts.calls === 0;
}

/**
 * The part's outcome for clock_runs, the same three words as the year
 * planners'. Left no time to start is partial: nothing failed, and the next
 * hour goes on.
 */
export function feedbackPicturesOutcome(counts: FeedbackPictureClockCounts): "ok" | "partial" | "failed" {
  if (counts.callsFailed > 0) return counts.erased > 0 || counts.unrecorded > 0 ? "partial" : "failed";
  if (counts.calls === 0) return "partial";
  return counts.waiting > 0 ? "partial" : "ok";
}
