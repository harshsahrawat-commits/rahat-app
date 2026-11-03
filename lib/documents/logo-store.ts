/**
 * Keeps a logo made ready by prepareLogo() (logo.ts) in the school's logos
 * folder of the private workspace-files bucket, and records it as a file
 * through record_server_file(), which only the service role may call. Used by
 * the logo the admin uploads in School set-up › Documents and by the logo
 * Rahat cuts out of the school's own paper ("Read it from your paper", pull
 * request 8): either way it is kept in the letterhead only when the admin
 * presses Save. Nothing in the logos folder is ever erased (the files
 * table's own rule).
 *
 * Server only: it uses the secret key.
 */

import { createHash, randomUUID } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import type { PreparedLogo } from "./logo";
import { logoFolder } from "./look-read";
import { WORKSPACE_BUCKET } from "./rules";

export type StoredLogo = { ok: true; fileId: string; src: string } | { ok: false; where: string; error: unknown };

/** Stores and records one logo; answers its file and the picture to show at once. */
export async function storeLogo(input: {
  schoolId: string;
  userId: string;
  logo: Extract<PreparedLogo, { ok: true }>;
  name: string;
}): Promise<StoredLogo> {
  const { schoolId, userId, logo } = input;
  const fileId = randomUUID();
  const path = `${logoFolder(schoolId)}${fileId}.${logo.ext}`;
  const name = input.name.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 200) || "logo";
  try {
    const admin = createAdminClient();
    const stored = await admin.storage.from(WORKSPACE_BUCKET).upload(path, logo.bytes, { contentType: logo.contentType, upsert: false });
    if (stored.error) return { ok: false, where: "storing the logo", error: stored.error };
    const recorded = await admin.rpc("record_server_file", {
      p_school_id: schoolId,
      p_file_id: fileId,
      p_storage_path: path,
      p_content_type: logo.contentType,
      p_size_bytes: logo.bytes.byteLength,
      p_sha256: createHash("sha256").update(logo.bytes).digest("hex"),
      p_original_name: name,
      p_uploaded_by: userId,
    });
    if (recorded.error) return { ok: false, where: "recording the logo", error: recorded.error };
  } catch (error) {
    return { ok: false, where: "uploading the logo", error };
  }
  return { ok: true, fileId, src: `data:${logo.contentType};base64,${logo.bytes.toString("base64")}` };
}
