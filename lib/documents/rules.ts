/**
 * The Workspace's rules (docs/documents-plan.md, decisions 1 to 5, 18 and
 * 21; migration 20261101200000_documents_core.sql), plain enough for the
 * screens in the browser and for the server alike: the bucket, the kinds of
 * upload and their size, where an upload is stored, the lengths the database
 * takes, the lock's lease and the Deleted list's thirty days.
 *
 * The database holds every rule again (the bucket refuses a wrong type or a
 * file over 25 MB, each function checks its own lengths); these copies exist
 * so a screen can say what is wrong before anything is sent.
 */

import { dropControlCharacters } from "@/lib/school/validate";

export const WORKSPACE_BUCKET = "workspace-files";

/** The largest upload: 25 MB, as the bucket and files.size_bytes hold it. */
export const UPLOAD_MAX_BYTES = 26_214_400;

/** How many files one "Upload" takes at a time. */
export const UPLOADS_AT_ONCE = 10;

/**
 * What may be uploaded (decision 21), with the ending each is stored under:
 * PDF, images, Word, Excel, PowerPoint (new and old formats), text and CSV.
 * The bucket's allowed types are exactly these.
 */
export const UPLOAD_TYPES = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.ms-excel": "xls",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
  "application/vnd.ms-powerpoint": "ppt",
  "text/plain": "txt",
  "text/csv": "csv",
} as const;

export type UploadType = keyof typeof UPLOAD_TYPES;

/** For the file picker's accept attribute. */
export const UPLOAD_ACCEPT = [...Object.keys(UPLOAD_TYPES), ...Object.values(UPLOAD_TYPES).map((e) => `.${e}`)].join(",");

export function isUploadType(type: unknown): type is UploadType {
  return typeof type === "string" && Object.prototype.hasOwnProperty.call(UPLOAD_TYPES, type);
}

/**
 * The kind a chosen file is uploaded as. The browser's own word is used when
 * it is one Rahat takes and agrees with the file's ending; otherwise the
 * ending decides, because browsers differ (Windows calls a CSV file
 * "application/vnd.ms-excel", and some files arrive with no type at all).
 * Null when neither is one Rahat takes.
 */
export function uploadTypeOf(file: { name: string; type: string }): UploadType | null {
  const ending = file.name.match(/\.([A-Za-z0-9]{1,5})$/)?.[1]?.toLowerCase() ?? "";
  const byEnding = (Object.keys(UPLOAD_TYPES) as UploadType[]).find((t) => UPLOAD_TYPES[t] === (ending === "jpeg" ? "jpg" : ending)) ?? null;
  if (isUploadType(file.type) && (byEnding === null || byEnding === file.type)) return file.type;
  return byEnding;
}

/**
 * The same file under the kind worked out for it. The storage reads a chosen
 * file's own type and ignores the one passed beside it, and it refuses a type
 * it does not take, so a file the browser left untyped is retyped (#1693).
 */
export function fileAs(file: File, type: string): File {
  return file.type === type ? file : new File([file], file.name, { type });
}

/**
 * Where a person's upload is stored, as record_upload() expects it:
 * <school>/uploads/<user>/<file>.<ending>. Of the files kept at their own
 * address, only those under uploads/ are ever erased: 30 days after nothing
 * refers to them (Harsh, 1 November 2026), and 30 days after they arrived when
 * they were never recorded (clock.ts).
 */
export function uploadPath(schoolId: string, userId: string, fileId: string, type: UploadType): string {
  return `${schoolId}/uploads/${userId}/${fileId}.${UPLOAD_TYPES[type]}`;
}

/**
 * The folder a file comes up into before Rahat's server has checked it
 * (arrived-file.ts). What may be kept goes from here to its own address, so a
 * photo that still says where it was taken never stands at the address of a
 * kept one. The second copies of files leave this folder out
 * (lib/file-copy/clock.ts, scripts/copy-files-to-drive-lib.mjs), and the clock
 * takes out what is left in it after a day.
 */
export const ARRIVING = "arriving";

/** Where the file with this address comes up first. */
export const arrivingPath = (path: string): string => `${ARRIVING}/${path}`;

export type UploadProblem = "none" | "too_many" | "type" | "size" | "empty";

/** What is wrong with the files chosen for one upload, or null. */
export function uploadProblem(files: readonly { type: string; size: number }[]): UploadProblem | null {
  if (files.length === 0) return "none";
  if (files.length > UPLOADS_AT_ONCE) return "too_many";
  for (const f of files) {
    if (!isUploadType(f.type)) return "type";
    if (!Number.isFinite(f.size) || f.size <= 0) return "empty";
    if (f.size > UPLOAD_MAX_BYTES) return "size";
  }
  return null;
}

