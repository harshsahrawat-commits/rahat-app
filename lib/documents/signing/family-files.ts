/**
 * A family's upload in answer to a notice that names the file (the signing
 * tail's S6; docs/documents.md, section 4, "A file families upload": parents
 * upload only what the school asks for). A confirmed parent asks for a one-time link,
 * their browser or phone sends the file straight to where files come up in
 * workspace-files with it, and Rahat's server then reads the stored bytes,
 * checks they are the photo or PDF they claim to be, takes the place a photo
 * was taken out of it and keeps what is left in the parent's own folder
 * (../arrived-file.ts), fingerprints that, has the database record the file as
 * theirs (record_family_upload()) and gives it to the notice for that child
 * (give_notice_file()), which marks the family done unless they also have a
 * form to sign.
 *
 * Every read and write that decides who may do what runs as the parent; the
 * secret-key client only makes the upload link and reads the bytes back,
 * since a parent has no read on the bucket of their own.
 *
 * Server only.
 */

import { createHash, randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/database.types";
import { isUuid } from "@/lib/school/sessions";
import { arrivedFile } from "../arrived-file";
import { arrivingPath, WORKSPACE_BUCKET } from "../rules";
import { FAMILY_FILE_WORDS } from "../words";
import { CLOSE_WORDS } from "@/lib/notices/closing";
import { FAMILY_FILE_TYPES, familyFileProblem, isFamilyFileType, type FamilyFileType } from "./family-file-rules";

export { FAMILY_FILE_TYPES, type FamilyFileType } from "./family-file-rules";

type Db = SupabaseClient<Database>;

/** Where a family's upload is kept: their own folder, where record_family_upload() looks for it. */
export const familyUploadPath = (schoolId: string, userId: string, fileId: string, type: FamilyFileType) =>
  `${schoolId}/uploads/${userId}/${fileId}.${FAMILY_FILE_TYPES[type]}`;

/** Whether the bytes begin as the named type's files do, whatever the browser called them. */
export function looksLikeFamilyFile(bytes: Uint8Array, type: FamilyFileType): boolean {
  const starts = (sig: readonly number[]) => sig.every((b, i) => bytes[i] === b);
  if (type === "image/png") return starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (type === "image/jpeg") return starts([0xff, 0xd8, 0xff]);
  return starts([0x25, 0x50, 0x44, 0x46, 0x2d]); // %PDF-
}

/** The name the file is kept under: the parent's own, trimmed, or one made from the type. */
export function familyFileName(name: unknown, type: FamilyFileType): string {
  const cleaned = typeof name === "string" ? name.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 200).trim() : "";
  return cleaned || `upload.${FAMILY_FILE_TYPES[type]}`;
}

type Refused = { ok: false; error: string };
type Ask = { schoolId: string; asksFile: string };

/**
 * The notice's ask of this family for this child, as family_notice_items()
 * reads it for the parent: a notice that reached the child, not withdrawn,
 * that asks for a file. Anything else is refused in words.
 */
async function findAsk(db: Db, noticeId: string, studentId: string, couldnt: string): Promise<({ ok: true } & Ask) | Refused> {
  const { data, error } = await db.rpc("family_notice_items");
  if (error) {
    console.error("[family-files] reading the family's notices failed:", error);
    return { ok: false, error: couldnt };
  }
  const row = (data ?? []).find((r) => r.notice_id === noticeId && r.student_id === studentId);
  if (!row || !row.asks_file) return { ok: false, error: FAMILY_FILE_WORDS.errors.notYours };
  if (row.withdrawn) return { ok: false, error: FAMILY_FILE_WORDS.errors.gone };
  return { ok: true, schoolId: row.school_id, asksFile: row.asks_file };
}

/** The link: the file's id, and the address its bytes go to with a plain PUT (Supabase Storage's signed upload). */
export type FamilyFileLink = { ok: true; fileId: string; url: string };

/** A one-time link that takes one file of that type to where the parent's files come up; null when it can't be made. The caller first decides whether anything is asked of them. */
export async function familyUploadLink(schoolId: string, userId: string, type: FamilyFileType): Promise<FamilyFileLink | null> {
  try {
    const fileId = randomUUID();
    const signed = await createAdminClient().storage.from(WORKSPACE_BUCKET).createSignedUploadUrl(arrivingPath(familyUploadPath(schoolId, userId, fileId, type)));
    if (signed.error || !signed.data) throw signed.error ?? new Error("no upload link");
    return { ok: true, fileId, url: signed.data.signedUrl };
  } catch (error) {
    console.error("[family-files] couldn't make an upload link:", error);
    return null;
  }
}

/**
 * Checks what a parent sent with that link, takes the place it was taken out
 * of a photo and keeps what is left in their own folder (arrived-file.ts),
 * fingerprints that, and has the database record the file as the parent's
 * (record_family_upload()). Gives the name it is kept under, or why not, for
 * the caller's own words.
 */
