/**
 * Rahat sorts a leaver's working files on its clock (docs/leaving-plan.md,
 * Part 11, L17a; migration 20261213110000). Each hour, as service_role, it
 * asks the database for the files still to sort (leaver_files_to_sort():
 * files of members of staff whose last day is saved and still to come,
 * not yet sorted at their version, not changed by the admin), reads each one
 * (./file-sort-input.ts), asks Claude where it goes (./file-sort.ts), and
 * keeps the answer (save_file_sort()). A file Rahat cannot read is kept as
 * not sure ("unreadable"), so it goes as every file went before.
 *
 * Capped three times: at most FILES_PER_HOUR files an hour, none started after
 * the hour's moment to stop, and none waited for past the moment the run must
 * end (kept as failed, which the next hour tries again), so a leaver with sixty files is sorted over a few
 * hours, well before her last day (a file costs about half a US cent; the
 * owner's paid runs of 12 December 2026 cost US$0.26 for sixty). The tokens
 * the calls took are counted in the run's summary, as the spend note.
 * A file Claude could not be asked about (no credit, a bad key, too many calls,
 * Anthropic down) is kept as nothing, so none of its three tries is used and it
 * is listed again next hour (#1816); no credit and a bad key also end the
 * hour's sorting, since the next file would meet the same. A file Anthropic
 * itself keeps failing on may be the file's own fault, so after DOWN_HOURS
 * such hours each further one uses a try, and it is not sent every hour until
 * her last day. Those hours are read from the clock's own records (clock_runs),
 * which keep such files by id and version, so no new table is needed.
 * Counts and ids only, never a name or a file's words. Nothing here throws.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { WORKSPACE_BUCKET } from "@/lib/documents/rules";
import type { FileSort, SortInput, SortPart } from "./file-sort";

type Db = SupabaseClient<Database>;

/** Files one hour sorts at most. */
export const FILES_PER_HOUR = 30;

/** The hours Claude's service may fail on one version of a file before each further one uses a try. */
export const DOWN_HOURS = 24;

/** How far back those hours are looked for. */
const DOWN_LOOK_BACK_MS = 7 * 24 * 60 * 60_000;

/** The longest passage the database keeps (leaver_file_pieces_passage_check). */
export const PASSAGE_MAX = 4000;

/** One file to sort, as leaver_files_to_sort() gives it. */
export type FileToSort = Database["public"]["Functions"]["leaver_files_to_sort"]["Returns"][number];

export type FileSortDeps = {
  /** Claude's sort of one file (sortWorkingFile). */
  sort: (leaverName: string, parts: readonly SortPart[], file: SortInput) => Promise<FileSort>;
  /** A Rahat document, sheet or presentation's words (rahatFileInput). */
  readRahat: (title: string, kind: "document" | "sheet" | "slides", body: unknown) => SortInput | null;
  /** An upload's words or bytes (uploadInput). */
  readUpload: (title: string, file: Uint8Array, contentType: string) => Promise<SortInput | null>;
  /** The bytes of a stored file, or null when they cannot be had. */
  download: (storagePath: string) => Promise<Uint8Array | null>;
  /** No file is started after this moment (ms since the epoch). */
  stopBy: number;
  /** A file's sort still running at this moment is left as failed, so the run can be recorded; the next hour tries it again. */
  endBy: number;
};

export type FileSortClock = {
  /** The list of files to sort could not be read. */
  listFailed: boolean;
  /** Files whose answer was kept: with a part, or not sure. */
  sorted: number;
  notSure: number;
  /** Files whose answer could not be kept (the database refused it). */
  failed: number;
  /** Files whose download or sort failed, for the next hour to try again: kept as failed (three tries a version), or not kept when Claude could not be asked. */
  callsFailed: number;
  /** Files left for the next hour because the hour's time ran out, or Claude was refusing every call. */
  waiting: number;
  /** Files Claude's service failed on (down), as "document id:version"; later hours count these. */
  down: string[];
  inputTokens: number;
  outputTokens: number;
};

