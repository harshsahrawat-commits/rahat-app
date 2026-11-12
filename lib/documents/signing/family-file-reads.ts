/**
 * What staff read of families' uploads (the signing tail's S6;
 * docs/documents.md, section 4, "A file families upload"): on a notice's page, the
 * file it asks each family for and each family's newest upload; on a child's
 * page, the files the child's family uploaded in answer to notices, "from the
 * family".
 *
 * Every read is the person's own. notice_files_given() (migration
 * 20261111060000) answers a notice's files to its sender, and a family's
 * upload also to the admin, the principal and staff who may read the child.
 * On a notice's page what it asked for comes from the attachment the person
 * may read; on a child's page child_family_files() (migration 20261112230000)
 * answers, to the same people, each upload with its notice's title and what
 * it asked for, so a Class teacher who neither sent nor received the notice
 * still sees what the file is (#791).
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { readData } from "@/lib/supabase/read-guard";

type Db = SupabaseClient<Database>;

/** A family's newest upload to a notice, for one child. */
export type FamilyUpload = {
  /** The notice_files row, which the download route names. */
  rowId: string;
  studentId: string;
  /** The child's name, or null when the person may not read it. */
  name: string | null;
  fileName: string;
  givenAt: string;
};

type GivenRow = Database["public"]["Functions"]["notice_files_given"]["Returns"][number];

/** A family's rows only, the newest per child first, as the database ordered them (newest first). */
function newestPerChild(rows: readonly GivenRow[]): FamilyUpload[] {
  const seen = new Set<string>();
  const out: FamilyUpload[] = [];
  for (const r of rows) {
    if (!r.student_id || seen.has(r.student_id)) continue;
    seen.add(r.student_id);
    out.push({ rowId: r.file_row_id, studentId: r.student_id, name: r.name, fileName: r.original_name, givenAt: r.given_at });
  }
  return out;
}

export type NoticeFamilyFiles = { asksFile: string; uploads: FamilyUpload[] };

/**
 * The file a notice asks families for, and each family's newest upload; null
 * when it asks for none, or the person may not read what it carries (its
 * sender and the admin read the attachment).
 */
export async function readNoticeFamilyFiles(db: Db, noticeId: string): Promise<NoticeFamilyFiles | null> {
  const attachment = readData(await db.from("notice_attachments").select("asks_file").eq("notice_id", noticeId).maybeSingle());
  if (!attachment?.asks_file) return null;
  const given = readData(await db.rpc("notice_files_given", { p_notice: noticeId })) ?? [];
  return { asksFile: attachment.asks_file, uploads: newestPerChild(given) };
}

/** One upload on the child's page: what it answered, and when. */
export type ChildFamilyFile = {
  noticeId: string;
  rowId: string;
  fileName: string;
  givenAt: string;
  /** The notice's title. */
  noticeTitle: string;
  /** What the notice asked for, or null when it no longer names it. */
  asksFile: string | null;
};

/**
 * The files a child's family uploaded in answer to notices, newest first, one
 * per notice (the newest), for whoever may read them.
 */
export async function readChildFamilyFiles(db: Db, studentId: string): Promise<ChildFamilyFile[]> {
  const rows = readData(await db.rpc("child_family_files", { p_student: studentId })) ?? [];
  return rows.map((r) => ({
    noticeId: r.notice_id,
    rowId: r.file_row_id,
    fileName: r.original_name,
    givenAt: r.given_at,
    noticeTitle: r.notice_title,
    asksFile: r.asks_file,
  }));
}
