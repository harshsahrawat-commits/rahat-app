/**
 * The Workspace's reads, for the pages that show it (the documents' core,
 * pull request 4) and for the actions that need a document's title or its
 * file first. Every read is the signed-in person's own, so row-level
 * security decides what comes back (document_access(), file_readable());
 * nothing here uses the secret key.
 *
 * A failed read throws (readData), so a page shows "couldn't load" rather
 * than an empty Workspace (#33).
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { readData } from "@/lib/supabase/read-guard";
import { todayInIndia } from "@/lib/attendance/register";
import { ACCOUNT_KINDS } from "@/lib/roles";
import { hasJoined } from "@/lib/school/joined";
import { DELETED_DAYS, type CommentAnchor, type ShareAccess } from "./rules";

type Db = SupabaseClient<Database>;

export type Access = "own" | ShareAccess;

/**
 * What a Workspace file is: a Rahat document, a Rahat sheet (migration
 * 20261110090000), a Rahat presentation (migration 20261112200000), or an
 * uploaded file.
 */
export type WorkspaceKind = "document" | "sheet" | "slides" | "upload";

/** A kind as the table keeps it; one this app does not know yet opens as a document, as before the sheet. */
export function workspaceKind(raw: string): WorkspaceKind {
  return raw === "upload" || raw === "sheet" || raw === "slides" ? raw : "document";
}

export type WorkspaceItem = {
  id: string;
  title: string;
  kind: WorkspaceKind;
  /** An upload's kind of file (its content type), or null for a Rahat document. */
  fileType: string | null;
  isTemplate: boolean;
  ownerId: string;
  ownerName: string;
  /** The person's own access: own, edit or view. */
  access: Access;
  /** Someone is editing it now (the lock is live), and who. */
  editingBy: string | null;
  updatedAt: string;
  /** When its newest version was saved and by whom; null before the first save (and for an upload). */
  savedAt: string | null;
  savedByName: string | null;
  /** Who the person's own document is shared with, by name; empty for others' documents. */
  sharedWith: { name: string; access: ShareAccess }[];
  deletedAt: string | null;
};

export type Workspace = {
  /** My documents: the person's own, not deleted, newest change first. */
  mine: WorkspaceItem[];
  /** Shared with me: others' documents shared with the person, not deleted. */
  shared: WorkspaceItem[];
  /** Deleted: in the Deleted list for the last 30 days, the person's own and those shared with them. */
  deleted: WorkspaceItem[];
};

/** A colleague's name as the Workspace shows it. */
const nameOf = (row: { full_name: string | null; email: string | null } | undefined) => row?.full_name?.trim() || row?.email?.trim() || "A colleague";

/** The names of these people at the school, by their sign-in id. */
export async function namesFor(db: Db, schoolId: string, userIds: Iterable<string | null>): Promise<Map<string, string>> {
  const ids = [...new Set([...userIds].filter((x): x is string => typeof x === "string"))];
  if (ids.length === 0) return new Map();
  const rows = readData(await db.from("staff").select("user_id, full_name, email").eq("school_id", schoolId).in("user_id", ids)) ?? [];
  return new Map(rows.filter((r) => r.user_id).map((r) => [r.user_id as string, nameOf(r)]));
}

const isLive = (until: string | null, now: Date) => until !== null && new Date(until).getTime() > now.getTime();

/** How many documents' newest versions one read asks for (each is a pair in the address). */
const VERSIONS_AT_ONCE = 40;

/** The newest version of each of these documents: when it was saved and by whom. */
async function newestVersions(
  db: Db,
  docs: { id: string; version_no: number }[],
): Promise<Map<string, { savedAt: string; savedBy: string | null }>> {
  const saved = docs.filter((d) => d.version_no > 0);
  const out = new Map<string, { savedAt: string; savedBy: string | null }>();
  for (let i = 0; i < saved.length; i += VERSIONS_AT_ONCE) {
    const pairs = saved
      .slice(i, i + VERSIONS_AT_ONCE)
      .map((d) => `and(document_id.eq.${d.id},version_no.eq.${d.version_no})`)
      .join(",");
    const rows = readData(await db.from("document_versions").select("document_id, saved_at, saved_by").or(pairs)) ?? [];
    for (const r of rows) out.set(r.document_id, { savedAt: r.saved_at, savedBy: r.saved_by });
  }
  return out;
}

