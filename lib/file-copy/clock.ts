/**
 * The second copy of uploaded files on Rahat's clock
 * (docs/second-copy-of-files-plan.md; checklist #135). Each hour it lists each
 * of the five Storage buckets at Supabase and at the second company, and
 * copies up to FILES_PER_RUN files the copy lacks, newest first. Rahat never
 * changes a stored file, so a name already in the copy is already right. A
 * file that has only come up and that Rahat has not checked yet is left out
 * (ARRIVING in lib/documents/rules.ts): what may be kept of it, without the
 * place a photo was taken, is copied from its own address. The
 * copy lives in one bucket, each file at `<bucket>/<same path>`. OFF until
 * the keys are set (fileCopySettings), when it reports itself skipped.
 *
 * Counts only, never a file name, a path, a school or a key. Nothing here
 * throws. A file gone from Supabase between the listing and the read (an
 * unused upload erased after 30 days) is counted as vanished and is not a
 * failure.
 */

import { ARRIVING } from "@/lib/documents/rules";
import { BUCKETS } from "@/lib/file-copy/buckets";
import { S3Failed, s3Client, type S3Client, type S3Settings } from "./s3";

/** Files one run copies: the largest allowed upload is 25 MB, so well inside the run. */
export const FILES_PER_RUN = 40;
/** Files one run tries, failures included, so files that keep failing cannot hold up the older ones behind them. */
export const TRIES_PER_RUN = 120;
const DAY_MS = 24 * 60 * 60 * 1000;

export type FileCopyClockCounts = {
  skipped: boolean;
  copied: number;
  /** Files the copy still lacks after this run. */
  waiting: number;
  /** Files that were gone from Supabase when read. */
  vanished: number;
  failed: number;
  /** Files the copy still lacks that arrived more than a day ago: the copy is behind. */
  overdue: number;
  /** A listing could not be read, so that bucket was not compared. */
  listFailed: boolean;
};

export type FileCopySettings = { source: S3Settings; target: S3Settings; targetBucket: string };

/** The settings, or null while any is missing: the step then does nothing and says so. */
export function fileCopySettings(env: Record<string, string | undefined> = process.env): FileCopySettings | null {
  const get = (name: string) => env[name]?.trim() || undefined;
  const pick = (prefix: string): S3Settings | null => {
    const endpoint = get(`${prefix}_ENDPOINT`);
    const region = get(`${prefix}_REGION`);
    const accessKeyId = get(`${prefix}_ACCESS_KEY_ID`);
    const secretAccessKey = get(`${prefix}_SECRET_ACCESS_KEY`);
    return endpoint && region && accessKeyId && secretAccessKey ? { endpoint, region, accessKeyId, secretAccessKey } : null;
  };
  const source = pick("FILE_COPY_SOURCE");
  const target = pick("FILE_COPY_TARGET");
  const targetBucket = get("FILE_COPY_TARGET_BUCKET");
  return source && target && targetBucket ? { source, target, targetBucket } : null;
}

export type FileCopyClockOptions = {
  settings: FileCopySettings | null;
  /** Stand-ins for tests. */
  clients?: { source: S3Client; target: S3Client };
  now?: () => number;
  /** No file starts at or after this moment (ms). */
  stopBy?: number;
  buckets?: readonly string[];
};

export async function runFileCopyClock(options: FileCopyClockOptions): Promise<FileCopyClockCounts> {
  const counts: FileCopyClockCounts = { skipped: false, copied: 0, waiting: 0, overdue: 0, vanished: 0, failed: 0, listFailed: false };
  if (!options.settings) return { ...counts, skipped: true };
  const now = options.now ?? Date.now;
  const source = options.clients?.source ?? s3Client(options.settings.source);
  const target = options.clients?.target ?? s3Client(options.settings.target);
  const targetBucket = options.settings.targetBucket;

  // Nothing starts in the last stretch of the run: listing alone takes several calls.
  if (now() >= (options.stopBy ?? Infinity)) return { ...counts, skipped: true };

  let missing: { bucket: string; key: string; modified: number }[] = [];
  try {
    const have = new Set((await target.list(targetBucket)).map((o) => o.key));
    for (const bucket of options.buckets ?? BUCKETS) {
      try {
        for (const o of await source.list(bucket)) {
          if (!o.key.startsWith(`${ARRIVING}/`) && !have.has(`${bucket}/${o.key}`)) missing.push({ bucket, key: o.key, modified: o.modified });
        }
      } catch (e) {
        counts.listFailed = true;
        console.error("[clock] file copy: a bucket listing failed:", e instanceof S3Failed ? e.status : "unknown error");
      }
    }
  } catch (e) {
    counts.listFailed = true;
    console.error("[clock] file copy: the copy's listing failed:", e instanceof S3Failed ? e.status : "unknown error");
    return counts;
  }

  missing = missing.sort((a, b) => b.modified - a.modified);
  const done: typeof missing = [];
  let tries = 0;
  for (const file of missing) {
    if (counts.copied + counts.vanished >= FILES_PER_RUN || tries >= TRIES_PER_RUN || now() >= (options.stopBy ?? Infinity)) break;
    tries += 1;
    try {
      const { bytes, contentType } = await source.read(file.bucket, file.key);
      await target.writeNew(targetBucket, `${file.bucket}/${file.key}`, bytes, contentType);
      counts.copied += 1;
      done.push(file);
    } catch (e) {
      if (e instanceof S3Failed && e.status === 404) {
        counts.vanished += 1;
        done.push(file);
      } else {
        counts.failed += 1;
        console.error("[clock] file copy: one file failed:", e instanceof S3Failed ? e.status : "unknown error");
      }
    }
  }
  counts.waiting = missing.length - counts.copied - counts.vanished;
  // Files still waiting after this run that arrived more than a day ago. A file without a time counts as old.
  const copiedOrGone = new Set(done);
  counts.overdue = missing.filter((f) => !copiedOrGone.has(f) && f.modified < now() - DAY_MS).length;
  return counts;
}

/** The run's outcome for clock_runs. */
export function fileCopyOutcome(counts: FileCopyClockCounts): "ok" | "partial" | "failed" {
  if (counts.skipped) return "ok";
  if ((counts.listFailed || counts.failed > 0) && counts.copied === 0) return "failed";
  return counts.listFailed || counts.failed > 0 || counts.overdue > 0 ? "partial" : "ok";
}
