/**
 * A PDF or photo that has just come up from someone's browser or phone, made
 * ready to be recorded: the stored bytes are read back, their size and that
 * they are the PDF or photo they claim to be are checked, so none of it is the
 * browser's word, and what a camera writes beside the picture, such as the
 * place it was taken, is taken out (hidden-data.ts). Where that changed the
 * photo, the clean copy takes the place of the one that came up, before the
 * file is recorded, so nobody is ever given the other.
 *
 * Asked again for a file already recorded, it reads the clean copy and changes
 * nothing. The first read goes round the store's cache: a copy kept there
 * under the file's own address could be handed out for a while after.
 *
 * Server only.
 */

import { randomUUID } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { withoutHiddenData } from "./hidden-data";
import { WORKSPACE_BUCKET } from "./rules";
import { FAMILY_FILE_MAX_BYTES, type FamilyFileType } from "./signing/family-file-rules";
import { looksLikeFamilyFile } from "./signing/family-files";

export async function arrivedFile(
  path: string,
  type: FamilyFileType,
): Promise<{ ok: true; bytes: Uint8Array } | { ok: false; why: "failed" | "size" | "notThat" }> {
  try {
    const store = createAdminClient().storage.from(WORKSPACE_BUCKET);
    const got = await store.download(path, { cacheNonce: randomUUID() });
    if (got.error || !got.data) throw got.error ?? new Error("nothing there");
    const sent = new Uint8Array(await got.data.arrayBuffer());
    if (sent.length > FAMILY_FILE_MAX_BYTES) return { ok: false, why: "size" };
    const bytes = looksLikeFamilyFile(sent, type) ? withoutHiddenData(sent, type) : null;
    if (!bytes) return { ok: false, why: "notThat" };
    if (Buffer.compare(bytes, sent) !== 0) {
      const put = await store.upload(path, bytes, { contentType: type, upsert: true });
      if (put.error) throw put.error;
    }
    return { ok: true, bytes };
  } catch (error) {
    console.error("[arrived-file] the upload did not arrive, or its clean copy could not be kept:", error);
    return { ok: false, why: "failed" };
  }
}
