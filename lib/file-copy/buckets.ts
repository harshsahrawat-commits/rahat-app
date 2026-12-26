/**
 * The five private Storage buckets whose files the second copy keeps. The
 * test-data wipe lists every bucket Rahat has (scripts/wipe-school-data-lib.mjs);
 * buckets.test.ts fails when a bucket there is in neither list here, so a new
 * bucket cannot be left out of the copy without a reason written down.
 */
export const BUCKETS = ["documents", "admission-documents", "school-guides", "workspace-files", "board-circulars"] as const;

/**
 * The buckets kept out of the second copy, on purpose. A feedback picture
 * shows a screen, often with children's names on it, and its sender is told
 * the last day it is kept; Rahat never deletes in the copy, so a picture
 * copied there would outlive that day at a second company. The words of the
 * feedback are in the database and its backups (migration 20261225050000).
 */
export const NOT_COPIED = ["feedback-pictures"] as const;