/** A title's length, as workspace_documents.title holds it. */
export const TITLE_MAX = 200;
/** A named version's length (document_versions.name). */
export const VERSION_NAME_MAX = 100;
/** A comment's length (document_comments.body). */
export const COMMENT_MAX = 2000;
/** A file's original name (files.original_name). */
export const FILE_NAME_MAX = 200;
/** A document body's largest JSON, as document_versions.body holds it. */
export const BODY_MAX_BYTES = 2_097_152;

/**
 * How many bytes the database counts for a document's JSON (octet_length of
 * the jsonb as text, documents_core.sql): it writes a space after every comma
 * and colon between values, which JSON.stringify does not. Compared with a
 * real database in lib/documents/stored-size.integration.test.ts.
 */
export function storedBytes(body: unknown): number {
  const spaces = (value: unknown): number => {
    if (Array.isArray(value)) return value.reduce((sum: number, v) => sum + spaces(v), Math.max(0, value.length - 1));
    if (typeof value !== "object" || value === null) return 0;
    const own = Object.values(value).filter((v) => v !== undefined);
    return own.reduce((sum: number, v) => sum + spaces(v), own.length + Math.max(0, own.length - 1));
  };
  return new TextEncoder().encode(JSON.stringify(body)).length + spaces(body);
}

/** The words of a title or name with the spaces at the ends taken off, or null when empty or too long. */
export function cleanText(raw: unknown, max: number): string | null {
  const value = typeof raw === "string" ? dropControlCharacters(raw).replace(/\s+/g, " ").trim() : "";
  if (value === "" || value.length > max) return null;
  return value;
}

/** A file's name as the person sees it, cut to what the table takes. */
export function cleanFileName(raw: unknown): string {
  const value = typeof raw === "string" ? raw.replace(/[\u0000-\u001f]/g, "").trim() : "";
  if (value === "") return "Untitled file";
  return value.length > FILE_NAME_MAX ? value.slice(0, FILE_NAME_MAX) : value;
}

/** An upload's title in the Workspace: its file name without the ending. */
export function titleFromFileName(name: string): string {
  const base = name.replace(/\.[A-Za-z0-9]{1,5}$/, "").replace(/\s+/g, " ").trim();
  const title = base === "" ? name.trim() : base;
  return (title === "" ? "Untitled file" : title).slice(0, TITLE_MAX).trim();
}

/** The title of the copy made when a save was refused because someone saved first. */
export function copyTitle(title: string): string {
  const suffix = " (copy)";
  return `${title.slice(0, TITLE_MAX - suffix.length).trim()}${suffix}`;
}

/** A new document's body: Rahat's own JSON with nothing in it (decision 3). */
export const EMPTY_BODY = { type: "doc", content: [] } as const;

/**
 * Whether a body is Rahat's own JSON for a document, as far as the
 * operations check it: an object of type "doc" with a list of blocks, no
 * larger than the table takes. The editor's schema (the next pull request)
 * checks each block.
 */
export function isDocumentBody(value: unknown): value is { type: "doc"; content: unknown[] } {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const body = value as { type?: unknown; content?: unknown };
  if (body.type !== "doc" || !Array.isArray(body.content)) return false;
  return storedBytes(value) <= BODY_MAX_BYTES;
}

/** The lock's lease, as lock_document() takes it: two minutes. */
export const LOCK_SECONDS = 120;
/** How often an open editor renews its lease. */
export const LOCK_RENEW_SECONDS = 45;

/** How long a deleted document stays in the Deleted list (decision 18). */
export const DELETED_DAYS = 30;

/** How long a link to read a stored file lasts, in seconds. */
export const FILE_LINK_SECONDS = 600;

export type ShareAccess = "view" | "edit";
export const isShareAccess = (value: unknown): value is ShareAccess => value === "view" || value === "edit";

/** A comment's place outside the document: the block it sits on and the words it quotes. */
export type CommentAnchor = { block?: string; quote?: string };

/** An anchor as the database takes it (an object of at most 4,000 characters), or null. */
export function cleanAnchor(raw: unknown): CommentAnchor | null {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== "object" || Array.isArray(raw)) return null;
  const { block, quote } = raw as { block?: unknown; quote?: unknown };
  const anchor: CommentAnchor = {};
  if (block !== undefined) {
    if (typeof block !== "string" || block.length > 100) return null;
    anchor.block = block;
  }
  if (quote !== undefined) {
    if (typeof quote !== "string") return null;
    anchor.quote = quote.slice(0, 500);
  }
  return anchor;
}