/**
 * The school's slide template's id, for New presentation and the template's
 * own page (the slides plan, pull request 7), or null when there is none.
 * Read through school_slides_template(), which leaves out a template now in
 * the Deleted list, so New presentation offers it only while it can be
 * copied; only its id comes back, not its slides.
 */
export async function readSlidesTemplateId(db: Db, schoolId: string): Promise<string | null> {
  const rows = readData(await db.rpc("school_slides_template", { p_school_id: schoolId }).select("document_id"));
  return rows?.[0]?.document_id ?? null;
}

/** The person's Workspace at this school: My documents, Shared with me and Deleted. */
export async function listWorkspace(db: Db, w: { schoolId: string; userId: string; now?: Date }): Promise<Workspace> {
  const now = w.now ?? new Date();
  const [docs, shares] = await Promise.all([
    db
      .from("workspace_documents")
      .select("id, title, kind, is_template, owner_id, version_no, locked_by, locked_until, deleted_at, updated_at, file_id")
      .eq("school_id", w.schoolId)
      .order("updated_at", { ascending: false }),
    db.from("document_shares").select("document_id, access").eq("school_id", w.schoolId).eq("user_id", w.userId),
  ]);
  const rows = readData(docs) ?? [];
  const access = new Map((readData(shares) ?? []).map((s) => [s.document_id, s.access as ShareAccess]));
  const ownIds = rows.filter((r) => r.owner_id === w.userId && !r.deleted_at).map((r) => r.id);
  // Each upload's kind of file, so the list can tell fees.xlsx from fees.csv
  // (both titled "fees"), found in the browser check of pull request 6.
  const fileIds = [...new Set(rows.filter((r) => r.kind === "upload" && r.file_id).map((r) => r.file_id as string))];
  const [versions, ownShares, files] = await Promise.all([
    newestVersions(db, rows.filter((r) => !r.deleted_at)),
    ownIds.length > 0
      ? db.from("document_shares").select("document_id, user_id, access, shared_at").in("document_id", ownIds).order("shared_at")
      : Promise.resolve({ data: [], error: null }),
    fileIds.length > 0 ? db.from("files").select("id, content_type").in("id", fileIds) : Promise.resolve({ data: [], error: null }),
  ]);
  const shareRows = (readData(ownShares) ?? []) as { document_id: string; user_id: string; access: string }[];
  const fileTypes = new Map(((readData(files) ?? []) as { id: string; content_type: string }[]).map((f) => [f.id, f.content_type]));
  const names = await namesFor(db, w.schoolId, [
    ...rows.flatMap((r) => [r.owner_id, isLive(r.locked_until, now) ? r.locked_by : null]),
    ...[...versions.values()].map((v) => v.savedBy),
    ...shareRows.map((s) => s.user_id),
  ]);
  const who = (id: string | null) => (id === null ? "A colleague" : id === w.userId ? "You" : (names.get(id) ?? "A colleague"));
  const since = now.getTime() - DELETED_DAYS * 86_400_000;

  const workspace: Workspace = { mine: [], shared: [], deleted: [] };
  for (const r of rows) {
    const mine = r.owner_id === w.userId;
    const a: Access | undefined = mine ? "own" : access.get(r.id);
    // Row-level security already keeps out what the person may not open;
    // a row without an access here was shared and taken back meanwhile.
    if (!a) continue;
    const item: WorkspaceItem = {
      id: r.id,
      title: r.title,
      kind: workspaceKind(r.kind),
      fileType: r.kind === "upload" && r.file_id ? (fileTypes.get(r.file_id) ?? null) : null,
      isTemplate: r.is_template,
      ownerId: r.owner_id,
      ownerName: mine ? "You" : (names.get(r.owner_id) ?? "A colleague"),
      access: a,
      editingBy: isLive(r.locked_until, now) && r.locked_by ? (r.locked_by === w.userId ? "You" : (names.get(r.locked_by) ?? "A colleague")) : null,
      updatedAt: r.updated_at,
      savedAt: versions.get(r.id)?.savedAt ?? null,
      savedByName: versions.has(r.id) ? who(versions.get(r.id)!.savedBy) : null,
      sharedWith: mine
        ? // A share to the owner themself is left out: it is kept when a leaver's files pass to a colleague who had
          // the document shared with them, so moving her last day later gives back the access they had (L7a).
          shareRows.filter((s) => s.document_id === r.id && s.user_id !== w.userId).map((s) => ({ name: who(s.user_id), access: s.access as ShareAccess }))
        : [],
      deletedAt: r.deleted_at,
    };
    if (r.deleted_at) {
      // A document an issued one came from stays past 30 days; the list shows the last 30.
      if (new Date(r.deleted_at).getTime() >= since) workspace.deleted.push(item);
    } else if (mine) workspace.mine.push(item);
    else workspace.shared.push(item);
  }
  // Newest change first: the last save, or the last rename or upload for one never saved.
  const changed = (i: WorkspaceItem) => i.savedAt ?? i.updatedAt;
  workspace.mine.sort((a, b) => changed(b).localeCompare(changed(a)));
  workspace.shared.sort((a, b) => changed(b).localeCompare(changed(a)));
  workspace.deleted.sort((a, b) => (b.deletedAt ?? "").localeCompare(a.deletedAt ?? ""));
  return workspace;
}

