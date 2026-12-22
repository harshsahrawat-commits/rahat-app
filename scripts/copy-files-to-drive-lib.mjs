// scripts/copy-files-to-drive-lib.mjs
//
// The parts of the hard-drive copy that decide things (docs/second-copy-of-files-plan.md,
// "A copy on the owner's own drive"): where a file lands, what is refused, and
// the copy itself. The script (copy-files-to-drive.mjs) only reads the shell's
// settings and prints. Nothing here deletes or overwrites a file: a name the
// drive already holds is left as it is, and a file lands under a temporary name
// first, so a cable pulled midway never leaves half a file under a real name.

import { randomBytes } from "node:crypto";
import { mkdir, open, rename, rm, stat } from "node:fs/promises";
import { dirname, isAbsolute, join, resolve, sep } from "node:path";

/** The same five buckets the clock's copy keeps (lib/file-copy/buckets.ts); the test compares the lists. */
export const BUCKETS = Object.freeze(["documents", "admission-documents", "school-guides", "workspace-files", "board-circulars"]);
export const PARTIAL_SUFFIX = ".partial";

export class DriveRefusal extends Error {
  constructor(message) {
    super(message);
    this.name = "DriveRefusal";
  }
}

/**
 * The folder must already exist: an unplugged drive leaves its folder missing,
 * and creating it would fill the Mac's own disk instead.
 * @param {string | undefined} folder
 * @returns {Promise<string>} the absolute folder
 */
export async function checkFolder(folder) {
  if (!folder || !folder.trim()) throw new DriveRefusal("Name the folder on the drive, for example /Volumes/Rahat-copy/files.");
  const full = resolve(folder.trim());
  let info;
  try {
    info = await stat(full);
  } catch {
    throw new DriveRefusal("That folder does not exist. Is the drive plugged in? Nothing was written.");
  }
  if (!info.isDirectory()) throw new DriveRefusal("That path is not a folder. Nothing was written.");
  return full;
}

/**
 * Where a stored file goes on the drive: `<folder>/<bucket>/<same path>`,
 * the same layout as the copy in Amazon. A name that could climb out of the
 * folder is refused.
 * @param {string} folder
 * @param {string} bucket
 * @param {string} key
 * @returns {string}
 */
export function destinationFor(folder, bucket, key) {
  const parts = key.split("/");
  const bad = !key || isAbsolute(key) || key.includes("\\") || key.includes("\0") || parts.some((p) => p === "" || p === "." || p === "..");
  if (bad) throw new DriveRefusal("A stored file has a name that cannot be placed safely.");
  const target = resolve(folder, bucket, ...parts);
  if (!target.startsWith(resolve(folder, bucket) + sep)) throw new DriveRefusal("A stored file has a name that cannot be placed safely.");
  return target;
}

/**
 * Every file in a bucket, walking folders because Storage lists one level at a time.
 * @param {{ storage: { from(bucket: string): { list(prefix: string, options: object): Promise<{ data: any[] | null, error: { message: string } | null }> } } }} supabase
 * @param {string} bucket
 * @param {string} prefix
 * @returns {Promise<{ name: string, size: number | undefined }[]>}
 */
export async function listBucket(supabase, bucket, prefix = "") {
  const found = [];
  const limit = 1000;
  for (let offset = 0; ; offset += limit) {
    const { data, error } = await supabase.storage.from(bucket).list(prefix, { limit, offset, sortBy: { column: "name", order: "asc" } });
    if (error || !data) throw new Error("a listing could not be read");
    for (const entry of data) {
      const full = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.id === null || entry.id === undefined) found.push(...(await listBucket(supabase, bucket, full)));
      else found.push({ name: full, size: entry.metadata?.size });
    }
    if (data.length < limit) break;
  }
  return found;
}

/** The size of a file on the drive, or null when there is none. */
async function sizeOnDrive(path) {
  try {
    return (await stat(path)).size;
  } catch {
    return null;
  }
}

/** Writes the bytes, flushes them to the drive, then moves them to the real name. */
async function placeFile(dest, bytes) {
  // A name no stored file can have, so a leftover is never mistaken for a copy.
  const partial = join(dirname(dest), `.rahat-${randomBytes(6).toString("hex")}${PARTIAL_SUFFIX}`);
  try {
    const handle = await open(partial, "wx");
    try {
      await handle.writeFile(bytes);
      await handle.sync();
    } finally {
      await handle.close();
    }
    await rename(partial, dest);
  } catch (e) {
    await rm(partial, { force: true });
    throw e;
  }
}

/**
 * Copies what the drive lacks. Counts only, never a name.
 * @returns {Promise<{ copied: number, alreadyThere: number, failed: number, listFailed: number }>}
 */
export async function copyToDrive({ supabase, folder, buckets = BUCKETS }) {
  const counts = { copied: 0, alreadyThere: 0, failed: 0, listFailed: 0 };
  for (const bucket of buckets) {
    let files;
    try {
      files = await listBucket(supabase, bucket);
    } catch {
      counts.listFailed += 1;
      continue;
    }
    for (const file of files) {
      try {
        const dest = destinationFor(folder, bucket, file.name);
        const held = await sizeOnDrive(dest);
        if (held !== null) {
          // Never overwritten, but a short file is no copy: it is counted as failed so the report says so.
          if (file.size !== undefined && held !== file.size) counts.failed += 1;
          else counts.alreadyThere += 1;
          continue;
        }
        const { data, error } = await supabase.storage.from(bucket).download(file.name);
        if (error || !data) throw new Error("download failed");
        const bytes = new Uint8Array(await data.arrayBuffer());
        // A short or empty download is a failure, never a copy (a size the listing gave must match).
        if (file.size !== undefined && bytes.length !== file.size) throw new Error("size differs");
        await mkdir(dirname(dest), { recursive: true });
        await placeFile(dest, bytes);
        counts.copied += 1;
      } catch {
        counts.failed += 1;
      }
    }
  }
  return counts;
}

/** The last line of the run, for whoever reads it. */
export function problemReport(counts) {
  const problems = [];
  if (counts.listFailed) problems.push(`${counts.listFailed} bucket listing(s) could not be read`);
  if (counts.failed) problems.push(`${counts.failed} file(s) failed or are short on the drive; a short one is never overwritten, so remove it by hand to copy it again`);
  return problems.length ? `Problem report: ${problems.join("; ")}.` : "Problem report: none";
}
