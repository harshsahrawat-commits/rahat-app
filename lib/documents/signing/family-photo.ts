/**
 * A parent's photo of their handwritten signature (the signing tail's S6;
 * docs/documents.md, section 4, "Your signature"): kept under My details,
 * one for each school their children are at, and placed on a form they sign
 * on a notice when they choose it, with the time printed under it; without
 * one, their typed name stands in. It works as a member of staff's does
 * (app/actions/signing.ts): the parent asks for a one-time link, their
 * browser or phone sends the photo straight to their own folder of
 * workspace-files with it, and Rahat's server reads the stored bytes back,
 * checks they are the PNG or JPEG they claim to be, fingerprints them, has
 * the database record the file as theirs (record_family_upload()) and keep
 * it as their signature at that school (save_signature_image(), both
 * migration 20261111060000).
 *
 * Every read and write that decides who may do what runs as the parent; the
 * secret-key client only makes the upload link, reads the bytes back and
 * makes the ten-minute link that shows the parent their own photo, since a
 * parent has no read on the bucket of their own.
 *
 * Server only.
 */

import { createHash, randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/database.types";
import { isUuid } from "@/lib/school/sessions";
import { WORKSPACE_BUCKET } from "../rules";
import { FAMILY_SIGNATURE_PHOTO_WORDS, SIGNATURE_PHOTO_WORDS } from "../words";
import { familyUploadPath, looksLikeFamilyFile } from "./family-files";
import { isSignaturePhotoType, SIGNATURE_PHOTO_MAX_BYTES, signaturePhotoProblem } from "./photo";

type Db = SupabaseClient<Database>;
type Refused = { ok: false; error: string };

/** One school the parent's children are at, and the photo they keep there. */
export type FamilyPhotoSchool = {
  schoolId: string;
  schoolName: string;
  /** A ten-minute link to show the parent their own photo; null when they keep none, or it can't be shown. */
  url: string | null;
};

/** The schools the parent's own confirmed children are at, by name, as parent_children_display() names them. Throws a failed read. */
async function familySchools(db: Db): Promise<{ schoolId: string; schoolName: string }[]> {
  const { data, error } = await db.rpc("parent_children_display");
  if (error) throw new Error(`parent_children_display: ${error.code ?? ""} ${error.message}`.trim());
  const schools = new Map<string, string>();
  for (const row of data ?? []) if (!schools.has(row.school_id)) schools.set(row.school_id, row.school_name);
  return [...schools].map(([schoolId, schoolName]) => ({ schoolId, schoolName })).sort((a, b) => a.schoolName.localeCompare(b.schoolName));
}

/** A ten-minute link to the parent's own photo; null when it can't be made, and the page then says no photo is shown. */
async function photoUrl(path: string): Promise<string | null> {
  try {
    const { data, error } = await createAdminClient().storage.from(WORKSPACE_BUCKET).createSignedUrl(path, 600);
    if (error || !data) throw error ?? new Error("no link");
    return data.signedUrl;
  } catch (error) {
    console.error("[family-photo] couldn't show the signature photo:", error);
    return null;
  }
}

/**
 * The parent's signature photo at each school their children are at, newest
 * first as my_signature_image() answers it for the parent alone. Throws a
 * failed read.
 */
export async function readFamilyPhotos(db: Db): Promise<FamilyPhotoSchool[]> {
  const schools = await familySchools(db);
  return Promise.all(
    schools.map(async (s) => {
      const { data, error } = await db.rpc("my_signature_image", { p_school_id: s.schoolId });
      if (error) throw new Error(`my_signature_image: ${error.code ?? ""} ${error.message}`.trim());
      const path = data?.[0]?.storage_path;
      return { ...s, url: path ? await photoUrl(path) : null };
    }),
  );
}

/** Whether the school is one the parent's children are at; Rahat's own failure when that can't be read. */
async function atSchool(db: Db, schoolId: string, couldnt: string): Promise<{ ok: true } | Refused> {
  try {
    const schools = await familySchools(db);
    return schools.some((s) => s.schoolId === schoolId) ? { ok: true } : { ok: false, error: FAMILY_SIGNATURE_PHOTO_WORDS.errors.notYours };
  } catch (error) {
    console.error("[family-photo] reading the family's schools failed:", error);
    return { ok: false, error: couldnt };
  }
}

/**
 * A one-time link to upload the photo into the parent's own folder at one
 * of their children's schools, made with the secret key once their own read
 * finds the school is theirs. The page and the phone apps send the bytes to
 * its address with a plain PUT, then keep it with saveFamilyPhoto().
 */
export async function familyPhotoLink(
  db: Db,
  input: { schoolId: string; userId: string; type: unknown; size: unknown },
  couldnt: string,
): Promise<{ ok: true; fileId: string; url: string } | Refused> {
  const problem = signaturePhotoProblem(input.type, input.size);
  if (problem) return { ok: false, error: SIGNATURE_PHOTO_WORDS.errors[problem] };
  const mine = await atSchool(db, input.schoolId, couldnt);
  if (!mine.ok) return mine;
  try {
    const fileId = randomUUID();
    const path = familyUploadPath(input.schoolId, input.userId, fileId, input.type as "image/png" | "image/jpeg");
    const signed = await createAdminClient().storage.from(WORKSPACE_BUCKET).createSignedUploadUrl(path);
    if (signed.error || !signed.data) throw signed.error ?? new Error("no upload link");
    return { ok: true, fileId, url: signed.data.signedUrl };
  } catch (error) {
    console.error("[family-photo] couldn't make an upload link:", error);
    return { ok: false, error: couldnt };
  }
}

/**
 * Keeps the photo that arrived as the parent's signature at that school:
 * Rahat's server reads the stored bytes and checks their size and kind, so
 * neither is the browser's word, and fingerprints them; the database records
 * the file as the parent's and keeps it, the newest placed from then on.
 */
export async function saveFamilyPhoto(
  db: Db,
  input: { schoolId: string; userId: string; fileId: unknown; type: unknown },
  couldnt: string,
): Promise<{ ok: true } | Refused> {
  if (!isUuid(input.fileId) || !isSignaturePhotoType(input.type)) return { ok: false, error: SIGNATURE_PHOTO_WORDS.errors.failed };
  const fileId = input.fileId.toLowerCase();
  const type = input.type;

  let bytes: Uint8Array;
  try {
    const got = await createAdminClient().storage.from(WORKSPACE_BUCKET).download(familyUploadPath(input.schoolId, input.userId, fileId, type));
    if (got.error || !got.data) throw got.error ?? new Error("nothing there");
    bytes = new Uint8Array(await got.data.arrayBuffer());
  } catch (error) {
    console.error("[family-photo] the photo did not arrive:", error);
    return { ok: false, error: couldnt };
  }
  if (bytes.length > SIGNATURE_PHOTO_MAX_BYTES) return { ok: false, error: SIGNATURE_PHOTO_WORDS.errors.size };
  if (!looksLikeFamilyFile(bytes, type)) return { ok: false, error: SIGNATURE_PHOTO_WORDS.errors.notAPhoto };

  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const recorded = await db.rpc("record_family_upload", {
    p_school_id: input.schoolId,
    p_file_id: fileId,
    p_original_name: type === "image/png" ? "signature.png" : "signature.jpg",
    p_sha256: sha256,
  });
  if (recorded.error) {
    console.error("[family-photo] recording the photo failed:", recorded.error);
    return { ok: false, error: recorded.error.code === "42501" ? FAMILY_SIGNATURE_PHOTO_WORDS.errors.notYours : couldnt };
  }
  const kept = await db.rpc("save_signature_image", { p_school_id: input.schoolId, p_file_id: fileId });
  if (kept.error) {
    console.error("[family-photo] keeping the photo failed:", kept.error);
    if (kept.error.code === "42501") return { ok: false, error: FAMILY_SIGNATURE_PHOTO_WORDS.errors.notYours };
    return { ok: false, error: kept.error.hint === "signing_image" ? SIGNATURE_PHOTO_WORDS.errors.notAPhoto : couldnt };
  }
  return { ok: true };
}
