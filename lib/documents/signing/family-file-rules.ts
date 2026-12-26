/**
 * What a family may upload in answer to a notice (the signing tail's S6): its
 * kinds and size, checked in the browser before anything is sent and again by
 * Rahat's server on the stored bytes (./family-files.ts). Pure, so the
 * parent's page and the server read the same rules.
 */

/** What a family may upload, by the type the browser names, with the ending its stored name takes. */
export const FAMILY_FILE_TYPES = { "image/jpeg": "jpg", "image/png": "png", "application/pdf": "pdf" } as const;
export type FamilyFileType = keyof typeof FAMILY_FILE_TYPES;

/** Today's upload buckets take up to 10 MB (docs/documents-plan.md, "Upload limits"). */
export const FAMILY_FILE_MAX_BYTES = 10 * 1024 * 1024;

export const isFamilyFileType = (type: unknown): type is FamilyFileType =>
  typeof type === "string" && Object.prototype.hasOwnProperty.call(FAMILY_FILE_TYPES, type);

/** Why a file can't be sent, before anything is sent: its type, or its size. */
export function familyFileProblem(type: unknown, size: unknown): "type" | "size" | "empty" | null {
  if (!isFamilyFileType(type)) return "type";
  if (size === 0) return "empty";
  if (typeof size !== "number" || !Number.isFinite(size) || size < 1 || size > FAMILY_FILE_MAX_BYTES) return "size";
  return null;
}

/** What the file picker offers. */
export const FAMILY_FILE_ACCEPT = "image/jpeg,image/png,application/pdf,.jpg,.jpeg,.png,.pdf";

/** The type of a chosen file: the browser's word, or its ending where browsers differ. */
export function familyFileTypeOf(file: { name: string; type: string }): FamilyFileType | null {
  const ending = file.name.match(/\.([A-Za-z0-9]{1,5})$/)?.[1]?.toLowerCase() ?? "";
  const byEnding = ending === "pdf" ? "application/pdf" : ending === "png" ? "image/png" : ending === "jpg" || ending === "jpeg" ? "image/jpeg" : null;
  if (isFamilyFileType(file.type) && (byEnding === null || byEnding === file.type)) return file.type;
  return byEnding;
}