/** Her parts as the sort takes them, from the list's {key, label} pairs. */
export function partsOf(parts: Json): SortPart[] {
  if (!Array.isArray(parts)) return [];
  return parts.flatMap((p) =>
    p && typeof p === "object" && !Array.isArray(p) && typeof p.key === "string" && typeof p.label === "string" ? [{ key: p.key, label: p.label }] : [],
  );
}

/** Rahat's answer for one file, as the clock keeps it ("unreadable" for a file never sent). */
type Answer = Omit<FileSort, "unsure"> & { unsure: string | null };

/** The file's answer, or "failed" once the run's end comes first: reading it (a download, an upload's words) and Claude's sort both count. */
function answerBefore(endBy: number, answering: Promise<Answer>): Promise<Answer> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<Answer>((resolve) => {
    timer = setTimeout(() => resolve({ partKey: null, reason: "", pieces: [], unsure: "failed" }), Math.max(0, endBy - Date.now()));
  });
  return Promise.race([answering, late]).finally(() => clearTimeout(timer));
}

/** Reads the file and asks Claude: "unreadable" when Rahat cannot read it. */
async function answerOf(f: FileToSort, deps: FileSortDeps): Promise<Answer> {
  const input = await inputOf(f, deps);
  return input === null ? { partKey: null, reason: "", pieces: [], unsure: "unreadable" } : deps.sort(f.leaver_name, partsOf(f.parts), input);
}

/** One file as the sort reads it, or null when Rahat cannot read it. */
async function inputOf(f: FileToSort, deps: FileSortDeps): Promise<SortInput | null> {
  if (f.kind === "upload") {
    if (!f.storage_path || !f.content_type) return null;
    const bytes = await deps.download(f.storage_path);
    return bytes && bytes.byteLength > 0 ? deps.readUpload(f.title, bytes, f.content_type) : null;
  }
  if (f.kind === "document" || f.kind === "sheet" || f.kind === "slides") {
    return f.body === null ? null : deps.readRahat(f.title, f.kind, f.body);
  }
  return null;
}

const versionOf = (f: FileToSort) => `${f.document_id}:${f.version_no}`;

/** In how many of the clock's earlier runs Claude's service failed on each file version; none when they cannot be read, so no try is used on a guess. */
async function downHours(db: Db): Promise<Map<string, number>> {
  const hours = new Map<string, number>();
  const runs = await db
    .from("clock_runs")
    .select("down:summary->fileSort->down")
    .gte("started_at", new Date(Date.now() - DOWN_LOOK_BACK_MS).toISOString());
  if (runs.error) {
    console.error("[clock] reading the hours Claude failed on leavers' files failed:", runs.error.code, runs.error.message);
    return hours;
  }
  for (const { down } of runs.data ?? []) {
    if (!Array.isArray(down)) continue;
    for (const id of down) if (typeof id === "string") hours.set(id, (hours.get(id) ?? 0) + 1);
  }
  return hours;
}

