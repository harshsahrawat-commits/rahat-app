import type { AllowedMime } from "./documents";

/**
 * Map an allowed MIME type to a safe file extension. Total over AllowedMime and
 * separator-free, so a path built from it can never inject extra folders.
 */
const EXT_BY_MIME: Record<AllowedMime, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/heic": "heic",
  "application/pdf": "pdf",
};

export function extForMime(mime: AllowedMime): string {
  return EXT_BY_MIME[mime];
}

/**
 * The single home of the storage path convention:
 *
 *     {school_id}/{document_id}/original.{ext}
 *
 * The FIRST folder is the owning school — the invariant the `storage.objects`
 * RLS policy keys on (`is_member` of the path's first segment). Building this
 * from a server-resolved `school_id` is what keeps a blob inside its school even
 * though the browser uploads it directly.
 */
export function storagePathFor(
  schoolId: string,
  documentId: string,
  ext: string,
): string {
  return `${schoolId}/${documentId}/original.${ext}`;
}
