/**
 * A leaving child's progress record and cover page, on Rahat's clock (L8b of
 * docs/leaving-plan.md, Part 7; migration 20261202120000): what /api/clock
 * runs each hour, as service_role. From 6 PM India time on a recorded last
 * day, Rahat numbers each document it still owes (transfer_issue_start()),
 * prints it in the school's own look with the check strip (printIssue()),
 * files it as any issue is (record_server_file(), finish_issue()) and shows
 * it to the family at once (transfer_issue_shown()). Nothing here throws: a
 * failure before filing is logged and counted, and the next hour tries again
 * (an unprinted try stands for an hour, so two clocks never issue twice); the
 * showing, after filing, is tried three times at once, since a filed document
 * is no longer due, and a document filed but still not shown is shown again
 * on a later hour without printing it again (transfer_issues_unshown(), #1160).
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { hashCheckCode, makeCheckCode } from "@/lib/documents/issue-print";
import { issuedFileName, issuedPath, printIssue, type PrintInput } from "@/lib/documents/issuing";
import type { readDocumentLook } from "@/lib/documents/look-read";
import type { Database } from "@/lib/supabase/database.types";
import { coverPage, progressRecordPage, type CoverData, type ProgressData } from "./transfer-pages";

type Db = SupabaseClient<Database>;
type Look = Awaited<ReturnType<typeof readDocumentLook>>;

/** Filed but unshown documents one run shows again at most (#1160). */
export const TRANSFER_UNSHOWN = 50;

/** Documents one run issues at most; a backlog is caught up over several hours. */
export const TRANSFER_PER_RUN = 10;
/**
 * How many due documents one run reads before choosing its batch at random:
 * the list comes oldest first, so a few children whose documents fail every
 * hour would otherwise fill every batch and hold up every other school.
 */
export const TRANSFER_READ = 200;

export type TransferDeps = {
  /** The school's look, read as the service role. */
  look: (schoolId: string) => Promise<Look>;
  /** printIssue(), stood in for in tests. */
  print: typeof printIssue;
  /** fileServerPdf(), stood in for in tests. */
  file: (d: { schoolId: string; userId: string | null; path: string; bytes: Uint8Array; name: string }) => Promise<string>;
  /** No new document is started after this moment (ms). */
  stopBy: number;
};

export type TransferClock = { issued: number; failed: number };

export async function runTransferClock(db: Db, deps: TransferDeps): Promise<TransferClock> {
  // First, what an earlier hour filed but never managed to show to the family (#1160).
  let failed = await showUnshown(db);
  const due = await db.rpc("transfer_packages_due", { p_limit: TRANSFER_READ });
  if (due.error) {
    console.error("[clock] reading the transfer packages due failed:", due.error.code, due.error.message);
    return { issued: 0, failed: failed + 1 };
  }
  let issued = 0;
  const looks = new Map<string, Look>();
  for (const d of batchOf(due.data ?? [], TRANSFER_PER_RUN)) {
    if (Date.now() > deps.stopBy) break;
    try {
      if (await issueOne(db, deps, looks, d)) issued++;
      else failed++;
    } catch (error) {
      console.error("[clock] issuing a transfer package document failed:", error);
      failed++;
    }
  }
  return { issued, failed };
}

/**
 * Shows the family each progress record or cover page an earlier hour filed
 * but could not show, once each: the next hour tries again if this one fails.
 * Answers how many failed.
 */
async function showUnshown(db: Db): Promise<number> {
  const unshown = await db.rpc("transfer_issues_unshown", { p_limit: TRANSFER_UNSHOWN });
  if (unshown.error) {
    console.error("[clock] reading the transfer package documents not yet shown failed:", unshown.error.code, unshown.error.message);
    return 1;
  }
  let failed = 0;
  for (const u of unshown.data ?? []) {
    const shown = await db.rpc("transfer_issue_shown", { p_issue: u.issue_id });
    if (shown.error) {
      console.error("[clock] showing a transfer package document again failed:", shown.error.code, shown.error.message);
      failed++;
    }
  }
  return failed;
}

/**
 * A fair batch of what is due: a random choice of at most `size`, kept in the
 * list's own order, so a child's progress record still comes before his
 * cover page.
 */
export function batchOf<T>(due: readonly T[], size: number, random: () => number = Math.random): T[] {
  if (due.length <= size) return [...due];
  const picked = due.map((d, i) => ({ d, i, key: random() })).sort((a, b) => a.key - b.key).slice(0, size);
  return picked.sort((a, b) => a.i - b.i).map((x) => x.d);
}

async function issueOne(
  db: Db,
  deps: TransferDeps,
  looks: Map<string, Look>,
  d: { school_id: string; student_id: string; kind: string },
): Promise<boolean> {
  const isCover = d.kind === "transfer_cover";
  const data = await db.rpc(isCover ? "transfer_cover_data" : "transfer_progress_data", { p_school: d.school_id, p_student: d.student_id });
  if (data.error || !data.data) {
    console.error("[clock] reading what a transfer package document prints failed:", data.error?.code, data.error?.message);
    return false;
  }
  const body = isCover ? coverPage(data.data as unknown as CoverData) : progressRecordPage(data.data as unknown as ProgressData);

  // The look first: a read that fails here costs no number.
  let look = looks.get(d.school_id);
  if (!look) {
    look = await deps.look(d.school_id);
    looks.set(d.school_id, look);
  }

  const code = makeCheckCode();
  const started = await db.rpc("transfer_issue_start", {
    p_school: d.school_id,
    p_student: d.student_id,
    p_kind: d.kind,
    p_code_hash: hashCheckCode(code),
  });
  const issue = started.data?.[0];
  if (started.error || !issue) {
    console.error("[clock] numbering a transfer package document failed:", started.error?.code, started.error?.hint);
    return false;
  }

  const title = isCover ? "School transfer package" : "Progress record";
  const input: PrintInput = {
    schoolId: d.school_id,
    userId: "",
    kind: "other",
    title,
    studentId: d.student_id,
    layoutId: null,
    sourceDocumentId: null,
    replaces: null,
    termId: null,
    body,
    look,
  };
  const bytes = await deps.print(input, { id: issue.id, number: issue.number, issued_on: issue.issued_on, code });
  if (!bytes) return false;

  const fileId = await deps.file({
    schoolId: d.school_id,
    userId: null,
    path: issuedPath(d.school_id, issue.id),
    bytes,
    name: issuedFileName(issue.number, title),
  });
  const finished = await db.rpc("finish_issue", { p_issue: issue.id, p_file: fileId });
  if (finished.error) {
    console.error("[clock] filing a transfer package document failed:", finished.error.code, finished.error.message);
    return false;
  }
  // Once filed it is no longer due, so nothing tries this step again next hour: try it here up to three times.
  for (let attempt = 1; ; attempt++) {
    const shown = await db.rpc("transfer_issue_shown", { p_issue: issue.id });
    if (!shown.error) return true;
    console.error("[clock] showing a transfer package document failed:", attempt, shown.error.code, shown.error.message);
    if (attempt === 3) return false;
  }
}

export function transferOutcome(r: TransferClock): "ok" | "partial" | "failed" {
  if (r.failed === 0) return "ok";
  return r.issued > 0 ? "partial" : "failed";
}
