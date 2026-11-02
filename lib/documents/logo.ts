/**
 * A logo the admin uploads in School set-up › Documents (the documents' core,
 * pull request 7), made ready to keep: turned upright, made no larger than
 * 800 pixels on its longer side, and saved as a PNG when it has see-through
 * parts (most logos) or a JPEG on white otherwise, at most 400 KB. It is
 * printed about 2 cm tall, so 800 pixels is sharp on paper and small enough
 * to carry inside every page and download that draws the letterhead
 * (lib/documents/look-read.ts).
 *
 * Server only: it runs sharp.
 */

import sharp from "sharp";

export const LOGO_UPLOAD_MAX_BYTES = 2 * 1024 * 1024;
export const LOGO_UPLOAD_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export const LOGO_KEPT_MAX_BYTES = 400 * 1024;
const SIDES = [800, 500] as const;

export type PreparedLogo = { ok: true; bytes: Buffer; contentType: "image/png" | "image/jpeg"; ext: "png" | "jpg" } | { ok: false; problem: "type" | "size" | "unreadable" };

export function isLogoUploadType(type: string): type is (typeof LOGO_UPLOAD_TYPES)[number] {
  return (LOGO_UPLOAD_TYPES as readonly string[]).includes(type);
}

/** The uploaded picture as Rahat keeps a logo, or why it cannot be one. */
export async function prepareLogo(file: Uint8Array, type: string): Promise<PreparedLogo> {
  if (!isLogoUploadType(type)) return { ok: false, problem: "type" };
  if (file.byteLength === 0 || file.byteLength > LOGO_UPLOAD_MAX_BYTES) return { ok: false, problem: "size" };
  try {
    const source = sharp(Buffer.from(file), { limitInputPixels: 40_000_000 });
    const meta = await source.metadata();
    if (!meta.width || !meta.height) return { ok: false, problem: "unreadable" };
    for (const side of SIDES) {
      const image = source.clone().rotate().resize({ width: side, height: side, fit: "inside", withoutEnlargement: true });
      if (meta.hasAlpha) {
        const png = await image.clone().png({ compressionLevel: 9 }).toBuffer();
        if (png.byteLength <= LOGO_KEPT_MAX_BYTES) return { ok: true, bytes: png, contentType: "image/png", ext: "png" };
      }
      const jpeg = await image.flatten({ background: "#ffffff" }).jpeg({ quality: 88 }).toBuffer();
      if (jpeg.byteLength <= LOGO_KEPT_MAX_BYTES) return { ok: true, bytes: jpeg, contentType: "image/jpeg", ext: "jpg" };
    }
    return { ok: false, problem: "size" };
  } catch {
    return { ok: false, problem: "unreadable" };
  }
}
