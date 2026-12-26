/**
 * The Workspace's operations (docs/documents-plan.md, section 3, step 2; the
 * documents' core brief, pull request 2): what the screens, and later the
 * Rahat bar, call to make, save, lock, share, comment on, delete and restore
 * a working document, sheet or presentation, and to record an upload.
 *
 * The database holds every rule (migration 20261101200000_documents_core.sql):
 * who may open, edit or own a document, the lock, the version check, current
 * staff only, the Deleted list. These functions call it as the signed-in
 * person and put its refusals into a small set of reasons; the caller puts a
 * reason into words (lib/documents/words.ts). Nothing here reads past the
 * rules, and nothing here uses the secret key: the upload links and the
 * file links that need it are made in app/actions/documents.ts, after the
 * person's own read.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { copyTitle, type CommentAnchor, type ShareAccess } from "./rules";

type Db = SupabaseClient<Database>;

/** A file Rahat edits itself, as the Workspace keeps its kind. */
export type RahatKind = "document" | "sheet" | "slides";

/** Why the database refused, as a reason the caller words. */
export type DocumentsRefusal =
  | "not_staff"
  | "title"
  | "kind"
  | "not_found"
  | "no_access"
  | "locked"
  | "not_locked"
  | "stale"
  | "body"
  | "share"
  | "comment"
  | "deleted"
  | "file"
  | "not_admin"
  | "waiting"
  | "signing"
  | "picture"
  | "letter_being_written"
  | "try_again";

export type DocumentsResult<T> = { ok: true; value: T } | { ok: false; refusal: DocumentsRefusal };

const HINTS: Record<string, DocumentsRefusal> = {
  documents_not_staff: "not_staff",
  documents_title: "title",
  documents_kind: "kind",
  documents_not_found: "not_found",
  documents_no_access: "no_access",
  documents_locked: "locked",
  documents_not_locked: "not_locked",
  documents_stale: "stale",
  documents_body: "body",
  documents_share: "share",
  documents_comment: "comment",
  documents_deleted: "deleted",
  documents_file: "file",
  documents_not_admin: "not_admin",
  documents_waiting: "waiting",
  documents_signing: "signing",
  documents_picture: "picture",
  // Restoring a relieving letter while a colleague writes one about the same person (restore_document(), audit F-062).
  documents_letter_being_written: "letter_being_written",
};

type DbError = { code?: string; hint?: string | null; message?: string };

/** The database's refusal as a reason; anything else is logged and is "try again". */
export function refusalFor(error: DbError, where: string): DocumentsRefusal {
  const known = error.hint ? HINTS[error.hint] : undefined;
  if (known) return known;
  if (error.code === "42501") return "no_access";
  console.error(`[documents] ${where} failed:`, error);
  return "try_again";
}

function refused<T>(error: DbError, where: string): DocumentsResult<T> {
  return { ok: false, refusal: refusalFor(error, where) };
}

// ─── Making and saving ──────────────────────────────────────────────────────

export type NewDocument = {
  schoolId: string;
  title: string;
  /**
   * A Rahat sheet (migration 20261110090000) or presentation (migration
   * 20261112200000), which always comes with its body; a document when left out.
   */
  kind?: RahatKind;
  /** Rahat's own JSON; an empty document when left out. */
  body?: Json;
  /** A working template ("Save as template"). */
  isTemplate?: boolean;
  /** For a document made from an uploaded Word file: the original, kept beside it. */
  fileId?: string;
};

/** A new Rahat document, sheet or presentation, with its first version, in the person's own Workspace. Answers its id. */
export async function createDocument(db: Db, d: NewDocument): Promise<DocumentsResult<string>> {
  const { data, error } = await db.rpc("create_document", {
    p_school_id: d.schoolId,
    p_kind: d.kind ?? "document",
    p_title: d.title,
    ...(d.body !== undefined ? { p_body: d.body } : {}),
    ...(d.fileId ? { p_file_id: d.fileId } : {}),
    p_is_template: d.isTemplate ?? false,
  });
  if (error) return refused(error, "create_document");
  return { ok: true, value: data as string };
}

/**
 * A new Rahat document in the person's own Workspace, started from one of the
 * school's documents in use and remembering that version and the child it
 * was made for (create_document_from_layout(); Issue offers both). Answers
 * its id.
 */
export async function createDocumentFromLayout(
  db: Db,
  d: { schoolId: string; layoutId: string; studentId: string | null; title: string; body: Json },
): Promise<DocumentsResult<string>> {
  const { data, error } = await db.rpc("create_document_from_layout", {
    p_school_id: d.schoolId,
    p_layout: d.layoutId,
    p_student: d.studentId,
    p_title: d.title,
    p_body: d.body,
  });
  if (error) return refused(error, "create_document_from_layout");
  return { ok: true, value: data as string };
}