export async function runFileSortClock(db: Db, deps: FileSortDeps): Promise<FileSortClock> {
  const r: FileSortClock = { listFailed: false, sorted: 0, notSure: 0, failed: 0, callsFailed: 0, waiting: 0, down: [], inputTokens: 0, outputTokens: 0 };
  const list = await db.rpc("leaver_files_to_sort", { p_limit: FILES_PER_HOUR });
  if (list.error) {
    console.error("[clock] listing leavers' files to sort failed:", list.error.code, list.error.message);
    return { ...r, listFailed: true };
  }
  const files = list.data ?? [];
  const FAILED: Answer = { partKey: null, reason: "", pieces: [], unsure: "failed" };
  const keep = (f: FileToSort, a: Answer) =>
    db.rpc("save_file_sort", {
      p_school: f.school_id,
      p_leaver: f.leaver_id,
      p_document: f.document_id,
      p_version: f.version_no,
      p_part_key: a.partKey,
      p_reason: a.reason,
      p_unsure: a.partKey === null ? (a.unsure ?? "model") : null,
      p_pieces: a.pieces.map((p) => ({ partKey: p.partKey, passage: p.passage, reason: p.reason })),
    });
  const down: FileToSort[] = [];
  for (const [i, f] of files.entries()) {
    if (Date.now() >= deps.stopBy) {
      r.waiting = files.length - i;
      break;
    }
    // Rahat's answer, or "unreadable" for a file never sent, or "failed" for a
    // download that threw or a reading or sort still running when the run must end.
    let answer: Answer;
    try {
      answer = await answerBefore(deps.endBy, answerOf(f, deps));
    } catch {
      answer = FAILED;
    }
    r.inputTokens += answer.usage?.inputTokens ?? 0;
    r.outputTokens += answer.usage?.outputTokens ?? 0;
    if (answer.trouble) {
      r.callsFailed += 1;
      if (answer.trouble === "down") down.push(f);
      if (answer.trouble === "down" || answer.trouble === "busy") continue;
      r.waiting = files.length - i - 1;
      break;
    }
    // A passage longer than the database keeps fails a check like any other:
    // the file is not sure and goes as before, its other passages still go.
    if (answer.pieces.some((p) => p.passage.length > PASSAGE_MAX)) {
      answer = { ...answer, partKey: null, unsure: "check", pieces: answer.pieces.filter((p) => p.passage.length <= PASSAGE_MAX) };
    }
    const saved = await keep(f, answer);
    if (saved.error) {
      console.error("[clock] keeping a file's sort failed:", saved.error.code, saved.error.message);
      r.failed += 1;
      // Kept as failed instead, so the file counts against its three tries and
      // a refused answer is not paid for again every hour until her last day.
      await keep(f, FAILED);
      continue;
    }
    if (saved.data !== true) continue;
    if (answer.unsure === "failed") r.callsFailed += 1;
    else if (answer.partKey === null) r.notSure += 1;
    else r.sorted += 1;
  }
  r.down = down.map(versionOf);
  const before = down.length > 0 ? await downHours(db) : new Map<string, number>();
  for (const f of down) {
    if ((before.get(versionOf(f)) ?? 0) < DOWN_HOURS) continue;
    const saved = await keep(f, FAILED);
    if (saved.error) console.error("[clock] counting a file's failed try failed:", saved.error.code, saved.error.message);
  }
  const problems = [
    r.listFailed ? "the list of files to sort could not be read" : null,
    r.failed > 0 ? `${r.failed} answers could not be kept` : null,
    r.callsFailed > 0 ? `${r.callsFailed} files could not be read or sorted, and are tried again next hour` : null,
  ].filter((p) => p !== null);
  console.log(
    `[clock] leavers' files: ${r.sorted} sorted, ${r.notSure} not sure, ${r.callsFailed} failed, ${r.waiting} left for the next hour, ${r.inputTokens} tokens in, ${r.outputTokens} out. Problem report: ${problems.length === 0 ? "none" : problems.join("; ")}`,
  );
  return r;
}

export function fileSortOutcome(r: FileSortClock): "ok" | "partial" | "failed" {
  if (r.listFailed) return "failed";
  if (r.failed === 0 && r.callsFailed === 0) return "ok";
  return r.sorted + r.notSure > 0 ? "partial" : "failed";
}

/**
 * The clock's real reader: the Workspace's bucket, as service_role. Storage
 * failing throws, so the file is kept as failed and tried again next hour;
 * only bytes that came back are judged readable or not.
 */
export function downloadFrom(db: Db): (storagePath: string) => Promise<Uint8Array | null> {
  return async (storagePath) => {
    const got = await db.storage.from(WORKSPACE_BUCKET).download(storagePath);
    if (got.error) throw new Error("download failed");
    if (!got.data) return null;
    return new Uint8Array(await got.data.arrayBuffer());
  };
}
