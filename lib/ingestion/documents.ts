/**
 * Shared constants for the M3 document-capture pipeline. Imported by the capture
 * actions and (eventually) by the bucket provisioning so the app-layer rules and
 * the storage-layer rules can't silently drift apart.
 */

/** The private Storage bucket every scanned document lives in. */
export const DOCUMENTS_BUCKET = "documents";

/**
 * Image/PDF types a teacher can capture. This is the PRIMARY (app-layer) guard;
 * the bucket's own `allowed_mime_types` is the defense-in-depth backstop that a
 * client can't bypass (set at apply time).
 */
// Document OCR (post-HEIC-transcode) reads JPEG/PNG/PDF; HEIC is accepted and
// transcoded to JPEG before OCR. webp is intentionally NOT here — Document OCR
// can't read it and it's vanishingly rare for captured school paper.
export const ALLOWED_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/heic",
  "application/pdf",
] as const;

export type AllowedMime = (typeof ALLOWED_MIME_TYPES)[number];

/**
 * Max captured-file size — a generous phone-photo / multi-page-scan ceiling that
 * still bounds storage cost and abuse. Mirrored on the bucket's `file_size_limit`.
 */
export const MAX_DOCUMENT_BYTES = 15 * 1024 * 1024; // 15 MB

export function isAllowedMime(mime: string): mime is AllowedMime {
  return (ALLOWED_MIME_TYPES as readonly string[]).includes(mime);
}
