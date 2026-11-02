/**
 * A picture going into a document (lib/documents/editor/schema.ts, Picture):
 * kept inside the document as a small image, so it is resized in the browser
 * first, to at most 1,400 pixels wide, as a JPEG (or a PNG when it is small
 * and may be see-through, like a logo or a stamp). A document holds at most
 * 2 MB in all, so one picture may be at most 600 KB after resizing.
 */

export const PICTURE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export const PICTURE_MAX_WIDTH = 1400;
export const PICTURE_MAX_CHARS = 600_000;

export type PictureResult = { ok: true; src: string; width: number } | { ok: false; error: string };

export const PICTURE_WORDS = {
  type: "A picture can be a PNG, JPEG or WebP file.",
  tooLarge: "That picture is too large to keep in a document. Try a smaller one.",
  unreadable: "That picture couldn't be read. Try another file.",
} as const;

/** The picture, resized, as the data address the document keeps. */
export async function preparePicture(file: File): Promise<PictureResult> {
  if (!(PICTURE_TYPES as readonly string[]).includes(file.type)) return { ok: false, error: PICTURE_WORDS.type };
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return { ok: false, error: PICTURE_WORDS.unreadable };
  }
  const scale = Math.min(1, PICTURE_MAX_WIDTH / bitmap.width);
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return { ok: false, error: PICTURE_WORDS.unreadable };
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  // A small PNG keeps its see-through parts; everything else becomes a JPEG on white.
  let src = file.type === "image/png" ? canvas.toDataURL("image/png") : "";
  if (!src || src.length > PICTURE_MAX_CHARS / 2) {
    ctx.globalCompositeOperation = "destination-over";
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    src = canvas.toDataURL("image/jpeg", 0.85);
  }
  if (src.length > PICTURE_MAX_CHARS) return { ok: false, error: PICTURE_WORDS.tooLarge };
  // Shown at most the page's width (A4 less its margins, about 640 pixels).
  return { ok: true, src, width: Math.min(width, 640) };
}