export async function recordFamilyFile(
  db: Db,
  input: { schoolId: string; userId: string; fileId: string; type: FamilyFileType; name: unknown },
): Promise<{ ok: true; name: string } | { ok: false; why: "couldnt" | "size" | "notThat" | "notYours" }> {
  const arrived = await arrivedFile(familyUploadPath(input.schoolId, input.userId, input.fileId, input.type), input.type);
  if (!arrived.ok) return { ok: false, why: arrived.why === "failed" ? "couldnt" : arrived.why };

  const name = familyFileName(input.name, input.type);
  const recorded = await db.rpc("record_family_upload", {
    p_school_id: input.schoolId,
    p_file_id: input.fileId,
    p_original_name: name,
    p_sha256: createHash("sha256").update(arrived.bytes).digest("hex"),
  });
  if (recorded.error) {
    console.error("[family-files] recording the upload failed:", recorded.error);
    return { ok: false, why: recorded.error.code === "42501" ? "notYours" : "couldnt" };
  }
  return { ok: true, name };
}

/**
 * A one-time link to upload the file a notice asks of the family for one
 * child, made with the secret key once their own read finds the notice asks
 * it. The parent's page and the phone apps send the bytes to its address with
 * a plain PUT, holding no Supabase client of their own, and then give the file
 * with giveFamilyFile().
 */
export async function familyFileLink(
  db: Db,
  input: { noticeId: string; studentId: string; userId: string; type: unknown; size: unknown },
  couldnt: string,
): Promise<FamilyFileLink | Refused> {
  const problem = familyFileProblem(input.type, input.size);
  if (problem) return { ok: false, error: FAMILY_FILE_WORDS.errors[problem] };
  const ask = await findAsk(db, input.noticeId, input.studentId, couldnt);
  if (!ask.ok) return ask;
  return (await familyUploadLink(ask.schoolId, input.userId, input.type as FamilyFileType)) ?? { ok: false, error: couldnt };
}

/**
 * Gives the file that arrived to the notice for one child. Rahat's server
 * reads the stored bytes and checks their size and kind, so neither is the
 * browser's word, and fingerprints them; the database records the file as the
 * parent's (record_family_upload()) and gives it (give_notice_file()), each
 * checking again that the notice asks it of their family.
 */
export async function giveFamilyFile(
  db: Db,
  input: { noticeId: string; studentId: string; userId: string; fileId: unknown; type: unknown; name: unknown },
  couldnt: string,
): Promise<{ ok: true } | Refused> {
  if (!isUuid(input.fileId)) return { ok: false, error: couldnt };
  if (!isFamilyFileType(input.type)) return { ok: false, error: FAMILY_FILE_WORDS.errors.type };
  const fileId = input.fileId.toLowerCase();
  const type = input.type;
  const ask = await findAsk(db, input.noticeId, input.studentId, couldnt);
  if (!ask.ok) return ask;

  const kept = await recordFamilyFile(db, { schoolId: ask.schoolId, userId: input.userId, fileId, type, name: input.name });
  if (!kept.ok) return { ok: false, error: kept.why === "couldnt" ? couldnt : FAMILY_FILE_WORDS.errors[kept.why] };
  const given = await db.rpc("give_notice_file", { p_notice: input.noticeId, p_student: input.studentId, p_file: fileId });
  if (given.error) {
    console.error("[family-files] giving the file failed:", given.error);
    // Its sender closed the notice after its deadline (should-have a46).
    if (given.error.hint === "notice_closed") return { ok: false, error: CLOSE_WORDS.errors.familyClosed };
    if (given.error.hint === "notice_file") {
      return { ok: false, error: given.error.code === "42501" ? FAMILY_FILE_WORDS.errors.notYours : FAMILY_FILE_WORDS.errors.gone };
    }
    return { ok: false, error: couldnt };
  }
  return { ok: true };
}

/** The type a kept upload is served as, from the ending of its stored name. */
const TYPE_OF_ENDING: Record<string, FamilyFileType> = { jpg: "image/jpeg", png: "image/png", pdf: "application/pdf" };

/**
 * The family's newest upload to a notice for one child, to download. The
 * parent's own read of notice_files decides (a confirmed parent reads their
 * child's rows); a parent reads no file rows, so the secret-key client then
 * finds the file in the folder of whichever parent gave it, by its id, which
 * is how record_family_upload() named it. Null when there is none, or none
 * they may read.
 */
export async function readFamilyUpload(
  db: Db,
  input: { noticeId: string; studentId: string },
): Promise<{ path: string; contentType: FamilyFileType; fileId: string } | null> {
  const { data, error } = await db
    .from("notice_files")
    .select("school_id, file_id, given_by, given_at")
    .eq("notice_id", input.noticeId)
    .eq("student_id", input.studentId)
    .order("given_at", { ascending: false })
    .limit(1);
  if (error) throw new Error(`notice_files: ${error.code ?? ""} ${error.message}`.trim());
  const row = data?.[0];
  if (!row?.file_id || !row.given_by) return null;
  const folder = `${row.school_id}/uploads/${row.given_by}`;
  const listed = await createAdminClient().storage.from(WORKSPACE_BUCKET).list(folder, { search: row.file_id, limit: 5 });
  if (listed.error) throw new Error(`storage list: ${listed.error.message}`);
  for (const object of listed.data ?? []) {
    const match = /^([0-9a-f-]{36})\.([a-z]{3})$/.exec(object.name);
    const type = match ? TYPE_OF_ENDING[match[2]!] : undefined;
    if (match && type && match[1] === row.file_id) return { path: `${folder}/${object.name}`, contentType: type, fileId: row.file_id };
  }
  return null;
}