export type DocumentShare = { userId: string; name: string; access: ShareAccess; sharedAt: string };

export type DocumentComment = {
  id: string;
  parentId: string | null;
  authorId: string | null;
  authorName: string;
  body: string;
  anchor: CommentAnchor;
  createdAt: string;
  resolved: boolean;
};

export type DocumentFile = { id: string; name: string; contentType: string; sizeBytes: number };

export type DocumentView = {
  id: string;
  schoolId: string;
  title: string;
  kind: WorkspaceKind;
  isTemplate: boolean;
  ownerId: string;
  ownerName: string;
  access: Access;
  /** The newest saved version: its number, body and who saved it when. */
  versionNo: number;
  body: Json | null;
  savedAt: string | null;
  savedByName: string | null;
  /** The lock, while it is live: who holds it and until when. */
  lock: { byMe: boolean; name: string; until: string } | null;
  deletedAt: string | null;
  /** An upload's file, or the original Word file a document was made from. */
  file: DocumentFile | null;
  /** The school's document (a layout version) it was started from, and the child it was made for (Issue offers both). */
  layoutId: string | null;
  studentId: string | null;
  /** The member of staff a letter is about, such as a leaver's relieving letter (L11); issued by the admin alone. */
  staffId: string | null;
  shares: DocumentShare[];
  comments: DocumentComment[];
};

/**
 * The Workspace upload a Rahat document, sheet or presentation was made from,
 * for its page's Open the original (#813): the upload holding the same file
 * that the person may open (row-level security answers only those), one still
 * in the Workspace before one in Deleted, the oldest first. Null when none is
 * theirs to open, such as a colleague's file shared only as the document made
 * from it; the page then saves the file under its own name instead.
 */
export async function readOriginalUpload(db: Db, r: { schoolId: string; fileId: string }): Promise<string | null> {
  const rows = readData(
    await db
      .from("workspace_documents")
      .select("id")
      .eq("school_id", r.schoolId)
      .eq("file_id", r.fileId)
      .eq("kind", "upload")
      .order("deleted_at", { ascending: true, nullsFirst: true })
      .order("created_at", { ascending: true })
      .limit(1),
  ) as { id: string }[] | null;
  return rows?.[0]?.id ?? null;
}

