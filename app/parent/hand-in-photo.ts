/**
 * A family's photo of finished homework, made ready to send (docs/
 * homework.md): a phone's photo of a page is 3 to 5 MB, so it is resized in
 * the browser first, to at most 1,440 pixels on its shorter side, which still
 * reads clearly. The shorter side, because several pages joined into one long
 * picture keep their width that way; measured by the longer one, the words on
 * them would be too small to read. A PDF goes as it is, and so does a photo the
 * browser cannot redraw, rather than leave the family unable to hand it in, or
 * cannot make smaller: one that came through WhatsApp is small already, and
 * redrawn it would only come out heavier. The server checks either, and takes
 * the place it was taken out of a photo (lib/homework/hand-in.ts).
 */

import { prepareSlidePicture } from "@/components/documents/slides/picture";
import type { FamilyFileType } from "@/lib/documents/signing/family-file-rules";

export type ReadyFile = { blob: Blob; type: FamilyFileType; name: string };

const SHORTER_SIDE = 1440;
/** What an iPhone's browser can redraw at once; larger comes out empty there. */
const PIXELS_MAX = 16_000_000;
const pageScale = (width: number, height: number) => Math.min(SHORTER_SIDE / Math.min(width, height), Math.sqrt(PIXELS_MAX / (width * height)));

export async function readyToHandIn(file: File, type: FamilyFileType): Promise<ReadyFile> {
  const asItIs: ReadyFile = { blob: file, type, name: file.name };
  if (type === "application/pdf") return asItIs;
  // The type Rahat worked out, for a browser that names none.
  const photo = await prepareSlidePicture(file.type === type ? file : new Blob([file], { type }), pageScale);
  if (!photo.ok || photo.blob.size >= file.size) return asItIs;
  // A photo turned from PNG into JPEG takes the ending that says so.
  const name = photo.type === type ? file.name : `${file.name.replace(/\.[A-Za-z0-9]{1,5}$/, "")}.jpg`;
  return { blob: photo.blob, type: photo.type, name };
}