/** An uploaded file, recorded first, as an entry in the person's own Workspace. Answers its id. */
export async function createUploadEntry(db: Db, u: { schoolId: string; title: string; fileId: string }): Promise<DocumentsResult<string>> {
  const { data, error } = await db.rpc("create_document", {
    p_school_id: u.schoolId,
    p_kind: "upload",
    p_title: u.title,
    p_file_id: u.fileId,
  });
  if (error) return refused(error, "create_document (upload)");
  return { ok: true, value: data as string };
}

/**
 * Takes or renews the lock for two minutes. Someone else's live lock is
 * refused ("locked") unless takeOver is true, after the screen has asked.
 * Answers until when it is held.
 */
export async function lockDocument(db: Db, documentId: string, takeOver = false): Promise<DocumentsResult<string>> {
  const { data, error } = await db.rpc("lock_document", { p_document: documentId, p_take_over: takeOver });
  if (error) return refused(error, "lock_document");
  return { ok: true, value: data as string };
}

/** Lets go of the lock the person holds; nothing if they don't hold it. */
export async function unlockDocument(db: Db, documentId: string): Promise<DocumentsResult<null>> {
  const { error } = await db.rpc("unlock_document", { p_document: documentId });
  if (error) return refused(error, "unlock_document");
  return { ok: true, value: null };
}

/** Whether the database may still count this lock as held, allowing a minute between its clock and this one. */
function mayBeLocked(until: string | null): boolean {
  return until !== null && Date.parse(until) > Date.now() - 60_000;
}

/**
 * Saves a new version on top of the one the person last saw, while they hold
 * the lock. "stale" means someone saved after they opened it: the screen
 * offers "Save as a copy" (saveAsCopy), so nothing is lost. Answers the new
 * version's number.
 *
 * The version is read before the save, so a save the database would refuse as
 * stale is answered at once and not sent. It began because save_document()
 * refused one with the code 40001, which the hosted API server (PostgREST 14)
 * repeats without end (#1817); since 20261226080000 it is an ordinary refusal.
 * The database still decides: a save made under the same person's lock between
 * the read and the save (their other tab, or Rahat's edit for them) reaches
 * its refusal, and says the same.
 */
export async function saveDocument(
  db: Db,
  s: { documentId: string; seenVersion: number; body: Json; name?: string | null },
): Promise<DocumentsResult<number>> {
  const now = await db.from("workspace_documents").select("version_no, locked_until").eq("id", s.documentId).maybeSingle();
  // Not known to be safe to send: the screen keeps the words and tries again.
  if (now.error) return refused(now.error, "reading the version before save_document");
  if (now.data && now.data.version_no !== s.seenVersion && mayBeLocked(now.data.locked_until)) {
    // save_document() asks for the lock before it compares versions, so it
    // says stale only to the lock's holder. Asking for the lock tells who
    // that is: it renews the person's own, and refuses with the same reasons
    // the save would (a colleague editing, waiting to be issued, deleted, only
    // to view). With no lock held the save is sent: the database answers "not
    // locked", and no lock is taken for a page that may already be closed.
    const lock = await lockDocument(db, s.documentId);
    return lock.ok ? { ok: false, refusal: "stale" } : lock;
  }
  const { data, error } = await db.rpc("save_document", {
    p_document: s.documentId,
    p_seen_version: s.seenVersion,
    p_body: s.body,
    ...(s.name ? { p_name: s.name } : {}),
  });
  if (error) return refused(error, "save_document");
  return { ok: true, value: data as number };
}

/**
 * The person's words, kept as a new document (or their cells as a new
 * sheet, or their slides as a new presentation) in their own Workspace,
 * when their save was refused because someone saved first, or when they may
 * only view. Answers the copy's id.
 */
export async function saveAsCopy(
  db: Db,
  c: { schoolId: string; title: string; body: Json; kind?: RahatKind },
): Promise<DocumentsResult<string>> {
  return createDocument(db, { schoolId: c.schoolId, kind: c.kind ?? "document", title: copyTitle(c.title), body: c.body });
}

export async function renameDocument(db: Db, documentId: string, title: string): Promise<DocumentsResult<null>> {
  const { error } = await db.rpc("rename_document", { p_document: documentId, p_title: title });
  if (error) return refused(error, "rename_document");
  return { ok: true, value: null };
}

// ─── The school's slide template ────────────────────────────────────────────

export type SchoolSlidesTemplate = { documentId: string; title: string; body: Json };

/**
 * The school's slide template as its staff start from it
 * (school_slides_template(), migration 20261112200000): the presentation's id,
 * title and newest version, or null when there is none or it is in the
 * Deleted list.
 */
