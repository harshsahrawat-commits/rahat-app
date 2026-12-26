/**
 * A PDF or photo a member of staff adds for families to open: a worksheet on
 * homework, or a file on a notice (the owner, 22 December 2026). It arrives in
 * two steps, as other uploads do: a one-time link takes it from the browser to
 * the person's own upload folder, then Rahat's server checks the stored bytes
 * and takes out of a photo the place it was taken (arrived-file.ts), and
 * fingerprints what is left.
 *
 * Who may add one, and in which words a refusal is said, is the caller's: a
 * server action that has already checked the person. One that is never sent
 * is erased with the person's other unused uploads, 30 days later.
 *
 * Server only.
 */

import { createHash, randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/database.types";
import { arrivedFile } from "./arrived-file";
import { recordUpload } from "./operations";
import { cleanFileName, uploadPath, WORKSPACE_BUCKET } from "./rules";
import type { FamilyFileType } from "./signing/family-file-rules";

/** The person whose upload folder it goes to. */
type Uploader = { schoolId: string; userId: string };

/** A one-time link that takes one file from the browser to the person's own upload folder; null when it can't be made. */
export async function staffFileLink(who: Uploader, type: FamilyFileType): Promise<{ fileId: string; path: string; token: string } | null> {
  try {
    const fileId = randomUUID();
    const path = uploadPath(who.schoolId, who.userId, fileId, type);
    const signed = await createAdminClient().storage.from(WORKSPACE_BUCKET).createSignedUploadUrl(path);
    if (signed.error || !signed.data) throw signed.error ?? new Error("no upload link");
    return { fileId, path, token: signed.data.token };
  } catch (error) {
    console.error("[staff-files] couldn't make an upload link:", error);
    return null;
  }
}

/** Checks the file that arrived and records it as the person's, with the name it is kept under; or why not. */
export async function keepStaffFile(
  db: SupabaseClient<Database>,
  who: Uploader,
  file: { fileId: string; type: FamilyFileType; name: string },
): Promise<{ ok: true; fileId: string; name: string } | { ok: false; why: "failed" | "size" | "notThat" }> {
  const fileId = file.fileId.toLowerCase();
  const arrived = await arrivedFile(uploadPath(who.schoolId, who.userId, fileId, file.type), file.type);
  if (!arrived.ok) return arrived;
  const name = cleanFileName(file.name);
  const recorded = await recordUpload(db, {
    schoolId: who.schoolId,
    fileId,
    originalName: name,
    sha256: createHash("sha256").update(arrived.bytes).digest("hex"),
  });
  return recorded.ok ? { ok: true, fileId, name } : { ok: false, why: "failed" };
}
