/**
 * A picture from an uploaded PowerPoint file made a slide's picture (the
 * slides plan, pull request 7; ./import.ts), as the slide editor makes one
 * sent from a computer (components/documents/slides/picture.ts): turned
 * upright, at most 1,920 pixels on its longer side (a projector's full
 * width), as a JPEG on white, or as a PNG when it may be see-through and
 * stays small, like a logo or a stamp. The deck keeps the file's id and this
 * size in pixels, so the picture is drawn whole, never stretched.
 *
 * Server only (sharp). A picture sharp cannot read, or one larger than the
 * documents' reader allows (60 million pixels), answers null, and the
 * presentation is made without it.
 */

import sharp from "sharp";

/** The longest side a slide's picture is kept at, as the slide editor keeps one. */
export const IMPORTED_PICTURE_MAX_SIDE = 1920;
/** A see-through PNG larger than this is kept as a JPEG on white instead, as the slide editor does. */
const PNG_MAX_BYTES = 1_500_000;
const MAX_PIXELS = 60_000_000;

export type SlidePictureFile = { bytes: Uint8Array; type: "image/png" | "image/jpeg"; width: number; height: number };

export async function slidePictureFile(bytes: Uint8Array): Promise<SlidePictureFile | null> {
  try {
    const image = sharp(bytes, { limitInputPixels: MAX_PIXELS })
      .rotate()
      .resize({ width: IMPORTED_PICTURE_MAX_SIDE, height: IMPORTED_PICTURE_MAX_SIDE, fit: "inside", withoutEnlargement: true });
    const { hasAlpha } = await image.metadata();
    if (hasAlpha) {
      const png = await image.clone().png().toBuffer({ resolveWithObject: true });
      if (png.data.length <= PNG_MAX_BYTES) return { bytes: new Uint8Array(png.data), type: "image/png", width: png.info.width, height: png.info.height };
    }
    const jpeg = await image.clone().flatten({ background: "#ffffff" }).jpeg({ quality: 85 }).toBuffer({ resolveWithObject: true });
    return { bytes: new Uint8Array(jpeg.data), type: "image/jpeg", width: jpeg.info.width, height: jpeg.info.height };
  } catch {
    return null;
  }
}
