/**
 * A deck's pictures read for its downloads (the slides plan, pull request 5):
 * the bytes of each picture the deck shows, so the PowerPoint file can carry
 * them and the PDF can draw them from inside its page.
 *
 * Who may see a picture is decided as for the slide editor's links
 * (slidePictureLinks in app/actions/documents.ts): the person's own read of
 * each file's row, which the database allows for a picture of a deck they may
 * open (file_readable(), deck_pictures; migration 20261112200000). Only then
 * are the bytes fetched from the private bucket with the secret key, as the
 * preview route fetches a file. A picture the person may not read is left
 * out, as the editor shows only its place; a picture they may read whose
 * bytes cannot be fetched is an error, never a file quietly made without it.
 *
 * A photo from a phone is often kept on its side with a note to turn it (the
 * EXIF orientation), which the browser obeys, so the slide shows it upright.
 * Not every app that opens a PowerPoint file obeys it, so such a picture is
 * turned upright here, once, for both files, as the documents' reader and the
 * letterhead's logo already do (lib/documents/reading/word.ts,
 * lib/documents/logo.ts). Every other picture goes in as it was uploaded.
 *
 * Server only (the secret key's client, lib/supabase/admin.ts, is).
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import sharp from "sharp";
import { WORKSPACE_BUCKET } from "@/lib/documents/rules";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/database.types";
import { readData } from "@/lib/supabase/read-guard";
import type { DeckPicture } from "./pptx";

/** How many pictures are fetched at once. */
const AT_ONCE = 6;

/** The most pixels a picture is decoded at to turn it upright, as the documents' reader allows. */
const MAX_PIXELS = 60_000_000;

/** A picture turned upright when it carries a note to turn it; otherwise, or if it cannot be read, as it came. */
export async function uprightPicture(picture: DeckPicture): Promise<DeckPicture> {
  try {
    const { orientation } = await sharp(picture.bytes, { limitInputPixels: MAX_PIXELS }).metadata();
    if (!orientation || orientation === 1) return picture;
    const turned = sharp(picture.bytes, { limitInputPixels: MAX_PIXELS }).autoOrient();
    const bytes = await (picture.type === "image/png" ? turned.png() : turned.jpeg({ quality: 90 })).toBuffer();
    return { bytes: new Uint8Array(bytes), type: picture.type };
  } catch {
    return picture;
  }
}

/** The pictures of these files the person may read, by file id: PNG and JPEG only, as a slide keeps them, each upright. */
export async function readDeckPictures(db: SupabaseClient<Database>, schoolId: string, fileIds: string[]): Promise<Map<string, DeckPicture>> {
  const out = new Map<string, DeckPicture>();
  if (fileIds.length === 0) return out;
  const rows = readData(await db.from("files").select("id, storage_path, content_type").in("id", fileIds).eq("school_id", schoolId)) ?? [];
  const pictures = rows.filter((f) => f.content_type === "image/png" || f.content_type === "image/jpeg");
  if (pictures.length === 0) return out;
  const admin = createAdminClient();
  for (let i = 0; i < pictures.length; i += AT_ONCE) {
    await Promise.all(
      pictures.slice(i, i + AT_ONCE).map(async (f) => {
        const got = await admin.storage.from(WORKSPACE_BUCKET).download(f.storage_path);
        if (got.error || !got.data) throw new Error(`a deck's picture could not be fetched (${got.error?.message ?? "no data"})`);
        out.set(f.id, await uprightPicture({ bytes: new Uint8Array(await got.data.arrayBuffer()), type: f.content_type as DeckPicture["type"] }));
      }),
    );
  }
  return out;
}
