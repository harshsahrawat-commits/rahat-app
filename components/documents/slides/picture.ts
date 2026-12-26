/**
 * A picture going onto a slide (the slides plan, section 9 of
 * docs/documents-plan.md, pull request 3): unlike a document's, it is kept
 * as a file in the school's store, not inside the deck, so it is resized in
 * the browser first, to at most 1,920 pixels on its longer side (a projector's
 * full width), as a JPEG, or as a PNG when it may be see-through and stays
 * small, like a logo or a stamp. The deck keeps the file's id and the
 * picture's own size in pixels, so it is always drawn whole, never stretched.
 */

export const SLIDE_PICTURE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export const SLIDE_PICTURE_MAX_SIDE = 1920;
/** A see-through PNG larger than this is kept as a JPEG on white instead. */
const PNG_MAX_BYTES = 1_500_000;

export type SlidePicture = { ok: true; blob: Blob; type: "image/png" | "image/jpeg"; width: number; height: number } | { ok: false; problem: "type" | "unreadable" };

const toBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

/** A slide's picture: at most 1,920 pixels on its longer side. */
const slideScale = (width: number, height: number) => SLIDE_PICTURE_MAX_SIDE / Math.max(width, height);

/** The picture, resized, ready to send to the school's store. `scaleOf` says how much smaller a picture of that size goes; it is never made larger. */
export async function prepareSlidePicture(file: Blob, scaleOf: (width: number, height: number) => number = slideScale): Promise<SlidePicture> {
  if (!(SLIDE_PICTURE_TYPES as readonly string[]).includes(file.type)) return { ok: false, problem: "type" };
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return { ok: false, problem: "unreadable" };
  }
  const scale = Math.min(1, scaleOf(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    return { ok: false, problem: "unreadable" };
  }
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  if (file.type === "image/png") {
    const png = await toBlob(canvas, "image/png");
    if (png && png.size <= PNG_MAX_BYTES) return { ok: true, blob: png, type: "image/png", width, height };
  }
  ctx.globalCompositeOperation = "destination-over";
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  const jpeg = await toBlob(canvas, "image/jpeg", 0.85);
  if (!jpeg) return { ok: false, problem: "unreadable" };
  return { ok: true, blob: jpeg, type: "image/jpeg", width, height };
}
