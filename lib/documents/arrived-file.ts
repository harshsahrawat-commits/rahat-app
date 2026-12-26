/**
 * A PDF or photo that has just come up from someone's browser or phone, made
 * ready to be recorded. It comes up into a folder of its own (arrivingPath()
 * in rules.ts). The stored bytes are read back there, their size and that they
 * are the PDF or photo they claim to be are checked, so none of it is the
 * browser's word, and what a camera writes beside the picture, such as the
 * place it was taken, is taken out (hidden-data.ts). Only what is left is put
 * at the file's own address, and what came up is taken out of the store at
 * once, also when it is refused.
 *
 * The file's own address is written once and never over a file that is there:
 * a stored file never changes, which its record (`files`) and the second copy
 * of files both build on. Asked again for a file already kept, it answers the
 * kept one, as long as that one is clean.
 *
 * Server only.
 */

import { createAdminClient } from "@/lib/supabase/admin";
import { withoutHiddenData } from "./hidden-data";
import { arrivingPath, WORKSPACE_BUCKET } from "./rules";
import { FAMILY_FILE_MAX_BYTES, type FamilyFileType } from "./signing/family-file-rules";
import { looksLikeFamilyFile } from "./signing/family-files";

const bucket = () => createAdminClient().storage.from(WORKSPACE_BUCKET);
type Store = ReturnType<typeof bucket>;

/** The bytes stored at an address, or why they can't be read. */
async function stored(store: Store, path: string): Promise<{ bytes: Uint8Array } | { error: unknown }> {
  const got = await store.download(path);
  return got.error || !got.data ? { error: got.error ?? new Error("nothing there") } : { bytes: new Uint8Array(await got.data.arrayBuffer()) };
}

/** Takes what came up out of the store. One that stays behind is only logged: the clock takes it out a day later. */
async function takeOut(store: Store, path: string): Promise<void> {
  try {
    const gone = await store.remove([path]);
    if (gone.error) throw gone.error;
  } catch (error) {
    console.error("[arrived-file] couldn't take out what came up:", error);
  }
}

/** The file as it may be kept at `path`, or why it may not. */
export async function arrivedFile(
  path: string,
  type: FamilyFileType,
): Promise<{ ok: true; bytes: Uint8Array } | { ok: false; why: "failed" | "size" | "notThat" }> {
  try {
    const store = bucket();
    const came = await stored(store, arrivingPath(path));
    if ("error" in came) {
      // Nothing is waiting: an earlier request may have kept it already.
      const kept = await stored(store, path);
      if ("error" in kept) throw came.error;
      const clean = looksLikeFamilyFile(kept.bytes, type) ? withoutHiddenData(kept.bytes, type) : null;
      if (!clean || Buffer.compare(clean, kept.bytes) !== 0) throw new Error("another file has this address");
      return { ok: true, bytes: kept.bytes };
    }
    const sent = came.bytes;
    const bytes = sent.length <= FAMILY_FILE_MAX_BYTES && looksLikeFamilyFile(sent, type) ? withoutHiddenData(sent, type) : null;
    if (!bytes) {
      await takeOut(store, arrivingPath(path));
      return { ok: false, why: sent.length > FAMILY_FILE_MAX_BYTES ? "size" : "notThat" };
    }
    // Never over a file that is there: the store refuses a second one at the same address.
    const put = await store.upload(path, bytes, { contentType: type });
    if (put.error) {
      // The same request sent twice at once: the other one may have put these very bytes there.
      const kept = await stored(store, path);
      if ("error" in kept || Buffer.compare(kept.bytes, bytes) !== 0) throw put.error;
    }
    await takeOut(store, arrivingPath(path));
    return { ok: true, bytes };
  } catch (error) {
    console.error("[arrived-file] the upload did not arrive, or could not be kept:", error);
    return { ok: false, why: "failed" };
  }
}
