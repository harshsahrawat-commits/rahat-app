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
 * Every upload that can carry a photo goes through here (#1916), whichever
 * bucket it goes to.
 *
 * Server only.
 */

import { createAdminClient } from "@/lib/supabase/admin";
import { photoKind, placedKindWeCannotClean, withoutHiddenData } from "./hidden-data";
import { arrivingPath, WORKSPACE_BUCKET } from "./rules";
import { FAMILY_FILE_MAX_BYTES, type FamilyFileType } from "./signing/family-file-rules";
import { looksLikeFamilyFile } from "./signing/family-files";

const storeOf = (bucket: string) => createAdminClient().storage.from(bucket);
type Store = ReturnType<typeof storeOf>;

/** The bytes stored at an address and their kind, or why they can't be read. */
async function stored(store: Store, path: string): Promise<{ bytes: Uint8Array; kind: string } | { error: unknown }> {
  const got = await store.download(path);
  return got.error || !got.data
    ? { error: got.error ?? new Error("nothing there") }
    : { bytes: new Uint8Array(await got.data.arrayBuffer()), kind: got.data.type };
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

export type Arrival = {
  /** The bucket it went up to. */
  bucket?: string;
  /** The largest the upload takes. */
  maxBytes?: number;
  /**
   * For an upload that takes other files too, such as Documents: nothing is
   * refused for its kind. A photo, told by its own first bytes, is made clean,
   * a camera's picture of a kind Rahat cannot clean is refused, and anything
   * else is left as it is. It is kept as the kind it was sent
   * as, which is what its record and its name say.
   */
  anyFile?: boolean;
  /** For papers sent again: when another file already has the address, it stays and this one is let go. */
  keepFirst?: boolean;
};

/** What may be kept of these bytes; null when they are not what they claim, or a photo that can't be read. */
function clean(bytes: Uint8Array, type: string, anyFile: boolean): Uint8Array | null {
  if (!anyFile) return looksLikeFamilyFile(bytes, type as FamilyFileType) ? withoutHiddenData(bytes, type as FamilyFileType) : null;
  const kind = photoKind(bytes);
  if (kind) return withoutHiddenData(bytes, kind);
  return placedKindWeCannotClean(bytes) ? null : bytes;
}

/** The file as it may be kept at `path`, or why it may not. */
export async function arrivedFile(
  path: string,
  type: string,
  { bucket = WORKSPACE_BUCKET, maxBytes = FAMILY_FILE_MAX_BYTES, anyFile = false, keepFirst = false }: Arrival = {},
): Promise<{ ok: true; bytes: Uint8Array } | { ok: false; why: "failed" | "size" | "notThat" }> {
  try {
    const store = storeOf(bucket);
    const came = await stored(store, arrivingPath(path));
    if ("error" in came) {
      // Nothing is waiting: an earlier request may have kept it already.
      const kept = await stored(store, path);
      if ("error" in kept) throw came.error;
      const cleaned = clean(kept.bytes, type, anyFile);
      if (!cleaned || Buffer.compare(cleaned, kept.bytes) !== 0) throw new Error("another file has this address");
      return { ok: true, bytes: kept.bytes };
    }
    const sent = came.bytes;
    const bytes = sent.length <= maxBytes ? clean(sent, type, anyFile) : null;
    if (!bytes) {
      await takeOut(store, arrivingPath(path));
      return { ok: false, why: sent.length > maxBytes ? "size" : "notThat" };
    }
    // Never over a file that is there: the store refuses a second one at the same address.
    const put = await store.upload(path, bytes, { contentType: type || came.kind });
    if (put.error) {
      // The same request sent twice at once: the other one may have put these very bytes there.
      const kept = await stored(store, path);
      if ("error" in kept) throw put.error;
      if (Buffer.compare(kept.bytes, bytes) !== 0) {
        if (!keepFirst) throw put.error;
        await takeOut(store, arrivingPath(path));
        return { ok: true, bytes: kept.bytes };
      }
    }
    await takeOut(store, arrivingPath(path));
    return { ok: true, bytes };
  } catch (error) {
    console.error("[arrived-file] the upload did not arrive, or could not be kept:", error);
    return { ok: false, why: "failed" };
  }
}

/** The kind each ending of a stored name stands for. */
const ENDINGS: Record<string, string> = { jpg: "image/jpeg", png: "image/png", pdf: "application/pdf" };

/**
 * The same, for an upload that is recorded by looking in its folder, such as a
 * book list's pages: every file that came up for that folder with a name that
 * begins so is made clean and put there before the database records it. What
 * is too large is never kept, and a file already at its address stays. A file
 * that can't be read or put there stops the whole upload, or with keepGoing is
 * left out and the rest go on.
 */
export async function arrivedFolder(
  bucket: string,
  folder: string,
  begins = "",
  { keepGoing = false }: { keepGoing?: boolean } = {},
): Promise<{ ok: true } | { ok: false; why: "failed" | "notThat" }> {
  let names: string[];
  try {
    const listed = await storeOf(bucket).list(arrivingPath(folder), { search: begins });
    if (listed.error || !listed.data) throw listed.error ?? new Error("no list");
    names = listed.data.map((f) => f.name).filter((name) => name.startsWith(begins));
  } catch (error) {
    console.error("[arrived-file] the uploads could not be listed:", error);
    return { ok: false, why: "failed" };
  }
  for (const name of names) {
    const type = ENDINGS[name.slice(name.lastIndexOf(".") + 1)] ?? "";
    // The bucket has its own limit on size, and the database its own on what it records.
    const got = await arrivedFile(`${folder}/${name}`, type, { bucket, anyFile: true, keepFirst: true, maxBytes: Number.MAX_SAFE_INTEGER });
    if (got.ok || keepGoing) continue;
    return { ok: false, why: got.why === "notThat" ? "notThat" : "failed" };
  }
  return { ok: true };
}
