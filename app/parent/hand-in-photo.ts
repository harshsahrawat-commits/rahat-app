/**
 * A family's photo of finished homework, made ready to send (docs/
 * homework.md): a phone's photo of a page is 3 to 5 MB, so it is resized in
 * the browser first, to at most 1,920 pixels on its longer side, which still
 * reads clearly, and without the place it was taken, which a phone writes
 * into the file. A PDF goes as it is, and so does a photo the browser cannot
 * redraw or cannot make smaller; the server checks either (lib/homework/hand-in.ts).
 */

import { prepareSlidePicture } from "@/components/documents/slides/picture";
import type { FamilyFileType } from "@/lib/documents/signing/family-file-rules";

export type ReadyFile = { blob: Blob; type: FamilyFileType; name: string };

export async function readyToHandIn(file: File, type: FamilyFileType): Promise<ReadyFile> {
  const asItIs: ReadyFile = { blob: file, type, name: file.name };
  if (type === "application/pdf") return asItIs;
  // The type Rahat worked out, for a browser that names none.
  const photo = await prepareSlidePicture(file.type === type ? file : new Blob([file], { type }));
  if (!photo.ok) return asItIs;
  // A photo turned from PNG into JPEG takes the ending that says so.
  const name = photo.type === type ? file.name : `${file.name.replace(/\.[A-Za-z0-9]{1,5}$/, "")}.jpg`;
  return { blob: photo.blob, type: photo.type, name };
}