export async function schoolSlidesTemplate(db: Db, schoolId: string): Promise<DocumentsResult<SchoolSlidesTemplate | null>> {
  const { data, error } = await db.rpc("school_slides_template", { p_school_id: schoolId });
  if (error) return refused(error, "school_slides_template");
  const row = data?.[0];
  return { ok: true, value: row ? { documentId: row.document_id, title: row.title, body: row.body } : null };
}

/**
 * The admin or the principal makes one of their own presentations the
 * school's slide template, or clears it with null
 * (set_school_slides_template(), migration 20261112200000). Anyone else, or a
 * presentation that is not their own, is refused by the database.
 */
export async function setSchoolSlidesTemplate(db: Db, t: { schoolId: string; documentId: string | null }): Promise<DocumentsResult<null>> {
  const { error } = await db.rpc("set_school_slides_template", { p_school_id: t.schoolId, p_document: t.documentId });
  if (error) return refused(error, "set_school_slides_template");
  return { ok: true, value: null };
}

// ─── Sharing and comments ───────────────────────────────────────────────────

/** The owner shares by name, to view or to edit, with one of the school's current staff. */
export async function shareDocument(db: Db, documentId: string, userId: string, access: ShareAccess): Promise<DocumentsResult<null>> {
  const { error } = await db.rpc("share_document", { p_document: documentId, p_user: userId, p_access: access });
  if (error) return refused(error, "share_document");
  return { ok: true, value: null };
}

/** The owner stops sharing with someone, or a person removes a document shared with them. */
export async function unshareDocument(db: Db, documentId: string, userId: string): Promise<DocumentsResult<null>> {
  const { error } = await db.rpc("unshare_document", { p_document: documentId, p_user: userId });
  if (error) return refused(error, "unshare_document");
  return { ok: true, value: null };
}

/** A comment, anchored outside the document, or a reply to one. Answers its id. */
export async function commentOnDocument(
  db: Db,
  c: { documentId: string; body: string; anchor: CommentAnchor; parentId?: string | null },
): Promise<DocumentsResult<string>> {
  const { data, error } = await db.rpc("comment_on_document", {
    p_document: c.documentId,
    p_body: c.body,
    p_anchor: c.anchor as Json,
    ...(c.parentId ? { p_parent: c.parentId } : {}),
  });
  if (error) return refused(error, "comment_on_document");
  return { ok: true, value: data as string };
}

/** Its author, or anyone who may edit, resolves a comment thread. */
export async function resolveComment(db: Db, commentId: string): Promise<DocumentsResult<null>> {
  const { error } = await db.rpc("resolve_comment", { p_comment: commentId });
  if (error) return refused(error, "resolve_comment");
  return { ok: true, value: null };
}

// ─── Deleting, restoring, handing over ──────────────────────────────────────

/** The owner puts a document in the Deleted list for 30 days, for everyone it was shared with too. */
export async function deleteDocument(db: Db, documentId: string): Promise<DocumentsResult<null>> {
  const { error } = await db.rpc("delete_document", { p_document: documentId });
  if (error) return refused(error, "delete_document");
  return { ok: true, value: null };
}

/** The owner brings a document back from the Deleted list. */
export async function restoreDocument(db: Db, documentId: string): Promise<DocumentsResult<null>> {
  const { error } = await db.rpc("restore_document", { p_document: documentId });
  if (error) return refused(error, "restore_document");
  return { ok: true, value: null };
}

/** The admin hands the documents of someone who has left to a member of current staff, every one except a letter about a member of staff (a relieving letter, which stays the admin's: 20261203090000). Answers how many moved. */
export async function handOverDocuments(
  db: Db,
  h: { schoolId: string; fromUserId: string; toUserId: string },
): Promise<DocumentsResult<number>> {
  const { data, error } = await db.rpc("hand_over_documents", {
    p_school_id: h.schoolId,
    p_from_user: h.fromUserId,
    p_to_user: h.toUserId,
  });
  if (error) return refused(error, "hand_over_documents");
  return { ok: true, value: (data as number) ?? 0 };
}

// ─── Uploads ────────────────────────────────────────────────────────────────

/**
 * Records a file the person uploaded through a one-time link, once the
 * storage service has it, with the fingerprint Rahat's server computed from
 * the stored bytes. Recording it again answers the same id.
 */
export async function recordUpload(
  db: Db,
  u: { schoolId: string; fileId: string; originalName: string; sha256: string },
): Promise<DocumentsResult<string>> {
  const { data, error } = await db.rpc("record_upload", {
    p_school_id: u.schoolId,
    p_file_id: u.fileId,
    p_original_name: u.originalName,
    p_sha256: u.sha256,
  });
  if (error) return refused(error, "record_upload");
  return { ok: true, value: data as string };
}