/** One document as the person may open it, or null when they may not (or it is gone). */
export async function readDocument(
  db: Db,
  r: { schoolId: string; documentId: string; userId: string; now?: Date },
): Promise<DocumentView | null> {
  const now = r.now ?? new Date();
  const doc = readData(
    await db
      .from("workspace_documents")
      .select("id, school_id, title, kind, is_template, owner_id, version_no, locked_by, locked_until, deleted_at, file_id, layout_id, student_id, staff_id")
      .eq("id", r.documentId)
      .eq("school_id", r.schoolId)
      .maybeSingle(),
  );
  if (!doc) return null;
  const [access, version, shares, comments, file] = await Promise.all([
    db.rpc("document_access", { p_document: doc.id }),
    doc.version_no > 0
      ? db.from("document_versions").select("body, saved_at, saved_by").eq("document_id", doc.id).eq("version_no", doc.version_no).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    db.from("document_shares").select("user_id, access, shared_at").eq("document_id", doc.id).order("shared_at"),
    db
      .from("document_comments")
      .select("id, parent_id, author_id, body, anchor, created_at, resolved_at")
      .eq("document_id", doc.id)
      .order("created_at"),
    doc.file_id
      ? db.from("files").select("id, original_name, content_type, size_bytes").eq("id", doc.file_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  const a = readData(access);
  if (a !== "own" && a !== "edit" && a !== "view") return null;
  let v = readData(version) as { body: Json; saved_at: string; saved_by: string | null } | null;
  // A leaver in their last days may view a file that passed to a colleague, but
  // reads only the versions saved by the end of their last day (20261202230000):
  // when the newest is closed to them, they see the newest of their own.
  if (!v && doc.version_no > 0 && a === "view") {
    v = readData(
      await db
        .from("document_versions")
        .select("body, saved_at, saved_by")
        .eq("document_id", doc.id)
        .order("version_no", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ) as typeof v;
  }
  // A share row of the owner's own (a leaver's file that passed to someone it was shared with, L7a) is not a share.
  const shareRows = (readData(shares) ?? []).filter((s) => s.user_id !== doc.owner_id);
  const commentRows = readData(comments) ?? [];
  const f = readData(file) as { id: string; original_name: string; content_type: string; size_bytes: number } | null;
  const lockLive = isLive(doc.locked_until, now) && doc.locked_by !== null;
  const names = await namesFor(db, r.schoolId, [
    doc.owner_id,
    v?.saved_by ?? null,
    lockLive ? doc.locked_by : null,
    ...shareRows.map((s) => s.user_id),
    ...commentRows.map((c) => c.author_id),
  ]);
  const who = (id: string | null) => (id === null ? "A colleague" : id === r.userId ? "You" : (names.get(id) ?? "A colleague"));

  return {
    id: doc.id,
    schoolId: doc.school_id,
    title: doc.title,
    kind: workspaceKind(doc.kind),
    isTemplate: doc.is_template,
    ownerId: doc.owner_id,
    ownerName: who(doc.owner_id),
    access: a,
    versionNo: doc.version_no,
    body: v?.body ?? null,
    savedAt: v?.saved_at ?? null,
    savedByName: v ? who(v.saved_by) : null,
    lock: lockLive ? { byMe: doc.locked_by === r.userId, name: who(doc.locked_by), until: doc.locked_until as string } : null,
    deletedAt: doc.deleted_at,
    file: f ? { id: f.id, name: f.original_name, contentType: f.content_type, sizeBytes: f.size_bytes } : null,
    layoutId: doc.layout_id ?? null,
    studentId: doc.student_id ?? null,
    staffId: doc.staff_id ?? null,
    shares: shareRows.map((s) => ({ userId: s.user_id, name: who(s.user_id), access: s.access as ShareAccess, sharedAt: s.shared_at })),
    comments: commentRows.map((c) => ({
      id: c.id,
      parentId: c.parent_id,
      authorId: c.author_id,
      authorName: who(c.author_id),
      body: c.body,
      anchor: (c.anchor ?? {}) as CommentAnchor,
      createdAt: c.created_at,
      resolved: c.resolved_at !== null,
    })),
  };
}

/**
 * The document open on a person's screen as Rahat's bar is told of it with
 * each question asked on its page (lib/agent/tools/documents.ts,
 * screenNote): its name, its kind and who is editing it, never its words
 * or anyone's name, so it costs two reads rather than readDocument's six.
 */
export type DocumentOnScreen = {
  title: string;
  kind: WorkspaceKind;
  /** An upload's kind of file, or null for a Rahat document, sheet or presentation. */
  contentType: string | null;
  access: Access;
  /** Who holds the live lock: the person, a colleague, or nobody. */
  editing: "you" | "colleague" | null;
};

/** The document on screen, as the person may open it; null when they may not, or it is in the Deleted list. */
export async function readDocumentOnScreen(
  db: Db,
  r: { schoolId: string; documentId: string; userId: string; now?: Date },
): Promise<DocumentOnScreen | null> {
  const now = r.now ?? new Date();
  const [row, access] = await Promise.all([
    db
      .from("workspace_documents")
      .select("title, kind, locked_by, locked_until, deleted_at, file_id")
      .eq("id", r.documentId)
      .eq("school_id", r.schoolId)
      .maybeSingle(),
    db.rpc("document_access", { p_document: r.documentId }),
  ]);
  const doc = readData(row);
  const a = readData(access);
  if (!doc || doc.deleted_at !== null || (a !== "own" && a !== "edit" && a !== "view")) return null;
  const file = doc.file_id ? readData(await db.from("files").select("content_type").eq("id", doc.file_id).maybeSingle()) : null;
  const lockLive = isLive(doc.locked_until, now) && doc.locked_by !== null;
  return {
    title: doc.title,
    kind: workspaceKind(doc.kind),
    contentType: file?.content_type ?? null,
    access: a,
    editing: !lockLive ? null : doc.locked_by === r.userId ? "you" : "colleague",
  };
}

export type VersionEntry = { versionNo: number; name: string | null; savedAt: string; savedByName: string };

/** A document's saved versions, newest first, without their bodies. */
export async function listVersions(db: Db, v: { schoolId: string; documentId: string; userId: string }): Promise<VersionEntry[]> {
  const rows =
    readData(
      await db
        .from("document_versions")
        .select("version_no, name, saved_at, saved_by")
        .eq("document_id", v.documentId)
        .order("version_no", { ascending: false }),
    ) ?? [];
  const names = await namesFor(db, v.schoolId, rows.map((r) => r.saved_by));
  return rows.map((r) => ({
    versionNo: r.version_no,
    name: r.name,
    savedAt: r.saved_at,
    savedByName: r.saved_by === v.userId ? "You" : r.saved_by ? (names.get(r.saved_by) ?? "A colleague") : "A colleague",
  }));
}

/** One saved version's body, or null when the person may not open it (or it is gone). */
export async function readVersion(db: Db, documentId: string, versionNo: number): Promise<Json | null> {
  const row = readData(
    await db.from("document_versions").select("body").eq("document_id", documentId).eq("version_no", versionNo).maybeSingle(),
  );
  return row?.body ?? null;
}

export type Colleague = { userId: string; name: string };

/**
 * Who a document can be shared with: the school's current staff with a
 * sign-in, the person left out, by name (decision 5). The database checks
 * again when the share is made.
 */
export async function shareCandidates(db: Db, c: { schoolId: string; userId: string; now?: Date }): Promise<Colleague[]> {
  return (await currentStaff(db, c)).filter((x) => x.userId !== c.userId).map(({ userId, name }) => ({ userId, name }));
}

/** The kinds of account signing_staff_today() asks to sign: staff, not the old 'parent' role word the vocabulary keeps. */
const SIGNING_ROLES: readonly string[] = ACCOUNT_KINDS;

/** A colleague on the school's current staff, and whether they can be asked to sign today. */
export type StaffNow = Colleague & { signs: boolean };

/**
 * The school's current staff with a sign-in, the person included, by name:
 * whom a document can be shared with (the person left out, above) and whom
 * "@" offers, and, among them, who can be asked to sign an issue (the
 * signing tail's S2): everyone who has started at the school. Before their
 * joining day a colleague can be shared with, but is not asked to sign
 * (#1580): send_for_signing() refuses them through signing_staff_today(),
 * which supabase/rls.integration.test.ts compares with this list.
 */
export async function currentStaff(db: Db, c: { schoolId: string; now?: Date }): Promise<StaffNow[]> {
  const today = todayInIndia(c.now);
  const rows =
    readData(
      await db
        .from("staff")
        .select("user_id, full_name, email, role, joined_on, left_on")
        .eq("school_id", c.schoolId)
        .not("user_id", "is", null)
        .or(`left_on.is.null,left_on.gte.${today}`),
    ) ?? [];
  return rows
    .filter((r) => r.user_id)
    .map((r) => ({ userId: r.user_id as string, name: nameOf(r), signs: SIGNING_ROLES.includes(r.role) && hasJoined(r, today) }))
    .sort((a, b) => a.name.localeCompare(b.name, "en-IN"));
}

/** Whom an issuer can ask to sign today, out of the school's current staff (currentStaff). */
export function signersAmong(staff: readonly StaffNow[]): Colleague[] {
  return staff.filter((x) => x.signs).map(({ userId, name }) => ({ userId, name }));
}

