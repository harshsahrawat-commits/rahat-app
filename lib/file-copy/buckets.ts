/**
 * The five private Storage buckets whose files the second copy keeps. The
 * test-data wipe lists the same five (scripts/wipe-school-data-lib.mjs);
 * buckets.test.ts fails when the two lists differ, so a new bucket cannot
 * be left out of the copy.
 */
export const BUCKETS = ["documents", "admission-documents", "school-guides", "workspace-files", "board-circulars"] as const;
